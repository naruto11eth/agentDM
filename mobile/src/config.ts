export const CONFIG = {
  // WS endpoint — override via settings screen
  DEFAULT_SERVER_URL: 'ws://localhost:8000/ws',

  // Reconnection
  RECONNECT_BASE_DELAY_MS: 1000,
  RECONNECT_MAX_DELAY_MS: 30000,
  RECONNECT_MAX_ATTEMPTS: 10,

  // Heartbeat
  PING_INTERVAL_MS: 25000,
  PONG_TIMEOUT_MS: 5000,

  // Auth
  AUTH_TIMEOUT_MS: 5000,

  // Queue
  QUEUE_EXPIRY_MS: 60 * 60 * 1000, // 1 hour

  // Pagination
  MESSAGES_PAGE_SIZE: 50,

  // Input limits
  MAX_MESSAGE_LENGTH: 4096,
} as const;
