from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field


# --- Client -> Server ---

class AuthMessage(BaseModel):
    type: Literal["auth"]
    token: str
    version: Literal[1]


class AgentConfig(BaseModel):
    provider: Literal["anthropic", "openai", "ollama", "custom"]
    model: str
    api_key: str = ""
    base_url: str | None = None


class MessageSend(BaseModel):
    type: Literal["message:send"]
    id: str = Field(pattern=r"^[a-f0-9\-]{36}$")
    conversation_id: str = Field(pattern=r"^[a-f0-9\-]{36}$")
    content: str = Field(max_length=4096)
    agent_config: AgentConfig | None = None


class MessageRetry(BaseModel):
    type: Literal["message:retry"]
    id: str = Field(pattern=r"^[a-f0-9\-]{36}$")
    conversation_id: str = Field(pattern=r"^[a-f0-9\-]{36}$")
    original_message_id: str = Field(pattern=r"^[a-f0-9\-]{36}$")


class ToolApprove(BaseModel):
    type: Literal["tool:approve"]
    message_id: str
    tool: str
    approved: bool


class PingMessage(BaseModel):
    type: Literal["ping"]


ClientMessage = Annotated[
    AuthMessage | MessageSend | MessageRetry | ToolApprove | PingMessage,
    Field(discriminator="type"),
]


# --- Server -> Client ---

class AuthOkResponse(BaseModel):
    type: Literal["auth:ok"] = "auth:ok"
    version: int = 1


class AuthFailResponse(BaseModel):
    type: Literal["auth:fail"] = "auth:fail"
    reason: str


class AgentInfoResponse(BaseModel):
    type: Literal["agent:info"] = "agent:info"
    conversation_id: str
    name: str
    tools: list[dict[str, Any]]
    model: str


class AckResponse(BaseModel):
    type: Literal["ack"] = "ack"
    message_id: str


class StatusResponse(BaseModel):
    type: Literal["status"] = "status"
    message_id: str
    status: str


class StreamChunkResponse(BaseModel):
    type: Literal["stream:chunk"] = "stream:chunk"
    message_id: str
    conversation_id: str
    content: str


class StreamEndResponse(BaseModel):
    type: Literal["stream:end"] = "stream:end"
    message_id: str
    conversation_id: str
    content: str


class ToolRequestResponse(BaseModel):
    type: Literal["tool:request"] = "tool:request"
    message_id: str
    tool: str
    args: dict[str, Any]
    requires_approval: bool = False


class ToolResultResponse(BaseModel):
    type: Literal["tool:result"] = "tool:result"
    message_id: str
    tool: str
    result: Any


class ErrorResponse(BaseModel):
    type: Literal["error"] = "error"
    message_id: str | None
    code: str
    detail: str


class PongResponse(BaseModel):
    type: Literal["pong"] = "pong"


def parse_client_message(data: dict[str, Any]) -> AuthMessage | MessageSend | MessageRetry | ToolApprove | PingMessage:
    """Parse raw JSON dict into a typed client message."""
    msg_type = data.get("type")
    match msg_type:
        case "auth":
            return AuthMessage.model_validate(data)
        case "message:send":
            return MessageSend.model_validate(data)
        case "message:retry":
            return MessageRetry.model_validate(data)
        case "tool:approve":
            return ToolApprove.model_validate(data)
        case "ping":
            return PingMessage.model_validate(data)
        case _:
            raise ValueError(f"Unknown message type: {msg_type}")
