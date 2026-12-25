"""Assistant application service: memory + context + graph execution."""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Any

from app.assistant.config import AssistantSettings
from app.assistant.graph import AssistantGraph, AssistantState
from app.assistant.llm import AssistantLLM, LLMUnavailableError
from app.assistant.mcp_client import TicketToolClient
from app.assistant.memory.store import MemoryStore, MessageView, SessionView
from app.assistant.rag.vector_store import KnowledgeBase

logger = logging.getLogger(__name__)

MAX_CONTEXT_MESSAGE_CHARS = 600


@dataclass
class ChatResult:
    session_id: str
    reply: str
    route: str
    sources: list[dict[str, Any]] = field(default_factory=list)
    tool_calls: list[dict[str, Any]] = field(default_factory=list)
    pending_action: dict[str, Any] | None = None
    degraded: bool = False
    tickets: list[dict[str, Any]] = field(default_factory=list)


def _clip(text: str, limit: int = MAX_CONTEXT_MESSAGE_CHARS) -> str:
    text = text.strip()
    return text if len(text) <= limit else text[: limit - 3] + "..."


def _refs(ids: list[int]) -> str:
    return ", ".join(f"#{i}" for i in ids)


def _ticket_refs(messages: list[MessageView]) -> list[int]:
    ids: list[int] = []
    for m in messages:
        ids.extend(m.ticket_ids)
    return sorted(set(ids))


class AssistantService:
    """Runs one chat turn: load memory -> run graph -> persist -> summarize."""

    def __init__(
        self,
        settings: AssistantSettings,
        llm: AssistantLLM,
        memory: MemoryStore,
        tools: TicketToolClient,
        knowledge_base: KnowledgeBase | None,
    ) -> None:
        self.settings = settings
        self.llm = llm
        self.memory = memory
        self.tools = tools
        self.knowledge_base = knowledge_base
        self.graph = AssistantGraph(llm, knowledge_base, tools, settings)

    # ---------------------------------------------------------------- context
    def build_context(self, session: SessionView, user_id: int) -> str:
        """Assemble memory for the prompt: prior sessions, summary, recent turns."""
        parts: list[str] = []
        prior = self.memory.prior_sessions(
            user_id, session.id, self.settings.memory_prior_sessions
        )
        if prior:
            parts.append("Earlier conversations with this user (most recent first):")
            for s in prior:
                when = s.updated_at.strftime("%Y-%m-%d %H:%M UTC")
                refs = _ticket_refs(s.messages)
                if s.summary:
                    gist = s.summary
                else:
                    user_lines = [m.content for m in s.messages if m.role == "user"][
                        -3:
                    ]
                    gist = " | ".join(_clip(t, 200) for t in user_lines)
                ref_text = f" Tickets referenced: {_refs(refs)}." if refs else ""
                parts.append(f"- [{when}] {gist}{ref_text}")
        if session.summary:
            parts.append(
                f"Summary of earlier messages in this conversation:\n{session.summary}"
            )
        recent = [m for m in session.messages if m.id > session.summarized_until]
        recent = recent[-self.settings.memory_recent_messages :]
        if recent:
            parts.append("Recent messages in this conversation:")
            for m in recent:
                ref_note = f" (tickets: {_refs(m.ticket_ids)})" if m.ticket_ids else ""
                parts.append(f"{m.role}: {_clip(m.content)}{ref_note}")
        current_refs = _ticket_refs(session.messages)
        if current_refs:
            parts.append(
                f"Tickets referenced in this conversation: {_refs(current_refs)}"
            )
        return "\n".join(parts) if parts else "(no previous conversation)"

    async def _maybe_summarize(self, session_id: str, user_id: int) -> None:
        session = self.memory.get_session(session_id, user_id)
        unsummarized = [m for m in session.messages if m.id > session.summarized_until]
        if len(unsummarized) <= self.settings.memory_summarize_after:
            return
        to_fold = unsummarized[: -self.settings.memory_recent_messages]
        if not to_fold:
            return
        transcript = "\n".join(
            f"{m.role}{f' (tickets {_refs(m.ticket_ids)})' if m.ticket_ids else ''}: "
            f"{_clip(m.content, 1000)}"
            for m in to_fold
        )
        try:
            summary = await self.llm.summarize(session.summary, transcript)
        except LLMUnavailableError:
            logger.info("summary_skipped reason=llm_unavailable session=%s", session_id)
            return
        self.memory.set_summary(session_id, user_id, summary, to_fold[-1].id)
        logger.info("summary_updated session=%s folded=%s", session_id, len(to_fold))

    # ------------------------------------------------------------------- chat
    async def chat(
        self,
        user: dict[str, Any],
        message: str,
        session_id: str | None = None,
    ) -> ChatResult:
        user_id = int(user["id"])
        session = (
            self.memory.get_session(session_id, user_id)
            if session_id
            else self.memory.create_session(user_id)
        )
        context = self.build_context(session, user_id)
        self.memory.add_message(session.id, user_id, "user", message)

        state: AssistantState = {
            "user": user,
            "message": message,
            "context": context,
            "pending_action": session.pending_action,
        }
        result = await self.graph.run(state)

        reply = result.get("reply") or "Sorry, I couldn't produce a response."
        route = result.get("route", "unknown")
        new_pending = result.get("new_pending_action")
        ticket_ids = list(result.get("ticket_ids", []))
        if new_pending and isinstance(
            new_pending.get("arguments", {}).get("ticket_id"), int
        ):
            ticket_ids.append(new_pending["arguments"]["ticket_id"])

        chat_result = ChatResult(
            session_id=session.id,
            reply=reply,
            route=route,
            sources=result.get("sources", []),
            tool_calls=result.get("tool_calls", []),
            pending_action=(
                {"tool": new_pending["tool"], "summary": new_pending["summary"]}
                if new_pending
                else None
            ),
            degraded=bool(result.get("degraded")),
            tickets=sorted(
                (result.get("tickets") or {}).values(), key=lambda t: int(t["id"])
            ),
        )
        self.memory.add_message(
            session.id,
            user_id,
            "assistant",
            reply,
            route=route,
            ticket_ids=ticket_ids,
            details={
                "sources": chat_result.sources,
                "tool_calls": chat_result.tool_calls,
                "tickets": chat_result.tickets,
                "degraded": chat_result.degraded,
            },
        )
        self.memory.set_pending_action(session.id, user_id, new_pending)
        await self._maybe_summarize(session.id, user_id)
        return chat_result
