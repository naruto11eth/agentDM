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
import type { Agent, LLMProvider } from '@/src/types';

const PROVIDERS: { value: LLMProvider; label: string; description: string }[] = [
  { value: 'anthropic', label: 'Anthropic', description: 'Claude models' },
  { value: 'openai', label: 'OpenAI', description: 'GPT models' },
  { value: 'ollama', label: 'Ollama', description: 'Local models' },
  { value: 'custom', label: 'Custom', description: 'Any OpenAI-compatible API' },
];

const DEFAULT_MODELS: Record<LLMProvider, string> = {
  anthropic: 'claude-sonnet-4-20250514',
  openai: 'gpt-4o',
  ollama: 'qwen3.5:9b',
  custom: '',
};

// API keys stored in secure store, keyed by agent ID
function agentKeyId(agentId: string): string {
  return `agentdm_apikey_${agentId}`;
}

function agentTokenId(agentId: string): string {
  return `agentdm_token_${agentId}`;
}

export async function getAgentApiKey(agentId: string): Promise<string> {
  return (await SecureStore.getItemAsync(agentKeyId(agentId))) ?? '';
}

export async function getAgentToken(agentId: string): Promise<string> {
  return (await SecureStore.getItemAsync(agentTokenId(agentId))) ?? '';
}

