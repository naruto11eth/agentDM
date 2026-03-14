---
title: "feat: AgentDM Phase 1 Foundation — Mobile Chat + FastAPI Backend"
type: feat
status: active
date: 2026-03-14
---

# AgentDM Phase 1 Foundation

Build a cross-platform mobile chat app (React Native + Expo) with a Python FastAPI backend that connects to AI agents via MCP. End goal: send a message from your phone and see a streamed LLM response.

## Enhancement Summary

**Deepened on:** 2026-03-15
**Review agents used:** Architecture Strategist, Security Sentinel, Performance Oracle, TypeScript Reviewer, Python Reviewer, Frontend Races Reviewer, Code Simplicity Reviewer, Agent-Native Reviewer, SpecFlow Analyzer

### Key Improvements from Reviews

1. **Protocol redesigned** — single multiplexed WS connection, first-message auth (not URL query param), tool approval handshake, agent-info on connect, protocol versioning
2. **State management simplified** — dropped TanStack Query; Zustand + SQLite is sufficient for Phase 1 (no REST endpoints to cache)
3. **Streaming architecture hardened** — render streaming bubble outside FlashList, array-based chunk accumulation (not O(n^2) string concat), cancelled-ref guard, AppState handling
4. **MCP session example fixed** — original returned dead session from async-with; replaced with explicit lifecycle manager
5. **Security hardened** — bearer token in expo-secure-store (not SQLite), MCP tool allowlist, message size limits, error sanitization
6. **Race conditions addressed** — ACK-before-insert reconciliation, queue flush state machine, FlashList recycling key guard, transaction boundaries
7. **Structure simplified** — flattened directories, dropped repository pattern, dropped Alembic, collapsed to 3 implementation weeks

### Critical Findings by Reviewer

| Reviewer | Critical Finding |
|----------|-----------------|
| Architecture | Token in URL logged everywhere; single WS connection vs per-conversation contradiction |
| Security | MCP tool execution has no prompt injection defense; SQLite data unencrypted |
| Performance | FlashList height instability during streaming; unbounded LLM context loading |
| TypeScript | `status='interrupted'` missing from CHECK constraint; `object` type on tool args is unsafe |
| Python | MCP session returns dead object from `async with`; no return type annotations |
| Races | RAF fires after unmount → wrong text persisted to SQLite; ACK arrives before insert |
| Simplicity | TanStack Query is overhead with no REST endpoints; 6 sub-phases is too many for MVP |
| Agent-Native | Protocol is chat-shaped, not agent-shaped; no tool approval, thinking indicators, or turn grouping |

---

## Overview

Phase 1 delivers the minimum foundation — a working chat app with a single agent connection, real-time streaming, and offline-capable message storage. No wallet, no push notifications, no E2E encryption. Those layer on in later phases. Includes first-message bearer-token auth to protect LLM API keys.

**Milestone:** Send a message to a self-hosted MCP agent and see a streamed response on your phone.

## Problem Statement / Motivation

AI agent interfaces are either slow (web dashboards), privacy-leaking (Telegram bots), or single-provider (ChatGPT app). AgentDM provides Telegram-quality UX with direct, private connections to user-owned agents. Phase 1 validates that the core chat + streaming + MCP architecture works on a real device.

## Proposed Solution

Two codebases:

1. **Mobile Client** — React Native + Expo SDK 52 + TypeScript. File-based routing (expo-router), FlashList for chat performance, expo-sqlite for offline storage, Zustand for state.

2. **Backend Server** — Python FastAPI. Single multiplexed WebSocket for real-time chat, MCP Python SDK for agent/tool orchestration, streams LLM responses token-by-token to the client.

```
Mobile App <--WebSocket (multiplexed)--> FastAPI Backend <--MCP (stdio)--> LLM Provider
                                              |
                                         PostgreSQL
```

## Technical Approach

### Architecture

```mermaid
graph LR
    subgraph Mobile [React Native + Expo]
        A[Chat UI - FlashList] --> B[WebSocket Hook]
        A --> C[expo-sqlite]
        B --> D[Zustand Store]
        D --> C
        E[StreamingBubble] -.->|outside FlashList| A
    end

    subgraph Backend [FastAPI]
        F[WebSocket Endpoint] --> G[Message Handler]
        G --> H[MCP Session Manager]
        G --> I[PostgreSQL]
        H --> J[LLM Provider]
    end

    B <-->|Single WS, TLS| F
```

