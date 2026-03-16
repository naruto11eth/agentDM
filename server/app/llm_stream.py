from __future__ import annotations

import logging
from collections.abc import AsyncGenerator
from dataclasses import dataclass

from .config import settings
from .models import Message

logger = logging.getLogger(__name__)


class LLMError(Exception):
    def __init__(self, code: str, detail: str) -> None:
        self.code = code
        self.detail = detail
        super().__init__(detail)


@dataclass
class LLMConfig:
    """Per-request LLM configuration. Sent by the mobile client with each message."""
    provider: str
    model: str
    api_key: str = ""
    base_url: str | None = None

    @classmethod
    def from_dict(cls, data: dict | None) -> "LLMConfig":
        if data:
            return cls(
                provider=data.get("provider", settings.llm_provider),
                model=data.get("model", ""),
                api_key=data.get("api_key", ""),
                base_url=data.get("base_url"),
            )
        # Fallback to global settings
        return cls(
            provider=settings.llm_provider,
            model=_get_default_model(),
            api_key=_get_default_key(),
            base_url=settings.ollama_base_url if settings.llm_provider == "ollama" else None,
        )


def _get_default_model() -> str:
    match settings.llm_provider:
        case "anthropic": return settings.anthropic_model
        case "openai": return settings.openai_model
        case "ollama": return settings.ollama_model
        case _: return ""


def _get_default_key() -> str:
    match settings.llm_provider:
        case "anthropic": return settings.anthropic_api_key
        case "openai": return settings.openai_api_key
        case _: return ""


def _messages_to_context(messages: list[Message], max_tokens: int | None = None) -> list[dict[str, str]]:
    context: list[dict[str, str]] = []
    token_count = 0
    limit = max_tokens or settings.context_max_tokens

    for msg in messages:
        estimated_tokens = len(msg.content) // 4
        if token_count + estimated_tokens > limit:
            break
        context.append({"role": msg.role, "content": msg.content})
        token_count += estimated_tokens

    return context


async def stream_anthropic(messages: list[dict[str, str]], config: LLMConfig) -> AsyncGenerator[str, None]:
    try:
        import anthropic

        client = anthropic.AsyncAnthropic(api_key=config.api_key)

        system_msg = None
        chat_messages = []
        for msg in messages:
            if msg["role"] == "system":
                system_msg = msg["content"]
            else:
                chat_messages.append(msg)

        kwargs: dict = {
            "model": config.model,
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
    except anthropic.AuthenticationError:
        raise LLMError("auth_failed", "Invalid Anthropic API key")
    except anthropic.APIError as e:
        raise LLMError("llm_error", f"Anthropic error: {e.message}")


async def stream_openai(messages: list[dict[str, str]], config: LLMConfig) -> AsyncGenerator[str, None]:
    try:
        from openai import AsyncOpenAI

        kwargs: dict = {"api_key": config.api_key}
        if config.base_url:
            kwargs["base_url"] = config.base_url

        client = AsyncOpenAI(**kwargs)

        response = await client.chat.completions.create(
            model=config.model,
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
        if "authentication" in error_msg.lower() or "api key" in error_msg.lower():
            raise LLMError("auth_failed", "Invalid OpenAI API key")
        raise LLMError("llm_error", f"OpenAI error: {error_msg}")


async def stream_ollama(messages: list[dict[str, str]], config: LLMConfig) -> AsyncGenerator[str, None]:
    try:
        from ollama import AsyncClient

        host = config.base_url or settings.ollama_base_url
        client = AsyncClient(host=host)

        response = await client.chat(
            model=config.model,
            messages=messages,  # type: ignore[arg-type]
            stream=True,
            think=False,
        )

        async for chunk in response:
            if not chunk.message:
                continue
            content = chunk.message.content or ""
            # Some models (qwen3.5) emit "thinking" tokens before content
            thinking = getattr(chunk.message, "thinking", None) or ""
            if content:
                yield content
            elif thinking and not content:
                # Skip thinking tokens — don't yield them to the user
                # but keep consuming so we eventually get content
                continue

    except ConnectionError:
        raise LLMError("mcp_unreachable", "Cannot connect to Ollama — is it running?")
    except Exception as e:
        raise LLMError("llm_error", f"Ollama error: {str(e)}")


async def stream_llm_response(
    context_messages: list[Message],
    user_content: str,
    config: LLMConfig,
) -> AsyncGenerator[str, None]:
    """Stream LLM response using per-request provider config."""
    messages = _messages_to_context(context_messages)
    messages.append({"role": "user", "content": user_content})

    provider = config.provider.lower()

    match provider:
        case "anthropic":
            async for chunk in stream_anthropic(messages, config):
                yield chunk
        case "openai" | "custom":
            async for chunk in stream_openai(messages, config):
                yield chunk
        case "ollama":
            async for chunk in stream_ollama(messages, config):
                yield chunk
        case _:
            raise LLMError("internal_error", f"Unknown provider: {provider}")
