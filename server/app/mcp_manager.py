from __future__ import annotations

import logging
import time
from contextlib import AsyncExitStack

from mcp import ClientSession
from mcp.client.stdio import StdioServerParameters, stdio_client

from .config import settings

logger = logging.getLogger(__name__)


class MCPSessionManager:
    """Manages MCP client sessions with LRU eviction and idle timeout.

    Each conversation gets its own MCP session (child process via stdio).
    Sessions are kept alive for the conversation's duration and evicted
    when the max concurrent session limit is reached or idle timeout expires.
    """

    def __init__(
        self,
        max_sessions: int | None = None,
        idle_timeout_s: float | None = None,
    ) -> None:
        self._max_sessions = max_sessions or settings.mcp_max_sessions
        self._idle_timeout = idle_timeout_s or settings.mcp_idle_timeout_s
        self._sessions: dict[str, _SessionEntry] = {}

    @property
    def active_count(self) -> int:
        return len(self._sessions)

    async def get_session(
        self,
        conversation_id: str,
        command: str | None = None,
        args: list[str] | None = None,
    ) -> ClientSession | None:
        """Get or create an MCP session for a conversation.

        Returns None if MCP is not configured (no command specified).
        """
        cmd = command or settings.mcp_command
        cmd_args = args or settings.mcp_args

        if not cmd:
            return None

        # Reuse existing session
        if conversation_id in self._sessions:
            entry = self._sessions[conversation_id]
            entry.last_used = time.monotonic()
            return entry.session

        # Evict idle sessions first
        await self._evict_idle()

        # Evict LRU if at capacity
        if len(self._sessions) >= self._max_sessions:
            await self._evict_lru()

        # Create new session
        try:
            entry = await self._create_session(conversation_id, cmd, cmd_args)
            self._sessions[conversation_id] = entry
            logger.info("Created MCP session for conversation %s (total: %d)", conversation_id, len(self._sessions))
            return entry.session
        except Exception:
            logger.exception("Failed to create MCP session for conversation %s", conversation_id)
            return None

    async def get_tools(self, conversation_id: str) -> list[dict]:
        """Get available tools from the MCP session for a conversation."""
        entry = self._sessions.get(conversation_id)
        if not entry:
            return []

        try:
            tools_result = await entry.session.list_tools()
            return [
                {
                    "name": tool.name,
                    "description": tool.description or "",
                    "inputSchema": tool.inputSchema if hasattr(tool, "inputSchema") else {},
                }
                for tool in tools_result.tools
            ]
        except Exception:
            logger.exception("Failed to list MCP tools for conversation %s", conversation_id)
            return []

    async def close_session(self, conversation_id: str) -> None:
        """Close and remove a specific session."""
        entry = self._sessions.pop(conversation_id, None)
        if entry:
            try:
                await entry.stack.aclose()
                logger.info("Closed MCP session for conversation %s", conversation_id)
            except Exception:
                logger.exception("Error closing MCP session for conversation %s", conversation_id)

    async def close_all(self) -> None:
        """Close all active sessions. Called on server shutdown."""
        for conv_id in list(self._sessions):
            await self.close_session(conv_id)

    async def _create_session(self, conversation_id: str, command: str, args: list[str]) -> _SessionEntry:
        stack = AsyncExitStack()
        server_params = StdioServerParameters(command=command, args=args)

        read_stream, write_stream = await stack.enter_async_context(stdio_client(server_params))
        session = await stack.enter_async_context(ClientSession(read_stream, write_stream))
        await session.initialize()

        return _SessionEntry(session=session, stack=stack, last_used=time.monotonic())

    async def _evict_lru(self) -> None:
        """Evict the least recently used session."""
        if not self._sessions:
            return
        oldest_id = min(self._sessions, key=lambda k: self._sessions[k].last_used)
        logger.info("Evicting LRU MCP session: %s", oldest_id)
        await self.close_session(oldest_id)

    async def _evict_idle(self) -> None:
        """Evict sessions that have been idle longer than the timeout."""
        now = time.monotonic()
        idle_ids = [
            conv_id
            for conv_id, entry in self._sessions.items()
            if now - entry.last_used > self._idle_timeout
        ]
        for conv_id in idle_ids:
            logger.info("Evicting idle MCP session: %s", conv_id)
            await self.close_session(conv_id)


class _SessionEntry:
    __slots__ = ("session", "stack", "last_used")

    def __init__(self, session: ClientSession, stack: AsyncExitStack, last_used: float) -> None:
        self.session = session
        self.stack = stack
        self.last_used = last_used