### Tech Stack (Phase 1)

| Layer | Technology | Version | Notes |
|-------|-----------|---------|-------|
| Framework | Expo SDK | ~52 | Development builds required (not Expo Go) |
| Routing | expo-router | ~4 | File-based, typed routes default-on |
| Language (mobile) | TypeScript (strict) | ~5.6 | |
| Chat list | @shopify/flash-list | ~1.7 | `estimatedItemSize` required |
| State | Zustand | ~5 | Curried `create()()` pattern |
| Local DB | expo-sqlite | ~15 | Synchronous API, WAL mode |
| Secure storage | expo-secure-store | ~14 | Bearer token, never SQLite |
| Backend | FastAPI | ~0.135+ | `EventSourceResponse` support |
| ASGI | Uvicorn | ~0.34 | |
| MCP SDK | mcp (Python) | ~1.2+ | `ClientSession` for client usage |
| DB (server) | PostgreSQL + asyncpg + SQLAlchemy 2.0 | | |
| Language (server) | Python | 3.12+ | Return type annotations mandatory |

> **Dropped from original plan:** TanStack Query (no REST endpoints to cache — Zustand + SQLite handles everything), expo-image (no images in MVP), @react-native-community/netinfo (WS reconnection backoff handles offline implicitly)

### State Management (Simplified)

| Data | Store | Rationale |
|------|-------|-----------|
| Conversation list | Zustand + expo-sqlite | Read from SQLite on app open, update Zustand on WS events |
| Message history (current conv) | Zustand + expo-sqlite | Load from SQLite on conversation open, append via WS events |
| Streaming chunks | Component-local ref (array) | Outside FlashList, avoids store thrashing |
| WebSocket status | Zustand | Synchronous, UI-reactive |
| Active conversation | Zustand | Ephemeral navigation state |
| Offline message queue | expo-sqlite | Must survive app kill |
| Bearer token | expo-secure-store | Never in SQLite or AsyncStorage |

> **Research Insight (Simplicity):** TanStack Query's value is caching/deduplicating REST fetches. With WebSocket-only data, `staleTime: Infinity` + manual `setQueryData` is just Zustand with extra steps. Two state systems (Zustand + SQLite) are sufficient and eliminate the dual-write consistency risk between three stores.

### Directory Structure (Flattened)

```
agentdm/
  mobile/                          # React Native + Expo
    app/                           # expo-router file-based routes
      _layout.tsx                  # Root layout (providers: SQLite, Zustand)
      (tabs)/
        _layout.tsx                # Tab navigator
        index.tsx                  # Conversation list
        settings.tsx               # Agent config
      conversation/
        [id].tsx                   # Chat screen
    src/
      components/
        MessageBubble.tsx
        ChatInput.tsx
        StreamingBubble.tsx        # Rendered OUTSIDE FlashList
        ToolCallCard.tsx
        ConversationItem.tsx
        ConnectionBadge.tsx
      hooks/
        useWebSocket.ts            # useSyncExternalStore wrapper
      websocket.ts                 # Singleton WS manager class
      store.ts                     # Zustand: connection state, messages, conversations
      db.ts                        # SQLite: schema, migrations, all queries as exported functions
      types.ts                     # All types: protocol, message, conversation, metadata
      config.ts                    # Server URL, timeouts
    app.json
    tsconfig.json
    package.json

  server/                          # Python FastAPI
    app/
      main.py                     # FastAPI app, WebSocket endpoint
      config.py                   # BaseSettings with env_prefix="AGENTDM_"
      models.py                   # SQLAlchemy models (messages, conversations)
      mcp_manager.py              # MCP session lifecycle manager
      llm_stream.py               # Async generator for LLM streaming
      protocol.py                 # Pydantic models (Literal + discriminator)
      queries.py                  # Database query functions (accept session as param)
    requirements.txt
    pyproject.toml
```

> **Research Insight (Simplicity):** ~15-20 source files don't need 9 subdirectories. Repository pattern for 4-5 SQL queries per entity is premature abstraction. Alembic migrations are overhead when no production data exists — use `CREATE TABLE IF NOT EXISTS` on startup.

### WebSocket Protocol (v1)

