import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ConnectionStatus } from '../types';

interface Props {
  status: ConnectionStatus;
}

const STATUS_CONFIG: Record<ConnectionStatus, { label: string; color: string; bgColor: string }> = {
  connected: { label: 'Connected', color: '#34C759', bgColor: '#E8F8ED' },
  connecting: { label: 'Connecting...', color: '#FF9500', bgColor: '#FFF3E0' },
  authenticating: { label: 'Authenticating...', color: '#FF9500', bgColor: '#FFF3E0' },
  reconnecting: { label: 'Reconnecting...', color: '#FF9500', bgColor: '#FFF3E0' },
  disconnected: { label: 'Disconnected', color: '#FF3B30', bgColor: '#FFEBEE' },
};

export function ConnectionBadge({ status }: Props) {
  if (status === 'connected') return null;

  const config = STATUS_CONFIG[status];

  return (
    <View style={[styles.container, { backgroundColor: config.bgColor }]}>
      <View style={[styles.dot, { backgroundColor: config.color }]} />
      <Text style={[styles.text, { color: config.color }]}>{config.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  text: {
    fontSize: 13,
    fontWeight: '500',
  },
});
