import React, { useCallback, useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import { ConversationItem } from '@/src/components/ConversationItem';
import { runMigrations } from '@/src/db';
import { seedDemoData } from '@/src/seed';
import { useStore } from '@/src/store';
import type { Conversation } from '@/src/types';

export default function ConversationsScreen() {
  const conversations = useStore((s) => s.conversations);
  const agents = useStore((s) => s.agents);
  const loadConversations = useStore((s) => s.loadConversations);
  const loadAgents = useStore((s) => s.loadAgents);
  const addConversation = useStore((s) => s.addConversation);

  useEffect(() => {
    runMigrations();
    seedDemoData();
    loadAgents();
    loadConversations();
  }, []);

  const handlePress = useCallback((id: string) => {
    router.push(`/conversation/${id}`);
  }, []);

  const handleNewConversation = useCallback(() => {
    if (agents.length === 0) {
      router.push('/(tabs)/settings');
      return;
    }

    const agent = agents[0];
    const now = Date.now();
    const conv: Conversation = {
      id: randomUUID(),
      agent_id: agent.id,
      title: null,
      created_at: now,
      updated_at: now,
      last_message_preview: null,
    };
    addConversation(conv);
    router.push(`/conversation/${conv.id}`);
  }, [agents, addConversation]);

  const handleDelete = useCallback((id: string) => {
    useStore.getState().removeConversation(id);
  }, []);

  const renderItem = useCallback(({ item }: { item: Conversation }) => {
    const agent = agents.find((a) => a.id === item.agent_id);
    const name = agent?.name || 'Agent';
    return <ConversationItem conversation={item} agentName={name} provider={agent?.provider} onPress={handlePress} onDelete={handleDelete} />;
  }, [handlePress, handleDelete, agents]);

  if (conversations.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyTitle}>No conversations yet</Text>
        <Text style={styles.emptySubtitle}>
          {agents.length === 0
            ? 'Add an agent in Settings to get started'
            : 'Tap + to start chatting with your agent'}
        </Text>
        <Pressable style={styles.newButton} onPress={handleNewConversation}>
          <Text style={styles.newButtonText}>
            {agents.length === 0 ? 'Go to Settings' : 'New Conversation'}
          </Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlashList
        data={conversations}
        renderItem={renderItem}
        keyExtractor={(item) => item.id}
      />
      <Pressable style={styles.fab} onPress={handleNewConversation}>
        <Text style={styles.fabText}>+</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    backgroundColor: '#FFFFFF',
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: '#000000',
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 15,
    color: '#8E8E93',
    textAlign: 'center',
    marginBottom: 24,
  },
  newButton: {
    backgroundColor: '#007AFF',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 10,
  },
  newButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  fab: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#007AFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  fabText: {
    fontSize: 28,
    color: '#FFFFFF',
    fontWeight: '300',
    marginTop: -2,
  },
});
