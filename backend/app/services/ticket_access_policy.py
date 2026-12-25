"""Server-side ticket authorization policy.

Used by the MCP ticket tools so that every AI-driven operation is checked by
the application, never by the LLM prompt alone.

Roles (see data/support_assistant_rag_knowledge_base/03_roles_and_access.md):

* ``requester`` - sees only tickets they created; may cancel their own open
  work or close a resolved ticket; cannot move tickets through the agent
  workflow (In Progress / Resolved).
* ``agent`` - sees tickets they created or are assigned to; may apply any
  transition allowed by the ticket state machine on those tickets.
* ``admin`` - sees all tickets and may apply any allowed transition.
"""

from __future__ import annotations

from sqlalchemy import ColumnElement, or_, true

from app.models.ticket import Ticket
from app.models.user import User
from app.schemas.ticket import TicketStatus
from app.services.ticket_service import ALLOWED_TRANSITIONS

ROLE_ADMIN = "admin"
ROLE_AGENT = "agent"
ROLE_REQUESTER = "requester"

REQUESTER_ALLOWED_TARGETS = {
    TicketStatus.CANCELLED.value,
    TicketStatus.CLOSED.value,
}


class TicketAccessPolicy:
    """Pure authorization rules; no I/O so it is trivially unit-testable."""

    def can_view(self, user: User, ticket: Ticket) -> bool:
        if user.role == ROLE_ADMIN:
            return True
        if user.role == ROLE_AGENT:
            return user.id in (ticket.created_by, ticket.assigned_to)
        return ticket.created_by == user.id

    def can_comment(self, user: User, ticket: Ticket) -> bool:
        return self.can_view(user, ticket)

    def can_create(self, user: User) -> bool:
        return user.role in {ROLE_ADMIN, ROLE_AGENT, ROLE_REQUESTER}

    def allowed_transitions(self, user: User, ticket: Ticket) -> list[str]:
        """Status targets this user may apply to this ticket right now."""
        if not self.can_view(user, ticket):
            return []
        workflow = ALLOWED_TRANSITIONS.get(ticket.status, set())
        if user.role in {ROLE_ADMIN, ROLE_AGENT}:
            permitted = workflow
        else:
            permitted = workflow & REQUESTER_ALLOWED_TARGETS
        return sorted(permitted)

    def visibility_clause(self, user: User) -> ColumnElement[bool]:
        """SQL filter restricting a ticket query to what the user may see."""
        if user.role == ROLE_ADMIN:
            return true()
        if user.role == ROLE_AGENT:
            return or_(Ticket.created_by == user.id, Ticket.assigned_to == user.id)
        return Ticket.created_by == user.id
