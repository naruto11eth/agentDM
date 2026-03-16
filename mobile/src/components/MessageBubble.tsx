import React, { memo, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Markdown from 'react-native-markdown-display';
import type { Message } from '../types';

interface Props {
  message: Message;
  agentName?: string;
  onRetry?: (messageId: string) => void;
}

const markdownStyles = StyleSheet.create({
  body: { fontSize: 16, lineHeight: 22, color: '#000000' },
  code_inline: {
    backgroundColor: '#D1D1D6',
    borderRadius: 4,
    paddingHorizontal: 4,
    fontFamily: 'SpaceMono',
    fontSize: 14,
  },
  fence: {
    backgroundColor: '#1E1E1E',
    borderRadius: 8,
    padding: 12,
    marginVertical: 6,
  },
  code_block: {
    fontFamily: 'SpaceMono',
    fontSize: 13,
    color: '#D4D4D4',
    lineHeight: 20,
  },
  link: { color: '#007AFF' },
  blockquote: {
    borderLeftWidth: 3,
    borderLeftColor: '#C7C7CC',
    paddingLeft: 10,
    marginLeft: 0,
  },
  heading1: { fontSize: 22, fontWeight: '700' as const, marginVertical: 6, color: '#000000' },
  heading2: { fontSize: 19, fontWeight: '600' as const, marginVertical: 5, color: '#000000' },
  heading3: { fontSize: 17, fontWeight: '600' as const, marginVertical: 4, color: '#000000' },
  bullet_list: { marginVertical: 4 },
  ordered_list: { marginVertical: 4 },
  list_item: { marginVertical: 2 },
  paragraph: { marginVertical: 2 },
});

function MessageBubbleInner({ message, agentName, onRetry }: Props) {
  const isUser = message.role === 'user';
  const isFailed = message.status === 'failed';
  const isInterrupted = message.status === 'interrupted';
  const canRetry = isFailed || isInterrupted;

  const content = useMemo(() => {
    if (isUser) {
      return <Text style={[styles.text, styles.userText]}>{message.content}</Text>;
    }
    return (
      <Markdown style={markdownStyles}>
        {message.content}
      </Markdown>
    );
  }, [isUser, message.content]);

  const displayName = isUser ? 'You' : (agentName || 'Agent');

  return (
    <View style={[styles.container, isUser ? styles.userContainer : styles.assistantContainer]}>
      <Text style={[styles.senderName, isUser ? styles.senderNameRight : styles.senderNameLeft]}>
        {displayName}
      </Text>
      <View style={[styles.bubble, isUser ? styles.userBubble : styles.assistantBubble]}>
        {content}
        {isFailed && (
          <Text style={styles.failedLabel}>Failed to send</Text>
        )}
        {isInterrupted && (
          <Text style={styles.interruptedLabel}>Response interrupted</Text>
        )}
      </View>
      <View style={styles.footer}>
        {message.status === 'pending' && isUser && (
          <Text style={styles.statusText}>Sending...</Text>
        )}
        {canRetry && onRetry && (
          <Pressable onPress={() => onRetry(message.id)} hitSlop={8}>
            <Text style={styles.retryText}>Tap to retry</Text>
          </Pressable>
        )}
      </View>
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
  senderName: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 2,
    marginHorizontal: 4,
  },
  senderNameLeft: {
    color: '#8E8E93',
    alignSelf: 'flex-start',
  },
  senderNameRight: {
    color: '#8E8E93',
    alignSelf: 'flex-end',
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
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  statusText: {
    fontSize: 11,
    color: '#8E8E93',
    marginRight: 4,
  },
  retryText: {
    fontSize: 12,
    color: '#FF3B30',
    fontWeight: '500',
  },
});
