"""Configuration for the AI support assistant (LLM, RAG, MCP, memory)."""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]
REPO_ROOT = BACKEND_ROOT.parent


class AssistantSettings(BaseSettings):
    """Runtime settings for the assistant, loaded from environment / .env."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # --- LLM -------------------------------------------------------------
    gemini_api_key: SecretStr | None = Field(default=None, alias="GEMINI_API_KEY")
    gemini_model: str = Field(default="gemini-3.5-flash-lite", alias="GEMINI_MODEL")
    llm_temperature: float = Field(default=0.1, alias="LLM_TEMPERATURE")
    llm_timeout_seconds: float = Field(default=30.0, alias="LLM_TIMEOUT_SECONDS")
    llm_max_retries: int = Field(default=3, alias="LLM_MAX_RETRIES")

    # --- Embeddings / RAG -------------------------------------------------
    embedding_provider: Literal["gemini", "local", "hash"] = Field(
        default="gemini",
        alias="EMBEDDING_PROVIDER",
    )
    gemini_embedding_model: str = Field(
        default="gemini-embedding-001",
        alias="GEMINI_EMBEDDING_MODEL",
    )
    local_embedding_model: str = Field(
        default="sentence-transformers/all-MiniLM-L6-v2",
        alias="LOCAL_EMBEDDING_MODEL",
    )
    knowledge_base_dir: Path = Field(
        default=REPO_ROOT / "data" / "support_assistant_rag_knowledge_base",
        alias="KNOWLEDGE_BASE_DIR",
    )
    vector_store_dir: Path = Field(
        default=BACKEND_ROOT / "data" / "chroma",
        alias="VECTOR_STORE_DIR",
    )
    vector_collection: str = Field(default="support_kb", alias="VECTOR_COLLECTION")
    rag_top_k: int = Field(default=4, alias="RAG_TOP_K")
    # Cosine similarity below which a chunk is treated as "not relevant".
    # Scales differ per embedding model, so the default depends on provider.
    rag_min_score: float | None = Field(default=None, alias="RAG_MIN_SCORE")
    chunk_max_chars: int = Field(default=500, alias="CHUNK_MAX_CHARS")

    # --- MCP --------------------------------------------------------------
    mcp_server_url: str = Field(
        default="http://127.0.0.1:8001/mcp",
        alias="MCP_SERVER_URL",
    )
    mcp_host: str = Field(default="127.0.0.1", alias="MCP_HOST")
    mcp_port: int = Field(default=8001, alias="MCP_PORT")
    mcp_timeout_seconds: float = Field(default=10.0, alias="MCP_TIMEOUT_SECONDS")
    # Shared secret used to sign short-lived identity tokens sent to MCP.
    mcp_auth_secret: SecretStr = Field(
        default=SecretStr("dev-only-change-me"),
        alias="MCP_AUTH_SECRET",
    )
    mcp_token_ttl_seconds: int = Field(default=120, alias="MCP_TOKEN_TTL_SECONDS")

    # --- Conversation memory ---------------------------------------------
    memory_database_url: str = Field(
        default="sqlite:///./data/assistant_memory.db",
        alias="ASSISTANT_MEMORY_DATABASE_URL",
    )
    # Number of most recent messages kept verbatim in the prompt.
    memory_recent_messages: int = Field(default=8, alias="MEMORY_RECENT_MESSAGES")
    # Summarize when unsummarized messages exceed this count.
    memory_summarize_after: int = Field(default=12, alias="MEMORY_SUMMARIZE_AFTER")
    # How many previous sessions to surface for cross-session continuity.
    memory_prior_sessions: int = Field(default=3, alias="MEMORY_PRIOR_SESSIONS")

    # --- Agent ------------------------------------------------------------
    agent_max_steps: int = Field(default=6, alias="AGENT_MAX_STEPS")

    @property
    def effective_min_score(self) -> float:
        if self.rag_min_score is not None:
            return self.rag_min_score
        return {"gemini": 0.62, "local": 0.30, "hash": 0.12}[self.embedding_provider]

    @property
    def llm_configured(self) -> bool:
        return self.gemini_api_key is not None and bool(
            self.gemini_api_key.get_secret_value().strip()
        )


@lru_cache
def get_assistant_settings() -> AssistantSettings:
    """Return cached assistant settings."""
    return AssistantSettings()
