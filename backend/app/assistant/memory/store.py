"""Conversation memory persisted in its own SQLite database.

Memory is deliberately separate from both the knowledge base (vector store)
and live ticket records (application DB):

* It stores what was *said* (messages, summaries, referenced ticket ids),
  never authoritative ticket state. Live status is always re-fetched via MCP.
* Sessions are owned by a user; every read is filtered by ``user_id``.
"""

from __future__ import annotations

import json
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import (
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    create_engine,
    inspect,
    select,
    text,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

from app.db.session import ensure_sqlite_directory


def _now() -> datetime:
    return datetime.now(UTC)


class MemoryBase(DeclarativeBase):
    pass


class ConversationSession(MemoryBase):
    __tablename__ = "conversation_sessions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(120), default="New conversation")
    summary: Mapped[str] = mapped_column(Text, default="")
    # id of the last message folded into ``summary``
    summarized_until: Mapped[int] = mapped_column(Integer, default=0)
    pending_action: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class ConversationMessage(MemoryBase):
    __tablename__ = "conversation_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(
        ForeignKey("conversation_sessions.id", ondelete="CASCADE"), index=True
    )
    role: Mapped[str] = mapped_column(String(16))  # "user" | "assistant"
    content: Mapped[str] = mapped_column(Text)
    route: Mapped[str | None] = mapped_column(String(32), nullable=True)
    ticket_ids: Mapped[str] = mapped_column(Text, default="[]")
    # UI provenance for assistant messages: sources, tool calls, ticket cards
    details: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


@dataclass
class MessageView:
    id: int
    role: str
    content: str
    route: str | None
    ticket_ids: list[int]
    created_at: datetime
    details: dict[str, Any] | None = None


@dataclass
class SessionView:
    id: str
    user_id: int
    title: str
    summary: str
    summarized_until: int
    pending_action: dict[str, Any] | None
    created_at: datetime
    updated_at: datetime
    messages: list[MessageView] = field(default_factory=list)


class SessionNotFoundError(Exception):
    """Session does not exist or belongs to another user."""


def _as_utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=UTC)


class MemoryStore:
    """CRUD for conversation sessions/messages, always scoped by user id."""

    def __init__(self, database_url: str) -> None:
        ensure_sqlite_directory(database_url)
        self._engine = create_engine(
            database_url,
            connect_args=(
                {"check_same_thread": False}
                if database_url.startswith("sqlite")
                else {}
            ),
        )
        MemoryBase.metadata.create_all(self._engine)
        self._add_missing_columns()
        self._sessions = sessionmaker(bind=self._engine, expire_on_commit=False)

    def _add_missing_columns(self) -> None:
        """Tiny forward-only migration for memory DBs created by older versions."""
        columns = {
            c["name"]
            for c in inspect(self._engine).get_columns("conversation_messages")
        }
        if "details" not in columns:
            with self._engine.begin() as conn:
                conn.execute(
                    text("ALTER TABLE conversation_messages ADD COLUMN details TEXT")
                )

    # ----------------------------------------------------------------- helpers
    def _get_owned(
        self, db: Session, session_id: str, user_id: int
    ) -> ConversationSession:
        row = db.get(ConversationSession, session_id)
        if row is None or row.user_id != user_id:
            raise SessionNotFoundError(session_id)
        return row

    @staticmethod
    def _message_view(m: ConversationMessage) -> MessageView:
        return MessageView(
            id=m.id,
            role=m.role,
            content=m.content,
            route=m.route,
            ticket_ids=json.loads(m.ticket_ids or "[]"),
            created_at=_as_utc(m.created_at),
            details=json.loads(m.details) if m.details else None,
        )

    @staticmethod
    def _session_view(
        row: ConversationSession, messages: list[MessageView]
    ) -> SessionView:
        return SessionView(
            id=row.id,
            user_id=row.user_id,
            title=row.title,
            summary=row.summary or "",
            summarized_until=row.summarized_until or 0,
            pending_action=(
                json.loads(row.pending_action) if row.pending_action else None
            ),
            created_at=_as_utc(row.created_at),
            updated_at=_as_utc(row.updated_at),
            messages=messages,
        )

    # --------------------------------------------------------------- sessions
    def create_session(self, user_id: int) -> SessionView:
        with self._sessions() as db:
            row = ConversationSession(id=str(uuid.uuid4()), user_id=user_id)
            db.add(row)
            db.commit()
            return self._session_view(row, [])

    def get_session(self, session_id: str, user_id: int) -> SessionView:
        with self._sessions() as db:
            row = self._get_owned(db, session_id, user_id)
            messages = db.scalars(
                select(ConversationMessage)
                .where(ConversationMessage.session_id == session_id)
                .order_by(ConversationMessage.id)
            ).all()
            return self._session_view(row, [self._message_view(m) for m in messages])

    def list_sessions(self, user_id: int, limit: int = 20) -> list[SessionView]:
        with self._sessions() as db:
            rows = db.scalars(
                select(ConversationSession)
                .where(ConversationSession.user_id == user_id)
                .order_by(ConversationSession.updated_at.desc())
                .limit(limit)
            ).all()
            return [self._session_view(r, []) for r in rows]

    def prior_sessions(
        self, user_id: int, exclude_id: str, limit: int
    ) -> list[SessionView]:
        """Most recent other sessions of the same user, with their messages."""
        views = [
            s for s in self.list_sessions(user_id, limit + 1) if s.id != exclude_id
        ]
        return [self.get_session(s.id, user_id) for s in views[:limit]]

    # --------------------------------------------------------------- messages
    def add_message(
        self,
        session_id: str,
        user_id: int,
        role: str,
        content: str,
        *,
        route: str | None = None,
        ticket_ids: list[int] | None = None,
        details: dict[str, Any] | None = None,
    ) -> MessageView:
        with self._sessions() as db:
            row = self._get_owned(db, session_id, user_id)
            message = ConversationMessage(
                session_id=session_id,
                role=role,
                content=content,
                route=route,
                ticket_ids=json.dumps(sorted(set(ticket_ids or []))),
                details=json.dumps(details, default=str) if details else None,
            )
            db.add(message)
            row.updated_at = _now()
            if role == "user" and row.title == "New conversation":
                row.title = content.strip().replace("\n", " ")[:80] or row.title
            db.commit()
            return self._message_view(message)

    def set_pending_action(
        self, session_id: str, user_id: int, action: dict[str, Any] | None
    ) -> None:
        with self._sessions() as db:
            row = self._get_owned(db, session_id, user_id)
            row.pending_action = json.dumps(action) if action else None
            db.commit()

    def set_summary(
        self, session_id: str, user_id: int, summary: str, summarized_until: int
    ) -> None:
        with self._sessions() as db:
            row = self._get_owned(db, session_id, user_id)
            row.summary = summary
            row.summarized_until = summarized_until
            db.commit()
