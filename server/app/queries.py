from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from .config import settings
from .models import Conversation, Message


async def get_or_create_conversation(session: AsyncSession, conversation_id: str) -> Conversation:
    """Get existing conversation or create a new one."""
    result = await session.execute(select(Conversation).where(Conversation.id == conversation_id))
    conv = result.scalar_one_or_none()
    if conv:
        return conv

    now = datetime.now(timezone.utc)
    conv = Conversation(id=conversation_id, created_at=now, updated_at=now)
    session.add(conv)
    await session.flush()
    return conv


async def save_message(
    session: AsyncSession,
    *,
    message_id: str,
    conversation_id: str,
    role: str,
    content: str,
    status: str = "complete",
    turn_id: str | None = None,
    metadata: dict | None = None,
) -> Message:
    """Save a message to the database. Uses INSERT ... ON CONFLICT for idempotency."""
    existing = await session.execute(select(Message).where(Message.id == message_id))
    if existing.scalar_one_or_none():
        return existing.scalar_one()

    msg = Message(
        id=message_id,
        conversation_id=conversation_id,
        turn_id=turn_id,
        role=role,
        content=content,
        status=status,
        created_at=datetime.now(timezone.utc),
        metadata_json=json.dumps(metadata) if metadata else None,
    )
    session.add(msg)

    # Update conversation timestamp and title
    conv_result = await session.execute(select(Conversation).where(Conversation.id == conversation_id))
    conv = conv_result.scalar_one_or_none()
    if conv:
        conv.updated_at = datetime.now(timezone.utc)
        if not conv.title and role == "user":
            conv.title = content[:60]

    await session.flush()
    return msg


async def get_recent_messages(
    session: AsyncSession,
    conversation_id: str,
    limit: int | None = None,
) -> list[Message]:
    """Load recent messages for LLM context, respecting token budget."""
    max_messages = limit or settings.context_max_messages

    result = await session.execute(
        select(Message)
        .where(Message.conversation_id == conversation_id)
        .order_by(Message.created_at.desc())
        .limit(max_messages)
    )
    messages = list(result.scalars().all())
    messages.reverse()
    return messages


async def message_exists(session: AsyncSession, message_id: str) -> bool:
    """Check if a message with this ID already exists (for idempotency)."""
    result = await session.execute(select(Message.id).where(Message.id == message_id))
    return result.scalar_one_or_none() is not None


async def get_complete_response(session: AsyncSession, original_message_id: str) -> Message | None:
    """Find a complete assistant response to a given user message (for retry logic)."""
    user_msg = await session.execute(select(Message).where(Message.id == original_message_id))
    user_message = user_msg.scalar_one_or_none()
    if not user_message:
        return None

    result = await session.execute(
        select(Message)
        .where(
            Message.conversation_id == user_message.conversation_id,
            Message.role == "assistant",
            Message.status == "complete",
            Message.created_at > user_message.created_at,
        )
        .order_by(Message.created_at.asc())
        .limit(1)
    )
    return result.scalar_one_or_none()
