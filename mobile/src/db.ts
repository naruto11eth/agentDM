import * as SQLite from 'expo-sqlite';
import { CONFIG } from './config';
import type { Agent, Conversation, Message, MessageMetadata, MessageRole, MessageStatus } from './types';

let db: SQLite.SQLiteDatabase | null = null;

export function getDb(): SQLite.SQLiteDatabase {
  if (!db) {
    db = SQLite.openDatabaseSync('agentdm.db');
    db.execSync('PRAGMA journal_mode = WAL');
    db.execSync('PRAGMA foreign_keys = ON');
  }
  return db;
}

// --- Migrations ---

const MIGRATIONS = [
  // v1: initial schema
  `CREATE TABLE IF NOT EXISTS agents (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    server_url TEXT NOT NULL,
    provider TEXT NOT NULL DEFAULT 'ollama',
    model TEXT NOT NULL DEFAULT '',
    base_url TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    agent_id TEXT NOT NULL,
    title TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    last_message_preview TEXT,
    FOREIGN KEY (agent_id) REFERENCES agents(id)
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    turn_id TEXT,
    role TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'system', 'tool')),
    content TEXT NOT NULL,
    status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'complete', 'failed', 'interrupted')),
    created_at INTEGER NOT NULL,
    metadata TEXT,
    FOREIGN KEY (conversation_id) REFERENCES conversations(id)
  );

  CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at);

  CREATE TABLE IF NOT EXISTS message_queue (
    id TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    retry_count INTEGER DEFAULT 0
  );`,
];

export function runMigrations(): void {
  const database = getDb();
  database.execSync('CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)');

  const row = database.getFirstSync<{ version: number }>('SELECT version FROM schema_version LIMIT 1');
  const currentVersion = row?.version ?? 0;

  for (let i = currentVersion; i < MIGRATIONS.length; i++) {
    database.execSync(MIGRATIONS[i]);
  }

  if (currentVersion === 0) {
    database.runSync('INSERT INTO schema_version (version) VALUES (?)', [MIGRATIONS.length]);
  } else if (currentVersion < MIGRATIONS.length) {
    database.runSync('UPDATE schema_version SET version = ?', [MIGRATIONS.length]);
  }
}

// --- Agent Queries ---

export function getAgents(): Agent[] {
  return getDb().getAllSync<Agent>('SELECT * FROM agents ORDER BY created_at DESC');
}

export function getAgent(id: string): Agent | null {
  return getDb().getFirstSync<Agent>('SELECT * FROM agents WHERE id = ?', [id]);
}

export function insertAgent(agent: Agent): void {
  getDb().runSync(
    'INSERT INTO agents (id, name, server_url, provider, model, base_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [agent.id, agent.name, agent.server_url, agent.provider, agent.model, agent.base_url, agent.created_at]
  );
}

export function deleteAgent(id: string): void {
  getDb().runSync('DELETE FROM agents WHERE id = ?', [id]);
}

// --- Conversation Queries ---

export function getConversations(): Conversation[] {
  return getDb().getAllSync<Conversation>(
    'SELECT * FROM conversations ORDER BY updated_at DESC'
  );
}

export function getConversation(id: string): Conversation | null {
  return getDb().getFirstSync<Conversation>(
    'SELECT * FROM conversations WHERE id = ?',
    [id]
  );
}

export function insertConversation(conv: Conversation): void {
  getDb().runSync(
    'INSERT INTO conversations (id, agent_id, title, created_at, updated_at, last_message_preview) VALUES (?, ?, ?, ?, ?, ?)',
    [conv.id, conv.agent_id, conv.title, conv.created_at, conv.updated_at, conv.last_message_preview]
  );
}

export function updateConversationPreview(id: string, preview: string, updatedAt: number): void {
  getDb().runSync(
    'UPDATE conversations SET last_message_preview = ?, updated_at = ? WHERE id = ?',
    [preview, updatedAt, id]
  );
}

