import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { JsonValue } from '../types';

interface Props {
  tool: string;
  args: Record<string, JsonValue>;
  result?: JsonValue;
}

export function ToolCallCard({ tool, args, result }: Props) {
  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.icon}>🔧</Text>
        <Text style={styles.toolName}>{tool}</Text>
      </View>
      <View style={styles.body}>
        <Text style={styles.label}>Input</Text>
        <Text style={styles.code} numberOfLines={4}>
          {JSON.stringify(args, null, 2)}
        </Text>
        {result !== undefined && (
          <>
            <Text style={styles.label}>Output</Text>
            <Text style={styles.code} numberOfLines={6}>
              {typeof result === 'string' ? result : JSON.stringify(result, null, 2)}
            </Text>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 12,
    marginVertical: 4,
    borderRadius: 12,
    backgroundColor: '#F5F5F7',
    borderWidth: 1,
    borderColor: '#E5E5EA',
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#EBEBF0',
  },
  icon: {
    fontSize: 14,
    marginRight: 6,
  },
  toolName: {
    fontSize: 13,
    fontWeight: '600',
    color: '#3C3C43',
    fontFamily: 'SpaceMono',
  },
  body: {
    padding: 12,
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
    color: '#8E8E93',
    textTransform: 'uppercase',
    marginBottom: 4,
    marginTop: 8,
  },
  code: {
    fontSize: 12,
    fontFamily: 'SpaceMono',
    color: '#3C3C43',
    lineHeight: 18,
  },
});
