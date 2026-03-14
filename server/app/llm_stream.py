from __future__ import annotations

import logging
from collections.abc import AsyncGenerator

from .config import settings
from .models import Message

logger = logging.getLogger(__name__)


class LLMError(Exception):
    """Base class for LLM provider errors."""

    def __init__(self, code: str, detail: str) -> None:
        self.code = code
        self.detail = detail
        super().__init__(detail)


def _messages_to_context(messages: list[Message]) -> list[dict[str, str]]:
    """Convert DB messages to LLM context format."""
    context: list[dict[str, str]] = []
    token_count = 0

    for msg in messages:
        # Rough token estimate: 1 token ≈ 4 chars
        estimated_tokens = len(msg.content) // 4
        if token_count + estimated_tokens > settings.context_max_tokens:
            break
        context.append({"role": msg.role, "content": msg.content})
        token_count += estimated_tokens

    return context


async def stream_anthropic(messages: list[dict[str, str]]) -> AsyncGenerator[str, None]:
    """Stream from Anthropic Claude API."""
    try:
        import anthropic

        client = anthropic.AsyncAnthropic(api_key=settings.anthropic_api_key)

        # Separate system message if present
        system_msg = None
        chat_messages = []
        for msg in messages:
            if msg["role"] == "system":
                system_msg = msg["content"]
            else:
                chat_messages.append(msg)

        kwargs: dict = {
            "model": settings.anthropic_model,
            "max_tokens": 4096,
            "messages": chat_messages,
        }
        if system_msg:
            kwargs["system"] = system_msg

        async with client.messages.stream(**kwargs) as stream:
            async for text in stream.text_stream:
                yield text

    except anthropic.RateLimitError:
        raise LLMError("llm_rate_limit", "Anthropic rate limit exceeded")
    except anthropic.APIError as e:
        raise LLMError("llm_error", f"Anthropic API error: {e.message}")


async def stream_openai(messages: list[dict[str, str]]) -> AsyncGenerator[str, None]:
    """Stream from OpenAI API."""
    try:
        from openai import AsyncOpenAI

        client = AsyncOpenAI(api_key=settings.openai_api_key)

        response = await client.chat.completions.create(
            model=settings.openai_model,
            messages=messages,  # type: ignore[arg-type]
            max_tokens=4096,
            stream=True,
        )

        async for chunk in response:
            delta = chunk.choices[0].delta if chunk.choices else None
            if delta and delta.content:
                yield delta.content

    except Exception as e:
        error_msg = str(e)
        if "rate_limit" in error_msg.lower():
            raise LLMError("llm_rate_limit", "OpenAI rate limit exceeded")
        raise LLMError("llm_error", f"OpenAI error: {error_msg}")


async def stream_ollama(messages: list[dict[str, str]]) -> AsyncGenerator[str, None]:
    """Stream from local Ollama instance."""
    try:
        from ollama import AsyncClient

        client = AsyncClient(host=settings.ollama_base_url)

        response = await client.chat(
            model=settings.ollama_model,
            messages=messages,  # type: ignore[arg-type]
            stream=True,
        )

        async for chunk in response:
            content = chunk.get("message", {}).get("content", "")
            if content:
                yield content

    except ConnectionError:
        raise LLMError("mcp_unreachable", "Cannot connect to Ollama — is it running?")
    except Exception as e:
        raise LLMError("llm_error", f"Ollama error: {str(e)}")


async def stream_llm_response(
    context_messages: list[Message],
    user_content: str,
) -> AsyncGenerator[str, None]:
    """Stream LLM response using the configured provider.

    Builds context from conversation history and the new user message,
    then delegates to the appropriate provider.
    """
    messages = _messages_to_context(context_messages)
    messages.append({"role": "user", "content": user_content})

    provider = settings.llm_provider.lower()

    match provider:
        case "anthropic":
            async for chunk in stream_anthropic(messages):
                yield chunk
        case "openai":
            async for chunk in stream_openai(messages):
                yield chunk
        case "ollama":
            async for chunk in stream_ollama(messages):
                yield chunk
        case _:
            raise LLMError("internal_error", f"Unknown LLM provider: {provider}")
