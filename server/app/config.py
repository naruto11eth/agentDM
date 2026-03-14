from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="AGENTDM_", env_file=".env")

    # Auth
    auth_token: str = "dev-token-change-me"

    # Database
    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/agentdm"

    # LLM Provider: "anthropic", "openai", or "ollama"
    llm_provider: str = "anthropic"

    # Anthropic
    anthropic_api_key: str = ""
    anthropic_model: str = "claude-sonnet-4-20250514"

    # OpenAI
    openai_api_key: str = ""
    openai_model: str = "gpt-4o"

    # Ollama
    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "llama3.2"

    # MCP
    mcp_command: str = ""
    mcp_args: list[str] = []
    mcp_max_sessions: int = 10
    mcp_idle_timeout_s: float = 900.0

    # Rate limiting
    rate_limit_max_messages: int = 10
    rate_limit_window_s: float = 60.0
    max_concurrent_connections: int = 3

    # Context window
    context_max_messages: int = 25
    context_max_tokens: int = 100_000

    # WebSocket
    auth_timeout_s: float = 5.0


settings = Settings()