export function deleteConversation(id: string): void {
  const database = getDb();
  database.withTransactionSync(() => {
    database.runSync('DELETE FROM messages WHERE conversation_id = ?', [id]);
    database.runSync('DELETE FROM conversations WHERE id = ?', [id]);
  });
}

// --- Message Queries ---

interface MessageRow {
  id: string;
  conversation_id: string;
  turn_id: string | null;
  role: MessageRole;
  content: string;
  status: MessageStatus;
  created_at: number;
  metadata: string | null;
}

function rowToMessage(row: MessageRow): Message {
  return {
    ...row,
    metadata: row.metadata ? JSON.parse(row.metadata) as MessageMetadata : null,
  };
}

export function getMessages(conversationId: string, limit?: number, beforeTimestamp?: number): Message[] {
  const pageSize = limit ?? CONFIG.MESSAGES_PAGE_SIZE;

  if (beforeTimestamp) {
    const rows = getDb().getAllSync<MessageRow>(
      'SELECT * FROM messages WHERE conversation_id = ? AND created_at < ? ORDER BY created_at DESC LIMIT ?',
      [conversationId, beforeTimestamp, pageSize]
    );
    return rows.map(rowToMessage).reverse();
  }

  const rows = getDb().getAllSync<MessageRow>(
    'SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT ?',
    [conversationId, pageSize]
  );
  return rows.map(rowToMessage).reverse();
}

export function insertMessage(msg: Message): void {
  const database = getDb();
  const metadataJson = msg.metadata ? JSON.stringify(msg.metadata) : null;
  const preview = msg.content.slice(0, 100);
  const now = Date.now();

  database.withTransactionSync(() => {
    database.runSync(
      'INSERT OR REPLACE INTO messages (id, conversation_id, turn_id, role, content, status, created_at, metadata) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [msg.id, msg.conversation_id, msg.turn_id, msg.role, msg.content, msg.status, msg.created_at, metadataJson]
    );
    database.runSync(
      'UPDATE conversations SET last_message_preview = ?, updated_at = ? WHERE id = ?',
      [preview, now, msg.conversation_id]
    );
  });
}

export function updateMessageStatus(id: string, status: MessageStatus): void {
  getDb().runSync('UPDATE messages SET status = ? WHERE id = ?', [status, id]);
}

export function updateMessageContent(id: string, content: string, status: MessageStatus, metadata?: MessageMetadata): void {
  const metadataJson = metadata ? JSON.stringify(metadata) : null;
  if (metadataJson) {
    getDb().runSync('UPDATE messages SET content = ?, status = ?, metadata = ? WHERE id = ?', [content, status, metadataJson, id]);
  } else {
    getDb().runSync('UPDATE messages SET content = ?, status = ? WHERE id = ?', [content, status, id]);
  }
}

export function messageExists(id: string): boolean {
  const row = getDb().getFirstSync<{ id: string }>('SELECT id FROM messages WHERE id = ?', [id]);
  return row !== null;
}

// --- Queue Queries ---

interface QueueRow {
  id: string;
  payload: string;
  created_at: number;
  retry_count: number;
}

export function enqueueMessage(id: string, payload: string): void {
  getDb().runSync(
    'INSERT INTO message_queue (id, payload, created_at, retry_count) VALUES (?, ?, ?, 0)',
    [id, payload, Date.now()]
  );
}

export function getPendingQueueMessages(): QueueRow[] {
  const expiryCutoff = Date.now() - CONFIG.QUEUE_EXPIRY_MS;
  return getDb().getAllSync<QueueRow>(
    'SELECT * FROM message_queue WHERE created_at > ? ORDER BY created_at ASC',
    [expiryCutoff]
  );
}

export function dequeueMessage(id: string): void {
  getDb().runSync('DELETE FROM message_queue WHERE id = ?', [id]);
}

export function clearExpiredQueue(): void {
  const expiryCutoff = Date.now() - CONFIG.QUEUE_EXPIRY_MS;
  getDb().runSync('DELETE FROM message_queue WHERE created_at <= ?', [expiryCutoff]);
}
