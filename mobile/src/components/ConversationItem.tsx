import React, { memo } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Conversation, LLMProvider } from '../types';

const PROVIDER_COLORS: Record<LLMProvider, string> = {
  anthropic: '#D97706',
  openai: '#10A37F',
  ollama: '#6366F1',
  custom: '#8B5CF6',
};

const PROVIDER_EMOJI: Record<LLMProvider, string> = {
  anthropic: '✦',
  openai: '◆',
  ollama: '⬡',
  custom: '◈',
};

interface Props {
  conversation: Conversation;
  agentName: string;
  provider?: LLMProvider;
  onPress: (id: string) => void;
  onDelete?: (id: string) => void;
}

function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays === 0) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) {
    return date.toLocaleDateString([], { weekday: 'short' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function ConversationItemInner({ conversation, agentName, provider, onPress, onDelete }: Props) {
  const title = agentName;
  const subtitle = conversation.title || null;
  const preview = conversation.last_message_preview || 'No messages yet';

  const handleLongPress = () => {
    if (!onDelete) return;
    Alert.alert(
      'Delete Conversation',
      `Delete "${title}"? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => onDelete(conversation.id) },
      ]
    );
  };

  return (
    <Pressable
      style={({ pressed }) => [styles.container, pressed && styles.pressed]}
      onPress={() => onPress(conversation.id)}
      onLongPress={handleLongPress}
      delayLongPress={400}
    >
      <View style={[styles.avatar, { backgroundColor: PROVIDER_COLORS[provider || 'custom'] }]}>
        <Text style={styles.avatarText}>
          {PROVIDER_EMOJI[provider || 'custom']}
        </Text>
      </View>
      <View style={styles.content}>
        <View style={styles.header}>
          <Text style={styles.title} numberOfLines={1}>{title}</Text>
          <Text style={styles.time}>{formatTime(conversation.updated_at)}</Text>
        </View>
        {subtitle && (
          <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text>
        )}
        <Text style={styles.preview} numberOfLines={1}>{preview}</Text>
      </View>
      {onDelete && (
        <Pressable
          onPress={() => handleLongPress()}
          hitSlop={8}
          style={styles.deleteButton}
        >
          <Text style={styles.deleteIcon}>×</Text>
        </Pressable>
      )}
    </Pressable>
  );
}

export const ConversationItem = memo(ConversationItemInner, (prev, next) => {
  return prev.conversation.id === next.conversation.id
    && prev.conversation.updated_at === next.conversation.updated_at
    && prev.conversation.last_message_preview === next.conversation.last_message_preview;
});

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E5EA',
  },
  pressed: {
    backgroundColor: '#F2F2F7',
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#007AFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  avatarText: {
    fontSize: 20,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  content: {
    flex: 1,
    justifyContent: 'center',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    color: '#000000',
    flex: 1,
    marginRight: 8,
  },
  time: {
    fontSize: 13,
    color: '#8E8E93',
  },
  subtitle: {
    fontSize: 13,
    color: '#3C3C43',
    marginBottom: 2,
  },
  preview: {
    fontSize: 13,
    color: '#8E8E93',
    lineHeight: 18,
  },
  deleteButton: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingLeft: 8,
  },
  deleteIcon: {
    fontSize: 22,
    color: '#C7C7CC',
    fontWeight: '300',
  },
});
