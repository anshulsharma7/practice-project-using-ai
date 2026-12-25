"""Authorized support-ticket operations exposed through MCP.

Every function takes the *authenticated* acting user id (resolved by the MCP
server from a signed token, never from tool arguments) and enforces
``TicketAccessPolicy`` before reading or mutating data. Domain logic (state
machine, validation) is delegated to the existing application services so the
assistant cannot bypass rules the REST API already enforces.

Results are plain dicts: ``{"ok": True, ...}`` or
``{"ok": False, "error": {"code": ..., "message": ...}}``.
"""

from __future__ import annotations

import logging
import re
from collections.abc import Callable
from typing import Any

from pydantic import ValidationError
from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.models.ticket import Ticket
from app.models.user import User
from app.repositories.comment_repository import CommentRepository
from app.repositories.ticket_repository import TicketRepository
from app.repositories.user_repository import UserRepository
from app.schemas.comment import CommentCreate
from app.schemas.ticket import TicketCreate, TicketStatus
from app.services.comment_service import CommentService
from app.services.ticket_access_policy import TicketAccessPolicy
from app.services.ticket_service import TicketService

logger = logging.getLogger(__name__)

SessionFactory = Callable[[], Session]

MAX_SEARCH_RESULTS = 10
MAX_COMMENTS_RETURNED = 10
ACTIVE_STATUSES = [
    TicketStatus.OPEN.value,
    TicketStatus.IN_PROGRESS.value,
    TicketStatus.RESOLVED.value,
]
_STOPWORDS = {
    "the", "and", "for", "with", "issue", "problem", "ticket", "tickets", "my",
    "not", "can", "cannot", "about", "from", "this", "that", "have", "has",
    "when", "on", "of", "to", "in", "is", "a", "an", "it", "i",
}  # fmt: skip


def _error(code: str, message: str) -> dict[str, Any]:
    return {"ok": False, "error": {"code": code, "message": message}}


def _not_accessible(ticket_id: int) -> dict[str, Any]:
    # Same answer for "missing" and "forbidden" so IDs cannot be enumerated.
    return _error(
        "TICKET_NOT_FOUND_OR_FORBIDDEN",
        f"Ticket #{ticket_id} was not found or you do not have access to it.",
    )


def _ticket_summary(ticket: Ticket) -> dict[str, Any]:
    return {
        "id": ticket.id,
        "title": ticket.title,
        "status": ticket.status,
        "priority": ticket.priority,
        "created_at": ticket.created_at.isoformat(),
        "updated_at": ticket.updated_at.isoformat(),
    }


def search_terms(query: str) -> list[str]:
    """Normalise a free-text query into distinct keyword terms."""
    words = re.findall(r"[a-z0-9]+", query.lower())
    terms = [w for w in words if len(w) >= 3 and w not in _STOPWORDS]
    return list(dict.fromkeys(terms))[:8]