```typescript
// Connection: wss://server/ws (single multiplexed connection)

// Client -> Server
type ClientMessage =
  | { type: 'auth'; token: string; version: 1 }
  | { type: 'message:send'; id: string; conversation_id: string; content: string }
  | { type: 'message:retry'; id: string; conversation_id: string; original_message_id: string }
  | { type: 'tool:approve'; message_id: string; tool: string; approved: boolean }
  | { type: 'ping' };

// Server -> Client
type ServerMessage =
  | { type: 'auth:ok'; version: 1 }
  | { type: 'auth:fail'; reason: string }
  | { type: 'agent:info'; conversation_id: string; name: string; tools: ToolInfo[]; model: string }
  | { type: 'ack'; message_id: string }
  | { type: 'status'; message_id: string; status: string }
  | { type: 'stream:chunk'; message_id: string; conversation_id: string; content: string }
  | { type: 'stream:end'; message_id: string; conversation_id: string; content: string }
  | { type: 'tool:request'; message_id: string; tool: string; args: Record<string, JsonValue>; requires_approval: boolean }
  | { type: 'tool:result'; message_id: string; tool: string; result: JsonValue }
  | { type: 'error'; message_id: string | null; code: ErrorCode; detail: string }
  | { type: 'pong' };

// Error codes
type ErrorCode = 'auth_failed' | 'mcp_unreachable' | 'llm_error' | 'llm_rate_limit'
  | 'llm_context_too_long' | 'tool_error' | 'validation_error' | 'rate_limited'
  | 'stream_in_progress' | 'internal_error';

// Typed JSON (not `object`)
type JsonPrimitive = string | number | boolean | null;
type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

type ToolInfo = { name: string; description: string; inputSchema: Record<string, JsonValue> };
```

> **Research Insights:**
> - **(Architecture):** Single multiplexed connection eliminates reconnection churn on conversation switch (300-800ms TLS handshake saved). `conversation_id` moves into message envelope.
> - **(Security):** Auth via first message keeps token out of URLs, server logs, proxy logs. Accept connection, require `auth` within 5 seconds, close with 4001 if invalid.
> - **(Architecture):** `stream:end.content` is the **full accumulated text** (for reconciliation). Client uses this as source of truth, not locally accumulated chunks.
> - **(Agent-Native):** `tool:request`/`tool:approve` handshake is the foundation for Phase 3 wallet transaction approval. All tools auto-approve in Phase 1, but the protocol supports user confirmation.
> - **(Agent-Native):** `agent:info` pushes available tools and model on conversation join, so the UI can display what the agent can do.
> - **(Architecture):** Separate `message:retry` type (not `retry_for` field) — cleaner server routing, explicit intent.
> - **(TypeScript):** `error.message_id` is `string | null` — supports both message-scoped and connection-level errors.
> - **(TypeScript):** `Record<string, JsonValue>` replaces `object` for type safety on tool args/results.
> - **(Architecture):** Protocol version `1` in auth handshake enables future negotiation without breaking existing clients.

### SQLite Schema (Mobile)

```sql
-- WAL mode enabled on database open: PRAGMA journal_mode=WAL

CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY,           -- UUIDv4
  name TEXT NOT NULL,
  server_url TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,           -- UUIDv4
  agent_id TEXT NOT NULL,
  title TEXT,                    -- First ~60 chars of first user message
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_message_preview TEXT,
  FOREIGN KEY (agent_id) REFERENCES agents(id)
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,           -- UUIDv4
  conversation_id TEXT NOT NULL,
  turn_id TEXT,                  -- Groups messages within an agent turn
  role TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'system', 'tool')),
  content TEXT NOT NULL,
  status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'complete', 'failed', 'interrupted')),
  created_at INTEGER NOT NULL,
  metadata TEXT,                 -- JSON: MessageMetadata
  FOREIGN KEY (conversation_id) REFERENCES conversations(id)
);

CREATE INDEX idx_messages_conversation ON messages(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS message_queue (
  id TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  retry_count INTEGER DEFAULT 0
);
```

> **Research Insights:**
> - **(TypeScript):** `status='interrupted'` added for partial stream recovery (was missing from original CHECK constraint).
> - **(Simplicity):** Simplified to 3 states + interrupted: `pending` (sent, waiting), `complete` (response received), `failed` (error), `interrupted` (partial stream). Removed `sent`/`delivered` distinction — meaningless with an AI recipient.
> - **(Agent-Native):** `turn_id` column groups messages within an agent turn (thinking + tool calls + response). Avoids needing schema migration when adding turn-based UI in Phase 2.
> - **(Simplicity):** Removed `unread_count` (single user, no multi-device) and `server_timestamp` (not needed Phase 1).
> - **(Security):** Conversation IDs must be UUIDv4 (prevent enumeration).