export default function SettingsScreen() {
  const agents = useStore((s) => s.agents);
  const addAgent = useStore((s) => s.addAgent);
  const removeAgent = useStore((s) => s.removeAgent);

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [serverUrl, setServerUrl] = useState('ws://localhost:8000/ws');
  const [provider, setProvider] = useState<LLMProvider>('ollama');
  const [model, setModel] = useState(DEFAULT_MODELS.ollama);
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('http://localhost:11434');
  const [token, setToken] = useState('');

  const needsApiKey = provider === 'anthropic' || provider === 'openai';
  const needsBaseUrl = provider === 'ollama' || provider === 'custom';

  const handleProviderChange = (p: LLMProvider) => {
    setProvider(p);
    setModel(DEFAULT_MODELS[p]);
    if (p === 'ollama') setBaseUrl('http://localhost:11434');
    if (p === 'custom') setBaseUrl('');
  };

  const resetForm = () => {
    setName('');
    setServerUrl('ws://localhost:8000/ws');
    setProvider('ollama');
    setModel(DEFAULT_MODELS.ollama);
    setApiKey('');
    setBaseUrl('http://localhost:11434');
    setToken('');
    setShowForm(false);
  };

  const handleAddAgent = useCallback(async () => {
    if (!name.trim()) {
      Alert.alert('Missing name', 'Give your agent a name.');
      return;
    }
    if (!serverUrl.trim()) {
      Alert.alert('Missing server URL', 'Enter your AgentDM server URL.');
      return;
    }
    if (needsApiKey && !apiKey.trim()) {
      Alert.alert('Missing API key', `Enter your ${provider} API key.`);
      return;
    }

    const agentId = randomUUID();
    const agent: Agent = {
      id: agentId,
      name: name.trim(),
      server_url: serverUrl.trim(),
      provider,
      model: model.trim() || DEFAULT_MODELS[provider],
      base_url: needsBaseUrl ? baseUrl.trim() || null : null,
      created_at: Date.now(),
    };
    addAgent(agent);

    // Store secrets in secure store, keyed per agent
    if (apiKey.trim()) {
      await SecureStore.setItemAsync(agentKeyId(agentId), apiKey.trim());
    }
    if (token.trim()) {
      await SecureStore.setItemAsync(agentTokenId(agentId), token.trim());
    }

    resetForm();
  }, [name, serverUrl, provider, model, apiKey, baseUrl, token, needsApiKey, needsBaseUrl, addAgent]);

  const handleRemoveAgent = useCallback((id: string, agentName: string) => {
    Alert.alert('Remove Agent', `Remove "${agentName}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          removeAgent(id);
          await SecureStore.deleteItemAsync(agentKeyId(id));
          await SecureStore.deleteItemAsync(agentTokenId(id));
        },
      },
    ]);
  }, [removeAgent]);

  const providerLabel = (p: LLMProvider) => PROVIDERS.find((x) => x.value === p)?.label ?? p;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.sectionTitle}>Agents</Text>

      {agents.length === 0 && !showForm && (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>No agents configured</Text>
          <Text style={styles.emptySubtext}>
            Connect to Claude, GPT, Ollama, or any AI agent
          </Text>
        </View>
      )}

      {agents.map((agent) => (
        <View key={agent.id} style={styles.agentCard}>
          <View style={styles.agentInfo}>
            <Text style={styles.agentName}>{agent.name}</Text>
            <Text style={styles.agentMeta}>
              {providerLabel(agent.provider)} · {agent.model}
            </Text>
            <Text style={styles.agentUrl} numberOfLines={1}>{agent.server_url}</Text>
          </View>
          <Pressable onPress={() => handleRemoveAgent(agent.id, agent.name)} hitSlop={8}>
            <Text style={styles.removeText}>Remove</Text>
          </Pressable>
        </View>
      ))}

      {showForm ? (
        <View style={styles.form}>
          <Text style={styles.formTitle}>Add Agent</Text>

          <TextInput
            style={styles.input}
            placeholder="Agent name (e.g. Claude, Local Llama)"
            placeholderTextColor="#8E8E93"
            value={name}
            onChangeText={setName}
            autoFocus
          />

          {/* Provider picker */}
          <Text style={styles.fieldLabel}>Provider</Text>
          <View style={styles.providerRow}>
            {PROVIDERS.map((p) => (
              <Pressable
                key={p.value}
                style={[styles.providerChip, provider === p.value && styles.providerChipActive]}
                onPress={() => handleProviderChange(p.value)}
              >
                <Text style={[styles.providerChipText, provider === p.value && styles.providerChipTextActive]}>
                  {p.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <TextInput
            style={styles.input}
            placeholder="Model name"
            placeholderTextColor="#8E8E93"
            value={model}
            onChangeText={setModel}
            autoCapitalize="none"
            autoCorrect={false}
          />

          {needsApiKey && (
            <TextInput
              style={styles.input}
              placeholder={`${providerLabel(provider)} API key`}
              placeholderTextColor="#8E8E93"
              value={apiKey}
              onChangeText={setApiKey}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
            />
          )}

          {needsBaseUrl && (
            <TextInput
              style={styles.input}
              placeholder="Base URL (e.g. http://localhost:11434)"
              placeholderTextColor="#8E8E93"
              value={baseUrl}
              onChangeText={setBaseUrl}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
          )}

          <Text style={styles.fieldLabel}>Server Connection</Text>
          <TextInput
            style={styles.input}
            placeholder="AgentDM server URL (ws://...)"
            placeholderTextColor="#8E8E93"
            value={serverUrl}
            onChangeText={setServerUrl}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
          <TextInput
            style={styles.input}
            placeholder="Server auth token (optional)"
            placeholderTextColor="#8E8E93"
            value={token}
            onChangeText={setToken}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
          />

          <View style={styles.formButtons}>
            <Pressable style={styles.cancelButton} onPress={resetForm}>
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
    paddingBottom: 40,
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
    marginBottom: 2,
  },
  agentMeta: {
    fontSize: 13,
    color: '#007AFF',
    fontWeight: '500',
    marginBottom: 2,
  },
  agentUrl: {
    fontSize: 12,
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
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#8E8E93',
    textTransform: 'uppercase',
    marginBottom: 8,
    marginTop: 4,
  },
  providerRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
    flexWrap: 'wrap',
  },
  providerChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#F2F2F7',
    borderWidth: 1,
    borderColor: '#E5E5EA',
  },
  providerChipActive: {
    backgroundColor: '#007AFF',
    borderColor: '#007AFF',
  },
  providerChipText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#3C3C43',
  },
  providerChipTextActive: {
    color: '#FFFFFF',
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
