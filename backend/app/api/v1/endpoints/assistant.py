"""AI support assistant endpoints."""

from typing import Annotated, Any

from fastapi import APIRouter, Depends

from app.api.deps import DbSession, RequireUserId, UserSvc
from app.assistant.factory import get_assistant_service
from app.assistant.memory.store import SessionNotFoundError, SessionView
from app.assistant.service import AssistantService
from app.core.exceptions import AppError, NotFoundError
from app.mcp_server.ticket_tools import TicketToolService
from app.schemas.assistant import (
    AssistantHealth,
    ChatRequest,
    ChatResponse,
    IngestResult,
    MessageRead,
    PendingActionView,
    SessionDetail,
    SessionRead,
    TicketCard,
)

router = APIRouter(prefix="/assistant", tags=["assistant"])

AssistantSvc = Annotated[AssistantService, Depends(get_assistant_service)]


class ForbiddenError(AppError):
    status_code = 403
    default_code = "FORBIDDEN"


def _pending(view: SessionView) -> PendingActionView | None:
    pa = view.pending_action
    return PendingActionView(tool=pa["tool"], summary=pa["summary"]) if pa else None


def _session_read(view: SessionView) -> dict[str, Any]:
    return {
        "id": view.id,
        "title": view.title,
        "summary": view.summary,
        "created_at": view.created_at,
        "updated_at": view.updated_at,
        "pending_action": _pending(view),
    }


@router.post("/chat", response_model=ChatResponse)
async def chat(
    body: ChatRequest,
    user_id: RequireUserId,
    users: UserSvc,
    assistant: AssistantSvc,
) -> ChatResponse:
    """Send one message to the assistant (creates a session when none is given)."""
    user = users.require_user(user_id)
    try:
        result = await assistant.chat(
            {"id": user.id, "name": user.name, "role": user.role},
            body.message,
            body.session_id,
        )
    except SessionNotFoundError as exc:
        raise NotFoundError("Conversation not found", code="SESSION_NOT_FOUND") from exc
    return ChatResponse.model_validate(result, from_attributes=True)


@router.get("/sessions", response_model=list[SessionRead])
def list_sessions(user_id: RequireUserId, assistant: AssistantSvc) -> list[SessionRead]:
    """List the caller's own conversations, newest first."""
    return [
        SessionRead(**_session_read(s)) for s in assistant.memory.list_sessions(user_id)
    ]


@router.get("/sessions/{session_id}", response_model=SessionDetail)
def get_session(
    session_id: str, user_id: RequireUserId, assistant: AssistantSvc
) -> SessionDetail:
    """Return one of the caller's conversations with its messages."""
    try:
        view = assistant.memory.get_session(session_id, user_id)
    except SessionNotFoundError as exc:
        raise NotFoundError("Conversation not found", code="SESSION_NOT_FOUND") from exc
    return SessionDetail(
        **_session_read(view),
        messages=[MessageRead(**m.__dict__) for m in view.messages],
    )


@router.get("/my-tickets", response_model=list[TicketCard])
def my_tickets(
    user_id: RequireUserId, db: DbSession, limit: int = 6
) -> list[TicketCard]:
    """Recently updated tickets the caller may see (same policy as the MCP tools)."""
    tools = TicketToolService(lambda: db)
    result = tools.search_tickets(user_id, "", limit=max(1, min(limit, 10)))
    return [TicketCard(**t) for t in result.get("tickets", [])]


@router.get("/health", response_model=AssistantHealth)
async def health(assistant: AssistantSvc) -> AssistantHealth:
    """Report whether the LLM, knowledge base and MCP server are usable."""
    kb = assistant.knowledge_base
    ping = getattr(assistant.tools, "ping", None)
    return AssistantHealth(
        llm_configured=assistant.settings.llm_configured,
        llm_model=assistant.settings.gemini_model,
        embedding_model=kb.embedding_model if kb else None,
        knowledge_base_chunks=kb.count() if kb else None,
        mcp_reachable=bool(await ping()) if ping else True,
    )


@router.post("/ingest", response_model=IngestResult)
def ingest(
    user_id: RequireUserId, users: UserSvc, assistant: AssistantSvc
) -> IngestResult:
    """Re-ingest the knowledge pack (admin only; unchanged chunks are skipped)."""
    if users.require_user(user_id).role != "admin":
        raise ForbiddenError("Only administrators can re-ingest the knowledge base")
    kb = assistant.knowledge_base
    if kb is None:
        raise AppError("Knowledge base is unavailable", code="KB_UNAVAILABLE")
    report = kb.ingest_directory(
        assistant.settings.knowledge_base_dir, assistant.settings.chunk_max_chars
    )
    return IngestResult(**report.__dict__)
