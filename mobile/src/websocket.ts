import * as SecureStore from 'expo-secure-store';
import { AppState } from 'react-native';

import { CONFIG } from './config';
import * as db from './db';
import { useStore } from './store';
import type {
  AgentConfig,
  ClientMessage,
  ConnectionStatus,
  ServerMessage,
  StreamChunk,
  StreamEnd,
  AckMessage,
  ErrorMessage,
  AgentInfo,
} from './types';
import { PROTOCOL_VERSION } from './types';

type EventHandler = (data: ServerMessage) => void;
type ChunkHandler = (chunk: StreamChunk) => void;

type QueueState = 'idle' | 'online' | 'offline' | 'draining';

const TOKEN_KEY = 'agentdm_bearer_token';

class WebSocketManager {
  private ws: WebSocket | null = null;
  private serverUrl: string = CONFIG.DEFAULT_SERVER_URL;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingInterval: ReturnType<typeof setInterval> | null = null;
  private pongTimeout: ReturnType<typeof setTimeout> | null = null;
  private queueState: QueueState = 'idle';

  // Event system
  private handlers = new Map<string, Set<EventHandler>>();
  private chunkHandlers = new Set<ChunkHandler>();

  // ACK reconciliation: handles race where ACK arrives before SQLite insert completes
  private pendingAcks = new Map<string, string>();

  // External store subscription
  private subscribers = new Set<() => void>();
  private currentStatus: ConnectionStatus = 'disconnected';