class TicketToolService:
    """Implements the MCP tools on top of the existing service layer."""

    def __init__(
        self,
        session_factory: SessionFactory,
        policy: TicketAccessPolicy | None = None,
    ) -> None:
        self._session_factory = session_factory
        self._policy = policy or TicketAccessPolicy()

    # ------------------------------------------------------------------ helpers
    def _actor(self, session: Session, user_id: int) -> User | None:
        return UserRepository(session).get_by_id(user_id)

    def _ticket_service(self, session: Session) -> TicketService:
        return TicketService(
            TicketRepository(session), UserRepository(session), session
        )

    def _run(
        self, user_id: int, op: Callable[[Session, User], dict[str, Any]]
    ) -> dict[str, Any]:
        session = self._session_factory()
        try:
            actor = self._actor(session, user_id)
            if actor is None:
                return _error("UNAUTHENTICATED", "Unknown user.")
            return op(session, actor)
        except AppError as exc:
            session.rollback()
            return _error(exc.code, exc.detail)
        except ValidationError as exc:
            session.rollback()
            first = exc.errors()[0]
            field = ".".join(str(p) for p in first.get("loc", ()))
            return _error("VALIDATION_ERROR", f"{field}: {first.get('msg')}")
        finally:
            session.close()

    # -------------------------------------------------------------------- reads
    def whoami(self, user_id: int) -> dict[str, Any]:
        def op(_session: Session, actor: User) -> dict[str, Any]:
            return {
                "ok": True,
                "user": {"id": actor.id, "name": actor.name, "role": actor.role},
            }

        return self._run(user_id, op)

    def get_ticket_details(self, user_id: int, ticket_id: int) -> dict[str, Any]:
        def op(session: Session, actor: User) -> dict[str, Any]:
            ticket = TicketRepository(session).get_by_id(ticket_id)
            if ticket is None or not self._policy.can_view(actor, ticket):
                logger.info(
                    "mcp_access_denied tool=get_ticket_details user=%s ticket=%s",
                    actor.id,
                    ticket_id,
                )
                return _not_accessible(ticket_id)
            comments = ticket.comments[-MAX_COMMENTS_RETURNED:]
            return {
                "ok": True,
                "ticket": {
                    **_ticket_summary(ticket),
                    "description": ticket.description,
                    "created_by": ticket.creator.name if ticket.creator else None,
                    "assigned_to": ticket.assignee.name if ticket.assignee else None,
                    "allowed_status_transitions": self._policy.allowed_transitions(
                        actor, ticket
                    ),
                    "comments": [
                        {
                            "id": c.id,
                            "author": c.author.name if c.author else None,
                            "message": c.message,
                            "created_at": c.created_at.isoformat(),
                        }
                        for c in comments
                    ],
                    "comment_count": len(ticket.comments),
                },
            }

        return self._run(user_id, op)

    def search_tickets(
        self,
        user_id: int,
        query: str = "",
        status: str | None = None,
        only_active: bool = False,
        limit: int = MAX_SEARCH_RESULTS,
        min_matches: int = 1,
    ) -> dict[str, Any]:
        """Keyword search restricted to tickets the user may see.

        ``min_matches`` is how many distinct query keywords a ticket must
        contain (an explicit id match always counts); duplicate detection uses
        2 so a single shared word such as "error" is not enough.
        """

        def op(session: Session, actor: User) -> dict[str, Any]:
            limit_ = max(1, min(limit, MAX_SEARCH_RESULTS))
            statement = select(Ticket).where(self._policy.visibility_clause(actor))
            if status:
                if status not in {s.value for s in TicketStatus}:
                    return _error("VALIDATION_ERROR", f"Unknown status '{status}'.")
                statement = statement.where(Ticket.status == status)
            elif only_active:
                statement = statement.where(Ticket.status.in_(ACTIVE_STATUSES))

            terms = search_terms(query)
            id_match = re.search(r"\b(\d+)\b", query)
            if terms:
                text = func.lower(Ticket.title + " " + Ticket.description)
                hits = [case((text.contains(t), 1), else_=0) for t in terms]
                score = sum(hits[1:], hits[0])
                conditions = [text.contains(t) for t in terms]
                if id_match:
                    conditions.append(Ticket.id == int(id_match.group(1)))
                needed = max(1, min(min_matches, len(terms)))
                matched = score >= needed
                if id_match:
                    matched = or_(matched, Ticket.id == int(id_match.group(1)))
                statement = statement.where(or_(*conditions), matched).order_by(
                    score.desc(), Ticket.updated_at.desc()
                )
            else:
                statement = statement.order_by(Ticket.updated_at.desc())

            tickets = list(session.scalars(statement.limit(limit_)).all())
            return {
                "ok": True,
                "count": len(tickets),
                "tickets": [_ticket_summary(t) for t in tickets],
            }

        return self._run(user_id, op)

    # ---------------------------------------------------------------- mutations
    def create_ticket(
        self,
        user_id: int,
        title: str,
        description: str,
        priority: str,
    ) -> dict[str, Any]:
        def op(session: Session, actor: User) -> dict[str, Any]:
            if not self._policy.can_create(actor):
                return _error("FORBIDDEN", "You are not allowed to create tickets.")
            data = TicketCreate(
                title=title,
                description=description,
                priority=priority.lower(),  # type: ignore[arg-type]
            )
            ticket = self._ticket_service(session).create(data, created_by=actor.id)
            logger.info("mcp_ticket_created user=%s ticket=%s", actor.id, ticket.id)
            return {"ok": True, "ticket": _ticket_summary(ticket)}

        return self._run(user_id, op)

    def add_ticket_comment(
        self, user_id: int, ticket_id: int, comment: str
    ) -> dict[str, Any]:
        def op(session: Session, actor: User) -> dict[str, Any]:
            tickets = TicketRepository(session)
            ticket = tickets.get_by_id(ticket_id)
            if ticket is None or not self._policy.can_comment(actor, ticket):
                return _not_accessible(ticket_id)
            service = CommentService(
                CommentRepository(session), tickets, UserRepository(session), session
            )
            created = service.add_comment(
                ticket_id, CommentCreate(message=comment), actor.id
            )
            logger.info("mcp_comment_added user=%s ticket=%s", actor.id, ticket_id)
            return {
                "ok": True,
                "comment": {
                    "id": created.id,
                    "ticket_id": ticket_id,
                    "message": created.message,
                    "created_at": created.created_at.isoformat(),
                },
            }

        return self._run(user_id, op)

    def update_ticket_status(
        self, user_id: int, ticket_id: int, status: str
    ) -> dict[str, Any]:
        def op(session: Session, actor: User) -> dict[str, Any]:
            ticket = TicketRepository(session).get_by_id(ticket_id)
            if ticket is None or not self._policy.can_view(actor, ticket):
                return _not_accessible(ticket_id)
            allowed = self._policy.allowed_transitions(actor, ticket)
            if status not in allowed:
                return _error(
                    "TRANSITION_NOT_ALLOWED",
                    f"You cannot change ticket #{ticket_id} from '{ticket.status}' to "
                    f"'{status}'. Allowed for you: {', '.join(allowed) or 'none'}.",
                )
            previous = ticket.status
            updated = self._ticket_service(session).transition_status(ticket_id, status)
            logger.info(
                "mcp_status_changed user=%s ticket=%s from=%s to=%s",
                actor.id,
                ticket_id,
                previous,
                status,
            )
            return {
                "ok": True,
                "ticket": _ticket_summary(updated),
                "previous_status": previous,
            }

        return self._run(user_id, op)
