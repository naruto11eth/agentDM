import React, { useCallback, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

import { useStore } from '@/src/store';
import type { Agent } from '@/src/types';

const TOKEN_KEY = 'agentdm_bearer_token';

export default function SettingsScreen() {
  const agents = useStore((s) => s.agents);
  const addAgent = useStore((s) => s.addAgent);
  const removeAgent = useStore((s) => s.removeAgent);

  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [showForm, setShowForm] = useState(false);

  const handleAddAgent = useCallback(async () => {
    if (!name.trim() || !url.trim()) {
      Alert.alert('Missing fields', 'Agent name and server URL are required.');
      return;
    }

    const agent: Agent = {
      id: randomUUID(),
      name: name.trim(),
      server_url: url.trim(),
      created_at: Date.now(),
    };
    addAgent(agent);

    if (token.trim()) {
      await SecureStore.setItemAsync(TOKEN_KEY, token.trim());
    }

    setName('');
    setUrl('');
    setToken('');
    setShowForm(false);
  }, [name, url, token, addAgent]);

  const handleRemoveAgent = useCallback((id: string, agentName: string) => {
    Alert.alert(
      'Remove Agent',
      `Remove "${agentName}"? This won't delete conversations.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => removeAgent(id),
        },
      ]
    );
  }, [removeAgent]);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.sectionTitle}>Agents</Text>

      {agents.length === 0 && !showForm && (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>No agents configured</Text>
          <Text style={styles.emptySubtext}>
            Add your MCP server URL to start chatting
          </Text>
        </View>
      )}

      {agents.map((agent) => (
        <View key={agent.id} style={styles.agentCard}>
          <View style={styles.agentInfo}>
            <Text style={styles.agentName}>{agent.name}</Text>
            <Text style={styles.agentUrl} numberOfLines={1}>{agent.server_url}</Text>
          </View>
          <Pressable
            onPress={() => handleRemoveAgent(agent.id, agent.name)}
            hitSlop={8}
          >
            <Text style={styles.removeText}>Remove</Text>
          </Pressable>
        </View>
      ))}

      {showForm ? (
        <View style={styles.form}>
          <Text style={styles.formTitle}>Add Agent</Text>
          <TextInput
            style={styles.input}
            placeholder="Agent name"
            placeholderTextColor="#8E8E93"
            value={name}
            onChangeText={setName}
            autoFocus
          />
          <TextInput
            style={styles.input}
            placeholder="Server URL (e.g. ws://192.168.1.10:8000/ws)"
            placeholderTextColor="#8E8E93"
            value={url}
            onChangeText={setUrl}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
          <TextInput
            style={styles.input}
            placeholder="Bearer token (optional)"
            placeholderTextColor="#8E8E93"
            value={token}
            onChangeText={setToken}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
          />
          <View style={styles.formButtons}>
            <Pressable style={styles.cancelButton} onPress={() => setShowForm(false)}>
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </Pressable>
            <Pressable style={styles.saveButton} onPress={handleAddAgent}>
              <Text style={styles.saveButtonText}>Save</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <Pressable style={styles.addButton} onPress={() => setShowForm(true)}>
          <Text style={styles.addButtonText}>+ Add Agent</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F2F2F7',
  },
  content: {
    padding: 16,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#8E8E93',
    textTransform: 'uppercase',
    marginBottom: 8,
    marginLeft: 4,
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 24,
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#3C3C43',
    marginBottom: 4,
  },
  emptySubtext: {
    fontSize: 14,
    color: '#8E8E93',
    textAlign: 'center',
  },
  agentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    marginBottom: 8,
  },
  agentInfo: {
    flex: 1,
  },
  agentName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#000000',
    marginBottom: 4,
  },
  agentUrl: {
    fontSize: 13,
    color: '#8E8E93',
    fontFamily: 'SpaceMono',
  },
  removeText: {
    fontSize: 14,
    color: '#FF3B30',
    fontWeight: '500',
  },
  form: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  formTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: '#000000',
    marginBottom: 16,
  },
  input: {
    borderWidth: 1,
    borderColor: '#E5E5EA',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    marginBottom: 12,
    color: '#000000',
    backgroundColor: '#F9F9F9',
  },
  formButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 4,
  },
  cancelButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#E5E5EA',
  },
  cancelButtonText: {
    fontSize: 15,
    fontWeight: '500',
    color: '#3C3C43',
  },
  saveButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#007AFF',
  },
  saveButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  addButton: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    marginBottom: 16,
  },
  addButtonText: {
    fontSize: 16,
    fontWeight: '500',
    color: '#007AFF',
  },
});