### MessageMetadata Type

```typescript
interface MessageMetadata {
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
```

> **(Agent-Native):** Defining the metadata shape upfront prevents untyped JSON chaos as features are added. All fields optional for Phase 1, but the structure is stable.

### Streaming Architecture (Hardened)

**Critical change: render streaming bubble OUTSIDE FlashList**, as a fixed-position overlay at the bottom of the chat. Only insert into FlashList after `stream:end` and final height is known. This eliminates continuous height-change layout thrashing on the native thread.

```typescript
// src/components/StreamingBubble.tsx — rendered outside FlashList
function StreamingBubble({ messageId }: { messageId: string }) {
  const chunksRef = useRef<string[]>([]);
  const displayRef = useRef('');
  const [displayText, setDisplayText] = useState('');
  const rafId = useRef<number>();
  const cancelledRef = useRef(false);

  useEffect(() => {
    cancelledRef.current = false;
    chunksRef.current = [];
    displayRef.current = '';

    const unsub = wsManager.on(`stream:chunk`, (msg: StreamChunk) => {
      if (msg.message_id !== messageId) return;
      chunksRef.current.push(msg.content);

      if (!rafId.current) {
        rafId.current = requestAnimationFrame(() => {
          rafId.current = undefined;
          if (cancelledRef.current) return;
          displayRef.current += chunksRef.current.join('');
          chunksRef.current = [];
          setDisplayText(displayRef.current);
        });
      }
    });

    return () => {
      cancelledRef.current = true;
      unsub();
      if (rafId.current) cancelAnimationFrame(rafId.current);
    };
  }, [messageId]);

  return <Text selectable>{displayText}</Text>;
}
```

> **Research Insights:**
> - **(Performance):** Array accumulation with join-on-flush avoids O(n^2) string concatenation. For a 4000-token response (~16KB), this eliminates ~16MB of intermediate string allocations.
> - **(Races):** `cancelledRef` prevents `setDisplayText` after unmount. Without this, RAF fires after `stream:end` unmounts the component → wrong text could be persisted to SQLite.
> - **(Races):** `chunksRef.current = []` reset on effect start prevents stale content from FlashList cell recycling. Also use `key={messageId}` on the component.
> - **(Performance):** Rendering outside FlashList eliminates 5-15ms layout recalculations per height change on mid-range Android.
> - **(Races):** On `stream:end`, persist using `stream:end.content` (full text from server), NOT `displayRef.current`. The server's content is the source of truth.
> - **(Races):** On AppState background, flush `chunksRef` to display immediately. On foreground, resume RAF if stream still active.

### WebSocket Manager

**Single multiplexed connection.** No reconnection on conversation switch — just send messages with different `conversation_id` values.

**Queue flush state machine** (prevents out-of-order messages):

```
IDLE → ONLINE (direct send allowed)
ONLINE → OFFLINE (messages queue to SQLite)
OFFLINE → DRAINING (queue flush in progress, new sends also queue)
DRAINING → ONLINE (queue empty, direct send allowed)
```

> **(Races):** Without this, messages sent during queue flush bypass the queue and arrive out-of-order. The LLM gets confused conversation history.

**ACK reconciliation** (prevents stuck "pending" status):

```typescript
const pendingAcks = new Map<string, string>();

function onAck(messageId: string): void {
  if (messageExistsInDb(messageId)) {
    updateStatus(messageId, 'complete');
  } else {
    pendingAcks.set(messageId, 'acked');
  }
}

async function afterInsert(messageId: string): Promise<void> {
  if (pendingAcks.has(messageId)) {
    pendingAcks.delete(messageId);
    updateStatus(messageId, 'complete');
  }
}
```

> **(Races):** On localhost, ACK round-trip can be <5ms while SQLite write takes longer. Without reconciliation, the status update finds no row and the message is stuck on "pending" forever.

### MCP Integration (Server-Side — Fixed)

The original example was **broken** — returning a dead session from `async with`. Fixed with explicit lifecycle management:

