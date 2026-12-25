"""Server-side authorization of ticket tools and identity tokens."""

from __future__ import annotations

from collections.abc import Callable

import pytest
from sqlalchemy.orm import Session

from app.assistant.auth_token import InvalidTokenError, create_token, verify_token
from app.mcp_server.ticket_tools import TicketToolService
from app.services.ticket_access_policy import TicketAccessPolicy

from .conftest import DemoData


@pytest.fixture
def tools(session_factory: Callable[[], Session]) -> TicketToolService:
    return TicketToolService(session_factory)


def test_requester_sees_only_own_tickets(
    tools: TicketToolService, demo: DemoData
) -> None:
    assert tools.get_ticket_details(demo.dave.id, demo.refund.id)["ok"] is True
    denied = tools.get_ticket_details(demo.dave.id, demo.upload.id)
    assert denied["ok"] is False
    assert denied["error"]["code"] == "TICKET_NOT_FOUND_OR_FORBIDDEN"


def test_missing_and_forbidden_tickets_are_indistinguishable(
    tools: TicketToolService, demo: DemoData
) -> None:
    forbidden = tools.get_ticket_details(demo.dave.id, demo.upload.id)
    missing = tools.get_ticket_details(demo.dave.id, 999_999)
    assert forbidden["error"]["code"] == missing["error"]["code"]


def test_search_is_scoped_to_visible_tickets(
    tools: TicketToolService, demo: DemoData
) -> None:
    dave_ids = {t["id"] for t in tools.search_tickets(demo.dave.id, "")["tickets"]}
    assert dave_ids == {demo.refund.id, demo.login.id, demo.invoice.id}
    # Erin's ticket text matches "upload" but must not leak into Dave's results
    assert tools.search_tickets(demo.dave.id, "upload attachment")["count"] == 0
    admin_ids = {
        t["id"] for t in tools.search_tickets(demo.admin.id, "", limit=10)["tickets"]
    }
    assert demo.upload.id in admin_ids


def test_agent_sees_created_or_assigned(
    tools: TicketToolService, demo: DemoData
) -> None:
    assert (
        tools.get_ticket_details(demo.agent.id, demo.refund.id)["ok"] is True
    )  # assigned
    assert (
        tools.get_ticket_details(demo.agent.id, demo.upload.id)["ok"] is False
    )  # unrelated


def test_search_ranks_by_keyword_matches(
    tools: TicketToolService, demo: DemoData
) -> None:
    result = tools.search_tickets(demo.dave.id, "login session expired")
    assert result["tickets"][0]["id"] == demo.login.id


def test_requester_transitions_limited(
    tools: TicketToolService, demo: DemoData
) -> None:
    details = tools.get_ticket_details(demo.dave.id, demo.login.id)["ticket"]
    assert details["allowed_status_transitions"] == ["Cancelled"]
    blocked = tools.update_ticket_status(demo.dave.id, demo.refund.id, "Resolved")
    assert blocked["error"]["code"] == "TRANSITION_NOT_ALLOWED"
    ok = tools.update_ticket_status(demo.dave.id, demo.invoice.id, "Closed")
    assert ok["ok"] is True and ok["ticket"]["status"] == "Closed"


def test_agent_can_progress_assigned_ticket(
    tools: TicketToolService, demo: DemoData
) -> None:
    ok = tools.update_ticket_status(demo.agent.id, demo.refund.id, "Resolved")
    assert ok["ok"] is True and ok["previous_status"] == "In Progress"


def test_state_machine_still_enforced_for_admin(
    tools: TicketToolService, demo: DemoData
) -> None:
    result = tools.update_ticket_status(demo.admin.id, demo.login.id, "Closed")
    assert result["error"]["code"] == "TRANSITION_NOT_ALLOWED"


def test_comment_on_foreign_ticket_rejected(
    tools: TicketToolService, demo: DemoData
) -> None:
    result = tools.add_ticket_comment(demo.dave.id, demo.upload.id, "hi")
    assert result["error"]["code"] == "TICKET_NOT_FOUND_OR_FORBIDDEN"


def test_create_ticket_validation_errors_are_reported(
    tools: TicketToolService, demo: DemoData
) -> None:
    bad = tools.create_ticket(demo.dave.id, "  ", "desc that is long enough", "high")
    assert bad["ok"] is False and bad["error"]["code"] == "VALIDATION_ERROR"
    bad_priority = tools.create_ticket(
        demo.dave.id, "Title", "desc that is long enough", "urgent"
    )
    assert bad_priority["ok"] is False


def test_unknown_user_is_unauthenticated(tools: TicketToolService) -> None:
    assert tools.whoami(424242)["error"]["code"] == "UNAUTHENTICATED"


def test_policy_is_pure(demo: DemoData) -> None:
    policy = TicketAccessPolicy()
    assert policy.can_view(demo.admin, demo.upload)
    assert not policy.can_view(demo.dave, demo.upload)
    assert policy.allowed_transitions(demo.dave, demo.upload) == []


def test_token_roundtrip_and_tampering() -> None:
    token = create_token(7, "secret", ttl_seconds=60)
    assert verify_token(token, "secret") == 7
    with pytest.raises(InvalidTokenError):
        verify_token(token, "other-secret")
    user, expiry, sig = token.split(".")
    with pytest.raises(InvalidTokenError):
        verify_token(f"8.{expiry}.{sig}", "secret")  # cannot swap the user id
    with pytest.raises(InvalidTokenError):
        verify_token(token, "secret", now=int(expiry) + 1)  # expired
    with pytest.raises(InvalidTokenError):
        verify_token("garbage", "secret")


def test_duplicate_search_needs_two_shared_keywords(
    tools: TicketToolService, demo: DemoData
) -> None:
    # "login" alone matches Dave's login ticket; "error" alone matches nothing
    # relevant. With min_matches=2 only tickets sharing both words qualify.
    loose = tools.search_tickets(demo.dave.id, "login error banner", min_matches=1)
    strict = tools.search_tickets(demo.dave.id, "invoice error banner", min_matches=2)
    assert demo.login.id in {t["id"] for t in loose["tickets"]}
    assert strict["count"] == 0
    same = tools.search_tickets(demo.dave.id, "login session expired", min_matches=2)
    assert [t["id"] for t in same["tickets"]] == [demo.login.id]
