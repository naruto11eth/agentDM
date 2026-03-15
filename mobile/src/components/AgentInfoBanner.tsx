import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ToolInfo } from '../types';

interface Props {
  model: string | null;
  tools: ToolInfo[];
}

export function AgentInfoBanner({ model, tools }: Props) {
  if (!model && tools.length === 0) return null;

  return (
    <View style={styles.container}>
      {model && (
        <Text style={styles.model}>Model: {model}</Text>
      )}
      {tools.length > 0 && (
        <Text style={styles.tools}>
          Tools: {tools.map((t) => t.name).join(', ')}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#F2F2F7',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#C6C6C8',
  },
  model: {
    fontSize: 12,
    color: '#8E8E93',
    fontWeight: '500',
  },
  tools: {
    fontSize: 12,
    color: '#8E8E93',
    marginTop: 2,
  },
});