```python
# server/app/mcp_manager.py
from contextlib import AsyncExitStack
from mcp import ClientSession
from mcp.client.stdio import stdio_client, StdioServerParameters

class MCPSessionManager:
    def __init__(self, max_sessions: int = 10, idle_timeout_s: float = 900) -> None:
        self._sessions: dict[str, tuple[ClientSession, AsyncExitStack, float]] = {}
        self._max_sessions = max_sessions
        self._idle_timeout = idle_timeout_s

    async def get_session(self, conversation_id: str, command: str, args: list[str]) -> ClientSession:
        if conversation_id in self._sessions:
            session, stack, _ = self._sessions[conversation_id]
            self._sessions[conversation_id] = (session, stack, time.monotonic())
            return session

        if len(self._sessions) >= self._max_sessions:
            await self._evict_lru()

        stack = AsyncExitStack()
        server_params = StdioServerParameters(command=command, args=args)
        read, write = await stack.enter_async_context(stdio_client(server_params))
        session = await stack.enter_async_context(ClientSession(read, write))
        await session.initialize()
        self._sessions[conversation_id] = (session, stack, time.monotonic())
        return session

    async def close_session(self, conversation_id: str) -> None:
        if entry := self._sessions.pop(conversation_id, None):
            _, stack, _ = entry
            await stack.aclose()

    async def _evict_lru(self) -> None:
        oldest_id = min(self._sessions, key=lambda k: self._sessions[k][2])
        await self.close_session(oldest_id)

    async def close_all(self) -> None:
        for conv_id in list(self._sessions):
            await self.close_session(conv_id)
```

> **Research Insights:**
> - **(Python):** `AsyncExitStack` correctly manages nested context managers without the dead-session bug. Sessions are kept alive for the conversation's duration.
> - **(Performance):** LRU eviction with max 10 concurrent sessions prevents zombie child processes. Idle timeout of 15 minutes tears down unused sessions.
> - **(Python):** `close_all()` called on SIGTERM for graceful shutdown.
> - **(Agent-Native):** Call `session.list_tools()` after initialize and push tool metadata to client via `agent:info` message.

### Pydantic Protocol Models (Server)

```python
from typing import Annotated, Literal
from pydantic import BaseModel, Field

class MessageSend(BaseModel):
    type: Literal["message:send"]
    id: str = Field(pattern=r'^[a-f0-9-]{36}$')
    conversation_id: str = Field(pattern=r'^[a-f0-9-]{36}$')
    content: str = Field(max_length=4096)

class Auth(BaseModel):
    type: Literal["auth"]
    token: str
    version: Literal[1]

class Ping(BaseModel):
    type: Literal["ping"]

ClientMessage = Annotated[
    Auth | MessageSend | Ping,  # add other types
    Field(discriminator="type"),
]
```

> **(Python):** `Literal` types + `Field(discriminator="type")` gives O(1) dispatch. `max_length=4096` on content prevents LLM context abuse. UUID pattern on IDs prevents injection.

### Backend: Sliding Context Window

```python
async def load_context(
    session: AsyncSession,
    conversation_id: str,
    max_messages: int = 25,
    max_tokens: int = 100_000,
) -> list[Message]:
    """Load recent messages up to token budget for LLM context."""
    messages = await queries.get_recent_messages(
        session, conversation_id, limit=max_messages
    )
    total_tokens = 0
    context: list[Message] = []
    for msg in messages:
        token_count = msg.metadata.get("output_tokens", len(msg.content) // 4)
        if total_tokens + token_count > max_tokens:
            break
        context.append(msg)
        total_tokens += token_count
    return list(reversed(context))
```

> **(Performance):** Without this, a 200-message conversation loads ~100K tokens on every user message — O(n) in both DB I/O and API cost. Sliding window caps context loading. Add `token_count` tracking in message metadata.

### Backend: WebSocket Handler (Split Read/Write)

