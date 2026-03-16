from __future__ import annotations

import asyncio
import logging
import signal
import time
import uuid
from collections import deque
from contextlib import asynccontextmanager
from dataclasses import dataclass, field

from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from starlette.middleware.base import BaseHTTPMiddleware

from .config import settings
from .llm_stream import LLMConfig, LLMError, stream_llm_response
from .mcp_manager import MCPSessionManager
from .models import CREATE_TABLES_SQL
from .protocol import (
    AckResponse,
    AgentInfoResponse,
    AuthFailResponse,
    AuthOkResponse,
    ErrorResponse,
    MessageRetry,
    MessageSend,
    PingMessage,
    PongResponse,
    StreamChunkResponse,
    StreamEndResponse,
    ToolApprove,
    parse_client_message,
)
from . import queries

logger = logging.getLogger(__name__)

engine = create_async_engine(settings.database_url, pool_size=5)
async_session_factory = async_sessionmaker(engine, expire_on_commit=False)
mcp_manager = MCPSessionManager()

# Track active connections per token
active_connections: dict[str, set[WebSocket]] = {}


@dataclass
class RateLimit:
    max_requests: int = settings.rate_limit_max_messages
    window_seconds: float = settings.rate_limit_window_s
    _timestamps: deque[float] = field(default_factory=deque)

    def allow(self) -> bool:
        now = time.monotonic()
        while self._timestamps and now - self._timestamps[0] > self.window_seconds:
            self._timestamps.popleft()
        if len(self._timestamps) >= self.max_requests:
            return False
        self._timestamps.append(now)
        return True


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: create tables
    async with engine.begin() as conn:
        for statement in CREATE_TABLES_SQL.strip().split(";"):
            stmt = statement.strip()
            if stmt:
                await conn.execute(text(stmt))
    logger.info("Database tables created")

    yield

    # Shutdown: close MCP sessions and engine
    await mcp_manager.close_all()
    await engine.dispose()
    logger.info("Shutdown complete")


app = FastAPI(title="AgentDM", version="0.1.0", lifespan=lifespan)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):  # type: ignore[override]
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        return response


app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET"],
    allow_headers=["*"],
)

# Allowed WebSocket origins (empty = allow all, for dev)
ALLOWED_ORIGINS: set[str] = set()


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket) -> None:
    # Origin validation
    if ALLOWED_ORIGINS:
        origin = websocket.headers.get("origin", "")
        if origin and origin not in ALLOWED_ORIGINS:
            await websocket.close(code=4003, reason="origin not allowed")
            return

    await websocket.accept()

    # Step 1: Authenticate via first message
    try:
        raw = await asyncio.wait_for(websocket.receive_json(), timeout=settings.auth_timeout_s)
        msg = parse_client_message(raw)
    except asyncio.TimeoutError:
        await websocket.send_json(AuthFailResponse(reason="Auth timeout").model_dump())
        await websocket.close(code=4001, reason="auth timeout")
        return
    except Exception:
        await websocket.send_json(AuthFailResponse(reason="Invalid auth message").model_dump())
        await websocket.close(code=4001, reason="invalid auth")
        return

    if not hasattr(msg, "token") or msg.token != settings.auth_token:  # type: ignore[union-attr]
        await websocket.send_json(AuthFailResponse(reason="Invalid token").model_dump())
        await websocket.close(code=4001, reason="unauthorized")
        return

    # Check concurrent connection limit
    token_connections = active_connections.setdefault(settings.auth_token, set())
    if len(token_connections) >= settings.max_concurrent_connections:
        await websocket.send_json(ErrorResponse(message_id=None, code="rate_limited", detail="Too many concurrent connections").model_dump())
        await websocket.close(code=4002, reason="too many connections")
        return

    token_connections.add(websocket)
    await websocket.send_json(AuthOkResponse().model_dump())
    logger.info("Client authenticated (connections: %d)", len(token_connections))

    rate_limiter = RateLimit()

    try:
        await _handle_connection(websocket, rate_limiter)
    except WebSocketDisconnect:
        logger.info("Client disconnected")
    except Exception:
        logger.exception("WebSocket handler error")
    finally:
        token_connections.discard(websocket)
        if not token_connections:
            active_connections.pop(settings.auth_token, None)


