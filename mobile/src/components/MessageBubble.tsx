import React, { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Message } from '../types';

interface Props {
  message: Message;
}

function MessageBubbleInner({ message }: Props) {
  const isUser = message.role === 'user';
  const isFailed = message.status === 'failed';
  const isInterrupted = message.status === 'interrupted';

  return (
    <View style={[styles.container, isUser ? styles.userContainer : styles.assistantContainer]}>
      <View style={[styles.bubble, isUser ? styles.userBubble : styles.assistantBubble]}>
        <Text style={[styles.text, isUser ? styles.userText : styles.assistantText]}>
          {message.content}
        </Text>
        {isFailed && (
          <Text style={styles.failedLabel}>Failed to send</Text>
        )}
        {isInterrupted && (
          <Text style={styles.interruptedLabel}>Response interrupted</Text>
        )}
      </View>
      {message.status === 'pending' && isUser && (
        <Text style={styles.statusText}>Sending...</Text>
      )}
    </View>
  );
}

export const MessageBubble = memo(MessageBubbleInner, (prev, next) => {
  return prev.message.id === next.message.id
    && prev.message.status === next.message.status
    && prev.message.content === next.message.content;
});

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  userContainer: {
    alignItems: 'flex-end',
  },
  assistantContainer: {
    alignItems: 'flex-start',
  },
  bubble: {
    maxWidth: '80%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
  },
  userBubble: {
    backgroundColor: '#007AFF',
    borderBottomRightRadius: 4,
  },
  assistantBubble: {
    backgroundColor: '#E9E9EB',
    borderBottomLeftRadius: 4,
  },
  text: {
    fontSize: 16,
    lineHeight: 22,
  },
  userText: {
    color: '#FFFFFF',
  },
  assistantText: {
    color: '#000000',
  },
  failedLabel: {
    fontSize: 12,
    color: '#FF3B30',
    marginTop: 4,
    fontStyle: 'italic',
  },
  interruptedLabel: {
    fontSize: 12,
    color: '#FF9500',
    marginTop: 4,
    fontStyle: 'italic',
  },
  statusText: {
    fontSize: 11,
    color: '#8E8E93',
    marginTop: 2,
    marginRight: 4,
  },
});