```python
async def websocket_handler(websocket: WebSocket) -> None:
    await websocket.accept()

    # Auth within 5 seconds
    try:
        auth_msg = await asyncio.wait_for(websocket.receive_json(), timeout=5.0)
        if not validate_auth(auth_msg):
            await websocket.close(code=4001, reason="unauthorized")
            return
        await websocket.send_json({"type": "auth:ok", "version": 1})
    except asyncio.TimeoutError:
        await websocket.close(code=4001, reason="auth timeout")
        return

    # Split read/write
    async def reader() -> None:
        async for raw in websocket.iter_json():
            msg = parse_client_message(raw)
            await handle_message(websocket, msg)

    async def writer_heartbeat() -> None:
        while True:
            await asyncio.sleep(25)
            await websocket.send_json({"type": "pong"})

    try:
        await asyncio.gather(reader(), writer_heartbeat())
    except WebSocketDisconnect:
        pass
    finally:
        cleanup(websocket)
```

> **(Performance):** Split read/write prevents LLM streaming from blocking ping/pong handling. If a slow LLM blocks the write path, the read loop still processes client pings and cancellations.

## Architectural Decisions

### D1: First-Message Authentication

Bearer token sent as first WebSocket message (type `auth`), NOT in URL query parameter. Server accepts connection, validates within 5-second deadline, closes with 4001 if invalid. Token stored in `expo-secure-store` on the mobile client, configured via `AGENTDM_AUTH_TOKEN` environment variable on the server.

> **(Security):** Token in URL appears in server access logs, proxy logs, and Referer headers. First-message pattern keeps it out of all URL-based logging.

### D2: Conversation History Ownership

Backend maintains conversation history in PostgreSQL with a **sliding context window** — loads last 25 messages (up to 100K tokens) for LLM context. Prevents unbounded O(n) growth.

### D3: Partial Stream Recovery

When WebSocket drops mid-stream:
1. Client marks message `status='interrupted'` with whatever content was received
2. Client renders "Response interrupted" with "Retry" button
3. On retry, client sends `message:retry` with `original_message_id`
4. Server checks for complete response — if exists, sends full response; if not, re-processes

**Critical:** Persist using `stream:end.content` from the server, never from the local text ref. The server's content is the source of truth.

### D4: MCP Session Lifecycle

One MCP session per conversation, managed by `MCPSessionManager` with:
- Max 10 concurrent sessions (LRU eviction)
- 15-minute idle timeout
- Orphan cleanup on server startup
- `list_tools()` on initialization → push to client via `agent:info`

### D5: Development Build Required

expo-sqlite v15 requires native modules. Development uses `npx expo run:ios` or `npx expo run:android`. Expo Go is NOT supported. Document in README.

### D6: Conversation Titles

Auto-generated from first ~60 characters of first user message. No LLM-generated titles in Phase 1.

### D7: MCP Tool Safety (NEW)

- Tool **allowlist** per agent configuration — only explicitly permitted tools can be called
- Argument validation schemas for each allowed tool
- All tool calls auto-approve in Phase 1, but `tool:request`/`tool:approve` protocol is in place for Phase 3 wallet transactions
- Log all tool invocations with full arguments for audit

### D8: SQLite Write Timing (NEW)

- **User messages:** Write to SQLite immediately on send (with `status='pending'`)
- **Assistant messages:** Write to SQLite ONLY on `stream:end` with full content from server. NOT per chunk.
- **Transaction boundaries:** "insert message + update conversation preview" is a single transaction

### D9: Error Sanitization (NEW)

Error messages sent to the client are sanitized — never forward raw exception messages from LLM SDKs or include internal URLs/stack traces. Map internal errors to safe `ErrorCode` + generic `detail` string.

## Implementation Phases (3 Weeks)

### Week 1: Skeleton + Chat UI with Mock Data

- [ ] `mobile/`: Initialize Expo project with `npx create-expo-app@latest --template tabs`
- [ ] `mobile/`: Install dependencies — flash-list, zustand, expo-sqlite, expo-secure-store
- [ ] `mobile/`: Configure TypeScript strict mode, path aliases
- [ ] `mobile/`: Set up expo-router with tab layout (Conversations / Settings)
- [ ] `mobile/src/db.ts`: SQLite schema creation with WAL mode, migrations runner
- [ ] `mobile/src/types.ts`: All TypeScript types (protocol, message, conversation, metadata, JsonValue)
- [ ] `mobile/src/store.ts`: Zustand store — connectionStatus, conversations, messages for active conversation
- [ ] `mobile/app/(tabs)/index.tsx`: Conversation list with FlashList
- [ ] `mobile/app/conversation/[id].tsx`: Chat screen with inverted FlashList, paginated messages
- [ ] `mobile/src/components/MessageBubble.tsx`: User/assistant bubbles
- [ ] `mobile/src/components/ChatInput.tsx`: Text input with send button, keyboard avoidance
- [ ] `mobile/src/components/StreamingBubble.tsx`: RAF-batched rendering, outside FlashList, with cancelled ref guard
- [ ] Empty states: no conversations, no messages, agent not configured
- [ ] Mock data for local testing — verify scroll performance with 1000+ messages
- [ ] `server/`: Initialize FastAPI project with `pyproject.toml`
- [ ] `server/app/config.py`: `BaseSettings` with `env_prefix="AGENTDM_"`, include auth token, LLM API key
- [ ] `server/app/models.py`: SQLAlchemy models for messages, conversations
- [ ] `server/`: PostgreSQL `CREATE TABLE IF NOT EXISTS` on startup (no Alembic)
- [ ] `server/`: Basic health check endpoint, `.env` in `.gitignore`
- [ ] Root: `.gitignore`, monorepo structure, README with dev setup (ngrok for mobile testing)