async def _handle_connection(websocket: WebSocket, rate_limiter: RateLimit) -> None:
    """Main connection handler with split read/write pattern."""

    async def heartbeat() -> None:
        """Send periodic pong to keep connection alive."""
        while True:
            await asyncio.sleep(25)
            try:
                await websocket.send_json(PongResponse().model_dump())
            except Exception:
                return

    heartbeat_task = asyncio.create_task(heartbeat())

    try:
        async for raw in websocket.iter_json():
            try:
                msg = parse_client_message(raw)
            except Exception as e:
                await websocket.send_json(ErrorResponse(message_id=None, code="validation_error", detail=str(e)).model_dump())
                continue

            if isinstance(msg, PingMessage):
                await websocket.send_json(PongResponse().model_dump())
                continue

            if isinstance(msg, (MessageSend, MessageRetry)):
                if not rate_limiter.allow():
                    await websocket.send_json(
                        ErrorResponse(message_id=msg.id, code="rate_limited", detail="Rate limit exceeded").model_dump()
                    )
                    continue
                # Process message in a separate task so the read loop stays responsive
                asyncio.create_task(_handle_message(websocket, msg))
                continue

            if isinstance(msg, ToolApprove):
                # Phase 1: log tool approval, auto-approve is the default
                logger.info("Tool approval: %s for %s = %s", msg.tool, msg.message_id, msg.approved)
                continue

    finally:
        heartbeat_task.cancel()
        try:
            await heartbeat_task
        except asyncio.CancelledError:
            pass


async def _handle_message(websocket: WebSocket, msg: MessageSend | MessageRetry) -> None:
    """Process a user message: persist, stream LLM response, persist response."""
    response_id = str(uuid.uuid4())
    conversation_id = msg.conversation_id

    try:
        async with async_session_factory() as session:
            # Ensure conversation exists
            await queries.get_or_create_conversation(session, conversation_id)

            # Handle retry
            if isinstance(msg, MessageRetry):
                existing = await queries.get_complete_response(session, msg.original_message_id)
                if existing:
                    await websocket.send_json(
                        StreamEndResponse(
                            message_id=existing.id,
                            conversation_id=conversation_id,
                            content=existing.content,
                        ).model_dump()
                    )
                    await session.commit()
                    return

            # Check idempotency
            if isinstance(msg, MessageSend) and await queries.message_exists(session, msg.id):
                await websocket.send_json(AckResponse(message_id=msg.id).model_dump())
                await session.commit()
                return

            # Persist user message
            user_content = msg.content if isinstance(msg, MessageSend) else ""
            if isinstance(msg, MessageSend):
                await queries.save_message(
                    session,
                    message_id=msg.id,
                    conversation_id=conversation_id,
                    role="user",
                    content=user_content,
                    status="complete",
                )
                await session.commit()

            # ACK
            await websocket.send_json(AckResponse(message_id=msg.id).model_dump())

            # Build LLM config from per-message agent_config (or fall back to global settings)
            agent_cfg = msg.agent_config if isinstance(msg, MessageSend) and msg.agent_config else None
            llm_config = LLMConfig.from_dict(agent_cfg.model_dump() if agent_cfg else None)

            # Load context for LLM
            async with async_session_factory() as ctx_session:
                context_messages = await queries.get_recent_messages(ctx_session, conversation_id)

            # Stream LLM response
            accumulated: list[str] = []
            try:
                async for chunk in stream_llm_response(context_messages, user_content, llm_config):
                    accumulated.append(chunk)
                    await websocket.send_json(
                        StreamChunkResponse(
                            message_id=response_id,
                            conversation_id=conversation_id,
                            content=chunk,
                        ).model_dump()
                    )
            except LLMError as e:
                await websocket.send_json(
                    ErrorResponse(message_id=response_id, code=e.code, detail=e.detail).model_dump()
                )
                return

            # Persist complete response
            full_content = "".join(accumulated)
            async with async_session_factory() as save_session:
                await queries.save_message(
                    save_session,
                    message_id=response_id,
                    conversation_id=conversation_id,
                    role="assistant",
                    content=full_content,
                    status="complete",
                    metadata={"model": llm_config.model, "provider": llm_config.provider},
                )
                await save_session.commit()

            # Send stream:end with full content (source of truth for client)
            await websocket.send_json(
                StreamEndResponse(
                    message_id=response_id,
                    conversation_id=conversation_id,
                    content=full_content,
                ).model_dump()
            )

    except WebSocketDisconnect:
        raise
    except Exception as exc:
        import traceback
        traceback.print_exc()
        logger.exception("Error handling message %s", msg.id)
        try:
            await websocket.send_json(
                ErrorResponse(message_id=msg.id, code="internal_error", detail="Internal server error").model_dump()
            )
        except Exception:
            pass


