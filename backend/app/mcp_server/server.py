"""MCP server exposing authorized support-ticket operations.

Transport: Streamable HTTP (``/mcp``). The acting user is resolved from a
signed bearer token in the ``Authorization`` header (see
``app.assistant.auth_token``). Tool arguments never carry identity, so a
prompt-injected LLM cannot act as a different user.

Tool annotations mark read-only vs. mutating tools; the assistant uses
``readOnlyHint`` to decide which calls need explicit user confirmation.
"""

from __future__ import annotations

import logging
from typing import Annotated, Any, Literal

from mcp.server.fastmcp import Context, FastMCP
from mcp.server.fastmcp.exceptions import ToolError
from mcp.types import ToolAnnotations
from pydantic import Field

from app.assistant.auth_token import InvalidTokenError, verify_token
from app.assistant.config import get_assistant_settings
from app.mcp_server.ticket_tools import SessionFactory, TicketToolService

logger = logging.getLogger(__name__)

READ_ONLY = ToolAnnotations(
    readOnlyHint=True, destructiveHint=False, openWorldHint=False
)
MUTATING = ToolAnnotations(
    readOnlyHint=False, destructiveHint=False, openWorldHint=False
)
CONSEQUENTIAL = ToolAnnotations(
    readOnlyHint=False, destructiveHint=True, openWorldHint=False
)

StatusValue = Literal["Open", "In Progress", "Resolved", "Closed", "Cancelled"]
PriorityValue = Literal["low", "medium", "high"]


def _acting_user_id(ctx: Context[Any, Any, Any], secret: str) -> int:
    """Resolve and verify the caller identity from the HTTP Authorization header."""
    request = ctx.request_context.request
    header = request.headers.get("authorization", "") if request is not None else ""
    if not header.lower().startswith("bearer "):
        raise ToolError("UNAUTHENTICATED: missing bearer token")
    try:
        return verify_token(header[7:].strip(), secret)
    except InvalidTokenError as exc:
        logger.warning("mcp_auth_failed reason=%s", exc)
        raise ToolError(f"UNAUTHENTICATED: {exc}") from exc


def create_mcp_server(
    session_factory: SessionFactory,
    *,
    host: str | None = None,
    port: int | None = None,
) -> FastMCP:
    """Build the FastMCP server bound to a SQLAlchemy session factory."""
    settings = get_assistant_settings()
    secret = settings.mcp_auth_secret.get_secret_value()
    tools = TicketToolService(session_factory)

    mcp = FastMCP(
        "support-ticket-tools",
        instructions=(
            "Authorized operations on the Support Ticket Management System. "
            "All data is scoped to the authenticated user's permissions."
        ),
        host=host or settings.mcp_host,
        port=port or settings.mcp_port,
        stateless_http=True,
        json_response=True,
    )

    @mcp.tool(annotations=READ_ONLY)
    def whoami(ctx: Context[Any, Any, Any]) -> dict[str, Any]:
        """Return the authenticated user's id, name and role."""
        return tools.whoami(_acting_user_id(ctx, secret))

    @mcp.tool(annotations=READ_ONLY)
    def get_ticket_details(
        ticket_id: Annotated[int, Field(description="Numeric ticket id, e.g. 123")],
        ctx: Context[Any, Any, Any],
    ) -> dict[str, Any]:
        """Get LIVE details of one ticket: status, priority, assignee, recent
        comments and the status transitions the current user may apply."""
        return tools.get_ticket_details(_acting_user_id(ctx, secret), ticket_id)

    @mcp.tool(annotations=READ_ONLY)
    def search_tickets(
        ctx: Context[Any, Any, Any],
        query: Annotated[
            str, Field(description="Keywords, e.g. 'refund' or 'login error'")
        ] = "",
        status: Annotated[
            StatusValue | None, Field(description="Optional exact status filter")
        ] = None,
        only_active: Annotated[
            bool, Field(description="Only Open / In Progress / Resolved tickets")
        ] = False,
        limit: Annotated[int, Field(ge=1, le=10)] = 5,
        min_matches: Annotated[
            int,
            Field(
                ge=1, le=5, description="Keywords a ticket must share (2 = stricter)"
            ),
        ] = 1,
    ) -> dict[str, Any]:
        """Search tickets visible to the current user by keyword (title and
        description), newest/best match first. Use an empty query to list the
        user's most recently updated tickets."""
        return tools.search_tickets(
            _acting_user_id(ctx, secret),
            query=query,
            status=status,
            only_active=only_active,
            limit=limit,
            min_matches=min_matches,
        )

    @mcp.tool(annotations=MUTATING)
    def create_ticket(
        title: Annotated[
            str, Field(min_length=3, max_length=255, description="Concise summary")
        ],
        description: Annotated[
            str,
            Field(
                min_length=10,
                description="What happened, expected vs actual, error, impact",
            ),
        ],
        priority: Annotated[
            PriorityValue, Field(description="high = outage/widespread impact")
        ],
        ctx: Context[Any, Any, Any],
    ) -> dict[str, Any]:
        """Create a new ticket owned by the current user (status Open).
        Requires prior user confirmation."""
        return tools.create_ticket(
            _acting_user_id(ctx, secret), title, description, priority
        )

    @mcp.tool(annotations=MUTATING)
    def add_ticket_comment(
        ticket_id: Annotated[int, Field(description="Numeric ticket id")],
        comment: Annotated[
            str, Field(min_length=1, max_length=5000, description="Comment text")
        ],
        ctx: Context[Any, Any, Any],
    ) -> dict[str, Any]:
        """Add a comment to a ticket the current user can access.
        Requires prior user confirmation."""
        return tools.add_ticket_comment(
            _acting_user_id(ctx, secret), ticket_id, comment
        )

    @mcp.tool(annotations=CONSEQUENTIAL)
    def update_ticket_status(
        ticket_id: Annotated[int, Field(description="Numeric ticket id")],
        status: Annotated[StatusValue, Field(description="Target status")],
        ctx: Context[Any, Any, Any],
    ) -> dict[str, Any]:
        """Change a ticket's status, subject to the workflow state machine and
        the user's role. Requires prior user confirmation."""
        return tools.update_ticket_status(
            _acting_user_id(ctx, secret), ticket_id, status
        )

    return mcp