### Week 2: Backend + WebSocket + Streaming End-to-End

- [ ] `mobile/src/websocket.ts`: Singleton WS manager — connect to `wss://server/ws`, first-message auth, event emitter, reconnection with exponential backoff + jitter, ping/pong heartbeat, queue flush state machine (IDLE → ONLINE → OFFLINE → DRAINING → ONLINE)
- [ ] `mobile/src/hooks/useWebSocket.ts`: Hook via `useSyncExternalStore`
- [ ] `mobile/src/components/ConnectionBadge.tsx`: Visual WS status indicator
- [ ] ACK reconciliation: pending ACKs map, handle ACK-before-insert race
- [ ] Message queue: SQLite-backed offline queue, flush on reconnect with ordering guarantee
- [ ] `server/app/main.py`: WebSocket endpoint at `/ws`, first-message auth with 5s deadline, split read/write tasks
- [ ] `server/app/protocol.py`: Pydantic models with `Literal` + `Field(discriminator="type")`, content size limit 4KB
- [ ] `server/app/queries.py`: Message/conversation CRUD, accept `AsyncSession` as parameter
- [ ] `server/app/mcp_manager.py`: MCPSessionManager with LRU eviction, idle timeout, `list_tools()` on init
- [ ] `server/app/llm_stream.py`: Async generator with try/except error handling, error taxonomy codes
- [ ] Server flow: receive → ACK → stream LLM → persist → `stream:end`
- [ ] Message idempotency by `message_id`
- [ ] Per-connection rate limiting (sliding window, 10 msg/min, max 3 concurrent connections per token)
- [ ] Sliding context window: load last 25 messages up to token budget
- [ ] Tool call flow: LLM requests tool → `tool:request` to client → execute → `tool:result` → continue
- [ ] `mobile/src/components/ToolCallCard.tsx`: Display tool invocations in chat
- [ ] **End-to-end integration test:** phone → WS → FastAPI → MCP → LLM → streamed response on phone

### Week 3: Agent Config + Polish + Hardening

- [ ] `mobile/app/(tabs)/settings.tsx`: Agent configuration screen
- [ ] Add agent form: name, server URL (manual entry)
- [ ] Bearer token configuration (stored in expo-secure-store)
- [ ] Agent config persisted to SQLite `agents` table
- [ ] Conversation creation: select agent → create thread → join via WS
- [ ] `agent:info` display: show available tools, model on conversation open
- [ ] Error states: failed message retry (tap to resend), connection lost banner, error taxonomy mapping to user-friendly messages
- [ ] Keyboard optimizations: auto-focus input, dismiss on scroll
- [ ] Markdown rendering in messages via `react-native-markdown-display`
- [ ] AppState handling: flush streaming text on background, reconnect on foreground
- [ ] SQLite transaction boundaries: insert message + update conversation in single transaction
- [ ] Graceful shutdown: server closes all WS connections + MCP sessions on SIGTERM
- [ ] Enforce `wss://` only in client WS manager
- [ ] Origin validation on server WebSocket handler
- [ ] Security headers middleware on FastAPI
- [ ] End-to-end test: add agent URL → create conversation → send message → receive streamed response → retry on failure

## Acceptance Criteria

### Functional Requirements