  constructor() {
    // Reconnect on app foreground
    AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && this.currentStatus === 'disconnected' && this.serverUrl) {
        this.connect(this.serverUrl);
      }
    });
  }

  // --- useSyncExternalStore integration ---

  subscribe = (callback: () => void): (() => void) => {
    this.subscribers.add(callback);
    return () => this.subscribers.delete(callback);
  };

  getSnapshot = (): ConnectionStatus => {
    return this.currentStatus;
  };

  private setStatus(status: ConnectionStatus): void {
    if (this.currentStatus === status) return;
    this.currentStatus = status;
    useStore.getState().setConnectionStatus(status);
    this.subscribers.forEach((cb) => cb());
  }

  // --- Connection ---

  async connect(url: string): Promise<void> {
    // Allow ws:// only for localhost/dev, require wss:// otherwise
    const isLocalhost = url.includes('localhost') || url.includes('127.0.0.1') || url.includes('10.0.2.2');
    if (!url.startsWith('wss://') && !isLocalhost) {
      console.warn('AgentDM: Refusing insecure ws:// connection to non-localhost. Use wss://');
      return;
    }

    this.serverUrl = url;
    this.setStatus('connecting');

    try {
      this.ws = new WebSocket(url);

      this.ws.onopen = () => {
        this.setStatus('authenticating');
        this.authenticate();
      };

      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data) as ServerMessage;
          this.handleMessage(data);
        } catch {
          // Ignore unparseable messages
        }
      };

      this.ws.onclose = () => {
        this.cleanup();
        if (this.queueState === 'online') {
          this.queueState = 'offline';
        }
        this.setStatus('disconnected');
        this.scheduleReconnect();
      };

      this.ws.onerror = () => {
        // onclose will fire after this
      };
    } catch {
      this.setStatus('disconnected');
      this.scheduleReconnect();
    }
  }

  disconnect(): void {
    this.reconnectAttempts = 0;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.cleanup();
    this.ws?.close();
    this.ws = null;
    this.setStatus('disconnected');
    this.queueState = 'idle';
  }

  // --- Auth ---

  private async authenticate(): Promise<void> {
    const token = await SecureStore.getItemAsync(TOKEN_KEY);
    if (!token) {
      this.setStatus('disconnected');
      this.ws?.close();
      return;
    }

    this.send({
      type: 'auth',
      token,
      version: PROTOCOL_VERSION,
    });
  }

  // --- Message handling ---

  private handleMessage(data: ServerMessage): void {
    switch (data.type) {
      case 'auth:ok':
        this.setStatus('connected');
        this.reconnectAttempts = 0;
        this.startPing();
        this.flushQueue();
        break;

      case 'auth:fail':
        this.setStatus('disconnected');
        this.ws?.close();
        break;

      case 'pong':
        if (this.pongTimeout) {
          clearTimeout(this.pongTimeout);
          this.pongTimeout = null;
        }
        break;

      case 'ack':
        this.handleAck(data as AckMessage);
        break;

      case 'stream:chunk':
        this.chunkHandlers.forEach((h) => h(data as StreamChunk));
        break;

      case 'stream:end':
        this.handleStreamEnd(data as StreamEnd);
        break;

      case 'agent:info':
        this.handleAgentInfo(data as AgentInfo);
        break;

      case 'error':
        this.handleError(data as ErrorMessage);
        break;

      default:
        break;
    }

    // Notify generic handlers
    const typeHandlers = this.handlers.get(data.type);
    typeHandlers?.forEach((h) => h(data));
  }

  private handleAck(msg: AckMessage): void {
    if (db.messageExists(msg.message_id)) {
      db.updateMessageStatus(msg.message_id, 'complete');
      useStore.getState().updateMessageStatus(msg.message_id, 'complete');
    } else {
      // ACK arrived before SQLite insert completed — store for reconciliation
      this.pendingAcks.set(msg.message_id, 'acked');
    }
  }

  private handleStreamEnd(msg: StreamEnd): void {
    const store = useStore.getState();

    // Persist assistant message using server's content as source of truth
    db.insertMessage({
      id: msg.message_id,
      conversation_id: msg.conversation_id,
      turn_id: null,
      role: 'assistant',
      content: msg.content,
      status: 'complete',
      created_at: Date.now(),
      metadata: null,
    });

    // Update store
    store.addMessage({
      id: msg.message_id,
      conversation_id: msg.conversation_id,
      turn_id: null,
      role: 'assistant',
      content: msg.content,
      status: 'complete',
      created_at: Date.now(),
      metadata: null,
    });

    store.setStreamingMessageId(null);
    store.updateConversationPreview(msg.conversation_id, msg.content.slice(0, 100));
  }

  private handleAgentInfo(msg: AgentInfo): void {
    useStore.getState().setAgentInfo(msg.tools, msg.model);
  }

  private handleError(msg: ErrorMessage): void {
    if (msg.message_id) {
      const store = useStore.getState();
      store.updateMessageStatus(msg.message_id, 'failed');
      store.setStreamingMessageId(null);
    }
  }

  // --- Send ---

  send(message: ClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    }
  }

  sendUserMessage(id: string, conversationId: string, content: string, agentConfig: AgentConfig): void {
    const msg: ClientMessage = {
      type: 'message:send',
      id,
      conversation_id: conversationId,
      content,
      agent_config: agentConfig,
    };

    if (this.queueState === 'online' && this.ws?.readyState === WebSocket.OPEN) {
      this.send(msg);
      // Set streaming state — server will send stream:chunk events
      useStore.getState().setStreamingMessageId(id + '-response');
    } else {
      // Queue for later
      db.enqueueMessage(id, JSON.stringify(msg));
      if (this.queueState === 'online') {
        this.queueState = 'offline';
      }
    }
  }

  // After SQLite insert completes, check if an ACK already arrived
  reconcileAck(messageId: string): void {
    if (this.pendingAcks.has(messageId)) {
      this.pendingAcks.delete(messageId);
      db.updateMessageStatus(messageId, 'complete');
      useStore.getState().updateMessageStatus(messageId, 'complete');
    }
  }

  // --- Chunk subscription (for StreamingBubble) ---

  onChunk(handler: ChunkHandler): () => void {
    this.chunkHandlers.add(handler);
    return () => this.chunkHandlers.delete(handler);
  }

  // --- Generic event subscription ---

  on(event: string, handler: EventHandler): () => void {
    if (!this.handlers.has(event)) {
      this.handlers.set(event, new Set());
    }
    this.handlers.get(event)!.add(handler);
    return () => {
      this.handlers.get(event)?.delete(handler);
    };
  }

  // --- Heartbeat ---

  private startPing(): void {
    this.stopPing();
    this.pingInterval = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.send({ type: 'ping' });
        this.pongTimeout = setTimeout(() => {
          // No pong received — connection is dead
          this.ws?.close();
        }, CONFIG.PONG_TIMEOUT_MS);
      }
    }, CONFIG.PING_INTERVAL_MS);
  }

  private stopPing(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
    if (this.pongTimeout) {
      clearTimeout(this.pongTimeout);
      this.pongTimeout = null;
    }
  }

  // --- Reconnection ---

  private scheduleReconnect(): void {
    if (this.reconnectAttempts >= CONFIG.RECONNECT_MAX_ATTEMPTS) return;

    const delay = Math.min(
      CONFIG.RECONNECT_BASE_DELAY_MS * Math.pow(2, this.reconnectAttempts) + Math.random() * 1000,
      CONFIG.RECONNECT_MAX_DELAY_MS
    );
    this.reconnectAttempts++;
    this.setStatus('reconnecting');

    this.reconnectTimer = setTimeout(() => {
      this.connect(this.serverUrl);
    }, delay);
  }

  // --- Queue ---

  private async flushQueue(): Promise<void> {
    this.queueState = 'draining';
    const pending = db.getPendingQueueMessages();

    for (const item of pending) {
      if (this.ws?.readyState !== WebSocket.OPEN) {
        this.queueState = 'offline';
        return;
      }
      try {
        this.ws.send(item.payload);
        db.dequeueMessage(item.id);
      } catch {
        break;
      }
    }

    db.clearExpiredQueue();
    this.queueState = 'online';
  }

  // --- Cleanup ---

  private cleanup(): void {
    this.stopPing();
  }
}

export const wsManager = new WebSocketManager();
