"""Assistant API schemas."""

from datetime import datetime

from pydantic import BaseModel, Field, field_validator


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    session_id: str | None = None

    @field_validator("message")
    @classmethod
    def strip_message(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("message must not be empty")
        return value


class SourceRef(BaseModel):
    source: str
    section: str = ""
    score: float | None = None


class ToolCallTrace(BaseModel):
    name: str
    arguments: dict[str, object] = Field(default_factory=dict)
    ok: bool
    error_code: str | None = None


class TicketCard(BaseModel):
    id: int
    title: str
    status: str
    priority: str
    updated_at: str | None = None


class PendingActionView(BaseModel):
    tool: str
    summary: str


class ChatResponse(BaseModel):
    session_id: str
    reply: str
    route: str
    sources: list[SourceRef] = Field(default_factory=list)
    tool_calls: list[ToolCallTrace] = Field(default_factory=list)
    pending_action: PendingActionView | None = None
    degraded: bool = False
    tickets: list[TicketCard] = Field(default_factory=list)


class MessageDetails(BaseModel):
    sources: list[SourceRef] = Field(default_factory=list)
    tool_calls: list[ToolCallTrace] = Field(default_factory=list)
    tickets: list[TicketCard] = Field(default_factory=list)
    degraded: bool = False


class MessageRead(BaseModel):
    id: int
    role: str
    content: str
    route: str | None
    ticket_ids: list[int]
    created_at: datetime
    details: MessageDetails | None = None


class SessionRead(BaseModel):
    id: str
    title: str
    summary: str
    created_at: datetime
    updated_at: datetime
    pending_action: PendingActionView | None = None


class SessionDetail(SessionRead):
    messages: list[MessageRead] = Field(default_factory=list)


class AssistantHealth(BaseModel):
    llm_configured: bool
    llm_model: str
    embedding_model: str | None
    knowledge_base_chunks: int | None
    mcp_reachable: bool


class IngestResult(BaseModel):
    total_chunks: int
    added: int
    removed: int
    unchanged: int
    embedding_model: str
