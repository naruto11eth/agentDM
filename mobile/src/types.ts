// JSON value types — used instead of `object` for type safety
export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

// Protocol version
export const PROTOCOL_VERSION = 1 as const;

// Error codes from server
export type ErrorCode =
  | 'auth_failed'
  | 'mcp_unreachable'
  | 'llm_error'
  | 'llm_rate_limit'
  | 'llm_context_too_long'
  | 'tool_error'
  | 'validation_error'
  | 'rate_limited'
  | 'stream_in_progress'
  | 'internal_error';

// Tool info from agent
export interface ToolInfo {
  name: string;
  description: string;
  inputSchema: Record<string, JsonValue>;
}

// --- Client -> Server ---

export interface AuthMessage {
  type: 'auth';
  token: string;
  version: typeof PROTOCOL_VERSION;
}

export interface MessageSend {
  type: 'message:send';
  id: string;
  conversation_id: string;
  content: string;
  agent_config: AgentConfig;
}

export interface MessageRetry {
  type: 'message:retry';
  id: string;
  conversation_id: string;
  original_message_id: string;
}

export interface ToolApprove {
  type: 'tool:approve';
  message_id: string;
  tool: string;
  approved: boolean;
}

export interface PingMessage {
  type: 'ping';
}

export type ClientMessage =
  | AuthMessage
  | MessageSend
  | MessageRetry
  | ToolApprove
  | PingMessage;

// --- Server -> Client ---

export interface AuthOk {
  type: 'auth:ok';
  version: number;
}

export interface AuthFail {
  type: 'auth:fail';
  reason: string;
}

export interface AgentInfo {
  type: 'agent:info';
  conversation_id: string;
  name: string;
  tools: ToolInfo[];
  model: string;
}

export interface AckMessage {
  type: 'ack';
  message_id: string;
}

export interface StatusMessage {
  type: 'status';
  message_id: string;
  status: string;
}

export interface StreamChunk {
  type: 'stream:chunk';
  message_id: string;
  conversation_id: string;
  content: string;
}

export interface StreamEnd {
  type: 'stream:end';
  message_id: string;
  conversation_id: string;
  content: string;
}

export interface ToolRequest {
  type: 'tool:request';
  message_id: string;
  tool: string;
  args: Record<string, JsonValue>;
  requires_approval: boolean;
}

export interface ToolResult {
  type: 'tool:result';
  message_id: string;
  tool: string;
  result: JsonValue;
}

export interface ErrorMessage {
  type: 'error';
  message_id: string | null;
  code: ErrorCode;
  detail: string;
}

export interface PongMessage {
  type: 'pong';
}

export type ServerMessage =
  | AuthOk
  | AuthFail
  | AgentInfo
  | AckMessage
  | StatusMessage
  | StreamChunk
  | StreamEnd
  | ToolRequest
  | ToolResult
  | ErrorMessage
  | PongMessage;

// --- Data Models ---

export type MessageRole = 'user' | 'assistant' | 'system' | 'tool';
export type MessageStatus = 'pending' | 'complete' | 'failed' | 'interrupted';

export interface MessageMetadata {
  model?: string;
  input_tokens?: number;
  output_tokens?: number;
  tool_calls?: Array<{
    tool: string;
    args: Record<string, JsonValue>;
    result?: JsonValue;
    approved?: boolean;
  }>;
  turn_id?: string;
  interrupted_at?: number;
  retry_for?: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  turn_id: string | null;
  role: MessageRole;
  content: string;
  status: MessageStatus;
  created_at: number;
  metadata: MessageMetadata | null;
}

export interface Conversation {
  id: string;
  agent_id: string;
  title: string | null;
  created_at: number;
  updated_at: number;
  last_message_preview: string | null;
}

export type LLMProvider = 'anthropic' | 'openai' | 'ollama' | 'custom';

export interface Agent {
  id: string;
  name: string;
  server_url: string;
  provider: LLMProvider;
  model: string;
  base_url: string | null;
  created_at: number;
}

// Sent with each message so the server knows which provider to use
// API keys travel per-request — server never stores them
export interface AgentConfig {
  provider: LLMProvider;
  model: string;
  api_key: string;
  base_url: string | null;
}

export type ConnectionStatus = 'disconnected' | 'connecting' | 'authenticating' | 'connected' | 'reconnecting';