- [ ] User can add an agent by entering server URL and bearer token
- [ ] User can create a conversation with a configured agent
- [ ] User can send a text message and see it appear immediately (optimistic UI)
- [ ] Agent response streams token-by-token in real-time
- [ ] Messages persist across app restarts (SQLite)
- [ ] Conversation list shows all threads with title, last message preview, and timestamp
- [ ] App reconnects automatically after network interruption
- [ ] Messages sent while offline queue and deliver on reconnect (in order)
- [ ] Tool calls display as distinct UI cards in the chat
- [ ] Interrupted streams show "Response interrupted" with retry button
- [ ] Works on both iOS and Android

### Non-Functional Requirements

- [ ] Chat scroll performance: no blank frames with 1000+ messages (FlashList)
- [ ] Streaming: no visible lag or jank during token-by-token rendering
- [ ] Cold start to first message: under 3 seconds on mid-range device
- [ ] WebSocket reconnection within 5 seconds on network restore
- [ ] SQLite queries under 50ms for message pagination

### Quality Gates

- [ ] TypeScript strict mode, zero type errors
- [ ] Backend: all endpoints tested (pytest), return type annotations on every function
- [ ] Mobile: component tests for MessageBubble, ChatInput, StreamingBubble
- [ ] No third-party analytics or telemetry SDKs
- [ ] Bearer token stored in expo-secure-store, never in SQLite or logs
- [ ] Runs via development build (`npx expo run:ios/android`)

## Dependencies & Risks

| Risk | Mitigation |
|------|-----------|
| Expo SDK 52 WebSocket instability on Android | Test early on physical Android device |
| FlashList + inverted list scroll jumps | `maintainVisibleContentPosition`, streaming bubble rendered outside list |
| MCP Python SDK breaking changes | Pin SDK version, abstract behind `mcp_manager.py` |
| expo-sqlite sync API blocks JS thread during writes | WAL mode, write only on `stream:end` (not per chunk), async API for bulk operations |
| FastAPI WebSocket backpressure | Split read/write tasks, send timeout, disconnect slow consumers |
| Mobile can't reach localhost backend | ngrok tunnel for dev, cloud VM for MVP. Documented in README |
| Prompt injection → unintended tool calls | Tool allowlist, argument validation, `tool:request`/`tool:approve` protocol |
| LLM context window exceeded on long conversations | Sliding context window, 25 messages / 100K token cap |
| MCP sessions accumulate as zombie processes | LRU eviction (max 10), 15-min idle timeout, orphan cleanup on startup |
| Out-of-order messages after reconnection | Queue flush state machine (DRAINING state blocks direct sends) |
| ACK arrives before SQLite insert completes | Pending ACKs reconciliation map |

## Not in Phase 1 (Explicitly Deferred)

- Full authentication (SIWE, JWT, user accounts) — Phase 2 (Phase 1 uses static bearer token only)
- Push notifications — Phase 2
- Multi-agent concurrent connections — Phase 2
- Thinking/reasoning indicators in protocol — Phase 2 (protocol supports `status` messages, UI deferred)
- Wallet integration, transaction approval — Phase 3 (protocol has `tool:request`/`tool:approve` foundation)
- E2E encryption — Phase 4
- Cloud backup / multi-device sync — Phase 4+
- Agent discovery registry — Phase 5

## Sources & References

### Internal References

- Project scope: `agentdm-project-scope.docx` (v1.0, March 2026)

### External References

- Expo SDK 52 docs: https://docs.expo.dev
- FastAPI WebSocket: https://fastapi.tiangolo.com/advanced/websockets/
- MCP Protocol spec (2025-06-18): https://modelcontextprotocol.io
- MCP Python SDK: `pip install mcp` (v1.2+)
- FlashList: https://shopify.github.io/flash-list/
- Zustand v5: https://zustand.docs.pmnd.rs/

### Key Version Constraints

| Library | Version | Constraint |
|---------|---------|-----------|
| Expo SDK | 52+ | expo-sqlite sync API, typed routes default-on, dev builds required |
| FastAPI | 0.135+ | Required for `EventSourceResponse` |
| MCP Protocol | 2025-06-18 | Current protocol version |
| MCP Python SDK | 1.2+ | `ClientSession` for client usage |
| FlashList | 1.7+ | `estimatedItemSize` required |
| Zustand | 5.x | Curried `create()()` pattern |

### Review Agent Reports

All review findings are synthesized in the Enhancement Summary above. Full reports available from the `/deepen-plan` session.
