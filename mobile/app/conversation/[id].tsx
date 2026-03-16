import React, { useCallback, useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { useLocalSearchParams, Stack } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import { KeyboardStickyView } from 'react-native-keyboard-controller';

import { MessageBubble } from '@/src/components/MessageBubble';
import { ChatInput } from '@/src/components/ChatInput';
import { StreamingBubble } from '@/src/components/StreamingBubble';
import { ConnectionBadge } from '@/src/components/ConnectionBadge';
import { AgentInfoBanner } from '@/src/components/AgentInfoBanner';
import { useStore } from '@/src/store';
import { wsManager } from '@/src/websocket';
import { getAgentApiKey } from '@/app/(tabs)/settings';
import type { AgentConfig, Message } from '@/src/types';

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const listRef = useRef<FlashListRef<Message>>(null);

  const messages = useStore((s) => s.messages);
  const connectionStatus = useStore((s) => s.connectionStatus);
  const streamingMessageId = useStore((s) => s.streamingMessageId);
  const agentTools = useStore((s) => s.agentTools);
  const agentModel = useStore((s) => s.agentModel);
  const loadMessages = useStore((s) => s.loadMessages);
  const addMessage = useStore((s) => s.addMessage);
  const setActiveConversation = useStore((s) => s.setActiveConversation);
  const conversations = useStore((s) => s.conversations);

  const agents = useStore((s) => s.agents);

  const conversation = conversations.find((c) => c.id === id);
  const agent = conversation ? agents.find((a) => a.id === conversation.agent_id) : undefined;
  const agentName = agent?.name || 'Agent';
  const title = conversation?.title || 'Chat';

  useEffect(() => {
    if (!id) return;

    setActiveConversation(id);
    loadMessages(id);

    if (connectionStatus === 'disconnected' && conversation) {
      const agent = useStore.getState().agents.find((a) => a.id === conversation.agent_id);
      if (agent) {
        wsManager.connect(agent.server_url);
      }
    }

    return () => {
      setActiveConversation(null);
    };
  }, [id]);

  const handleSend = useCallback((text: string) => {
    if (!id) return;

    const now = Date.now();
    const msg: Message = {
      id: randomUUID(),
      conversation_id: id,
      turn_id: null,
      role: 'user',
      content: text,
      status: 'pending',
      created_at: now,
      metadata: null,
    };

    addMessage(msg);

    if (!conversation?.title) {
      const titlePreview = text.slice(0, 60);
      useStore.getState().updateConversationPreview(id, titlePreview);
      useStore.setState((state) => ({
        conversations: state.conversations.map((c) =>
          c.id === id ? { ...c, title: titlePreview } : c
        ),
      }));
    }

    // Build agent config with API key from secure store
    (async () => {
      const apiKey = agent ? await getAgentApiKey(agent.id) : '';
      const config: AgentConfig = {
        provider: agent?.provider ?? 'ollama',
        model: agent?.model ?? '',
        api_key: apiKey,
        base_url: agent?.base_url ?? null,
      };
      wsManager.sendUserMessage(msg.id, id, text, config);
      wsManager.reconcileAck(msg.id);
    })();
  }, [id, conversation, agent, addMessage]);

  const handleRetry = useCallback((messageId: string) => {
    if (!id) return;
    const msg = messages.find((m) => m.id === messageId);
    if (!msg) return;

    useStore.getState().updateMessageStatus(messageId, 'pending');
    (async () => {
      const apiKey = agent ? await getAgentApiKey(agent.id) : '';
      const config: AgentConfig = {
        provider: agent?.provider ?? 'ollama',
        model: agent?.model ?? '',
        api_key: apiKey,
        base_url: agent?.base_url ?? null,
      };
      wsManager.sendUserMessage(msg.id, id, msg.content, config);
    })();
  }, [id, messages, agent]);

  const handleChunkSubscribe = useCallback((handler: (content: string) => void) => {
    return wsManager.onChunk((chunk) => {
      if (chunk.conversation_id === id) {
        handler(chunk.content);
      }
    });
  }, [id]);

  const renderItem = useCallback(({ item }: { item: Message }) => {
    return <MessageBubble message={item} agentName={agentName} onRetry={handleRetry} />;
  }, [handleRetry, agentName]);

  const isStreaming = streamingMessageId !== null;

  return (
    <>
      <Stack.Screen options={{ title }} />
      <View style={styles.container}>
        <ConnectionBadge status={connectionStatus} />
        <AgentInfoBanner model={agentModel} tools={agentTools} />
        <View style={styles.messagesContainer}>
          <FlashList
            ref={listRef}
            data={messages}
            renderItem={renderItem}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            onContentSizeChange={() => {
              listRef.current?.scrollToEnd({ animated: true });
            }}
          />
        </View>

        {isStreaming && streamingMessageId && (
          <StreamingBubble
            key={streamingMessageId}
            messageId={streamingMessageId}
            onChunk={handleChunkSubscribe}
          />
        )}

        <KeyboardStickyView offset={{ closed: 0, opened: 0 }}>
          <ChatInput
            onSend={handleSend}
            disabled={isStreaming}
          />
        </KeyboardStickyView>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  messagesContainer: {
    flex: 1,
  },
  listContent: {
    paddingVertical: 8,
  },
});
