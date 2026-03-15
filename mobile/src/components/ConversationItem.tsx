import React, { memo } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Conversation } from '../types';

interface Props {
  conversation: Conversation;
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

function ConversationItemInner({ conversation, onPress, onDelete }: Props) {
  const title = conversation.title || 'New Conversation';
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
    >
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>
          {title.charAt(0).toUpperCase()}
        </Text>
      </View>
      <View style={styles.content}>
        <View style={styles.header}>
          <Text style={styles.title} numberOfLines={1}>{title}</Text>
          <Text style={styles.time}>{formatTime(conversation.updated_at)}</Text>
        </View>
        <Text style={styles.preview} numberOfLines={2}>{preview}</Text>
      </View>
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
  preview: {
    fontSize: 14,
    color: '#8E8E93',
    lineHeight: 18,
  },
});
