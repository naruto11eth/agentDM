import { create } from 'zustand';
import * as db from './db';
import type {
  Agent,
  ConnectionStatus,
  Conversation,
  Message,
  MessageStatus,
  ToolInfo,
} from './types';

interface AgentState {
  // Connection
  connectionStatus: ConnectionStatus;
  setConnectionStatus: (status: ConnectionStatus) => void;

  // Agents
  agents: Agent[];
  loadAgents: () => void;
  addAgent: (agent: Agent) => void;
  removeAgent: (id: string) => void;

  // Conversations
  conversations: Conversation[];
  activeConversationId: string | null;
  loadConversations: () => void;
  addConversation: (conv: Conversation) => void;
  removeConversation: (id: string) => void;
  setActiveConversation: (id: string | null) => void;
  updateConversationPreview: (id: string, preview: string) => void;

  // Messages (for active conversation)
  messages: Message[];
  loadMessages: (conversationId: string) => void;
  addMessage: (msg: Message) => void;
  updateMessageStatus: (id: string, status: MessageStatus) => void;
  updateMessageContent: (id: string, content: string, status: MessageStatus) => void;

  // Streaming
  streamingMessageId: string | null;
  setStreamingMessageId: (id: string | null) => void;

  // Agent info (from connected agent)
  agentTools: ToolInfo[];
  agentModel: string | null;
  setAgentInfo: (tools: ToolInfo[], model: string) => void;
  clearAgentInfo: () => void;
}

export const useStore = create<AgentState>()((set, get) => ({
  // Connection
  connectionStatus: 'disconnected',
  setConnectionStatus: (status) => set({ connectionStatus: status }),

  // Agents
  agents: [],
  loadAgents: () => {
    const agents = db.getAgents();
    set({ agents });
  },
  addAgent: (agent) => {
    db.insertAgent(agent);
    set((state) => ({ agents: [agent, ...state.agents] }));
  },
  removeAgent: (id) => {
    db.deleteAgent(id);
    set((state) => ({ agents: state.agents.filter((a) => a.id !== id) }));
  },

  // Conversations
  conversations: [],
  activeConversationId: null,
  loadConversations: () => {
    const conversations = db.getConversations();
    set({ conversations });
  },
  addConversation: (conv) => {
    db.insertConversation(conv);
    set((state) => ({ conversations: [conv, ...state.conversations] }));
  },
  removeConversation: (id) => {
    db.deleteConversation(id);
    set((state) => ({
      conversations: state.conversations.filter((c) => c.id !== id),
      activeConversationId: state.activeConversationId === id ? null : state.activeConversationId,
    }));
  },
  setActiveConversation: (id) => set({ activeConversationId: id }),
  updateConversationPreview: (id, preview) => {
    const now = Date.now();
    db.updateConversationPreview(id, preview, now);
    set((state) => ({
      conversations: state.conversations.map((c) =>
        c.id === id ? { ...c, last_message_preview: preview, updated_at: now } : c
      ).sort((a, b) => b.updated_at - a.updated_at),
    }));
  },

  // Messages
  messages: [],
  loadMessages: (conversationId) => {
    const messages = db.getMessages(conversationId);
    set({ messages });
  },
  addMessage: (msg) => {
    db.insertMessage(msg);
    set((state) => ({ messages: [...state.messages, msg] }));
  },
  updateMessageStatus: (id, status) => {
    db.updateMessageStatus(id, status);
    set((state) => ({
      messages: state.messages.map((m) =>
        m.id === id ? { ...m, status } : m
      ),
    }));
  },
  updateMessageContent: (id, content, status) => {
    db.updateMessageContent(id, content, status);
    set((state) => ({
      messages: state.messages.map((m) =>
        m.id === id ? { ...m, content, status } : m
      ),
    }));
  },

  // Streaming
  streamingMessageId: null,
  setStreamingMessageId: (id) => set({ streamingMessageId: id }),

  // Agent info
  agentTools: [],
  agentModel: null,
  setAgentInfo: (tools, model) => set({ agentTools: tools, agentModel: model }),
  clearAgentInfo: () => set({ agentTools: [], agentModel: null }),
}));
