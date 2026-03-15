import type { ErrorCode } from './types';

const ERROR_MESSAGES: Record<ErrorCode, string> = {
  auth_failed: 'Authentication failed. Check your bearer token in Settings.',
  mcp_unreachable: 'Cannot reach the agent server. Is it running?',
  llm_error: 'The AI model encountered an error. Try again.',
  llm_rate_limit: 'Rate limit reached. Wait a moment and try again.',
  llm_context_too_long: 'Conversation is too long. Start a new conversation.',
  tool_error: 'A tool call failed. The agent may retry automatically.',
  validation_error: 'Invalid message. Check your input and try again.',
  rate_limited: 'Too many messages. Slow down and try again.',
  stream_in_progress: 'Already generating a response. Wait for it to finish.',
  internal_error: 'Something went wrong on the server. Try again later.',
};

export function getErrorMessage(code: ErrorCode): string {
  return ERROR_MESSAGES[code] ?? 'An unexpected error occurred.';
}
