"""HTTP API for the assistant (service dependency overridden with fakes)."""

from __future__ import annotations

from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.engine import Engine
from sqlalchemy.orm import sessionmaker

from app.api.deps import get_db
from app.assistant.factory import get_assistant_service
from app.assistant.service import AssistantService
from app.main import create_app

from .conftest import DemoData, FakeLLM, tool_call


@pytest.fixture
def api(migrated_engine: Engine, assistant: AssistantService) -> Generator[TestClient]:
    factory = sessionmaker(bind=migrated_engine, autoflush=False, autocommit=False)

    def override_db():  # type: ignore[no-untyped-def]
        session = factory()
        try:
            yield session
        finally:
            session.close()

    app = create_app()
    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_assistant_service] = lambda: assistant
    with TestClient(app) as client:
        yield client


def headers(user_id: int) -> dict[str, str]:
    return {"X-User-Id": str(user_id)}


def test_chat_requires_user_header(api: TestClient, demo: DemoData) -> None:
    response = api.post("/api/v1/assistant/chat", json={"message": "hi"})
    assert response.status_code == 400
    assert response.json()["code"] == "INVALID_USER_HEADER"


def test_chat_validates_message(api: TestClient, demo: DemoData) -> None:
    response = api.post(
        "/api/v1/assistant/chat", json={"message": "   "}, headers=headers(demo.dave.id)
    )
    assert response.status_code == 422


def test_chat_roundtrip_with_confirmation(
    api: TestClient, demo: DemoData, fake_llm: FakeLLM
) -> None:
    fake_llm.route_for = lambda _m: "tickets"
    fake_llm.agent_script = [
        tool_call("update_ticket_status", ticket_id=demo.invoice.id, status="Closed")
    ]
    first = api.post(
        "/api/v1/assistant/chat",
        json={"message": f"close ticket #{demo.invoice.id}"},
        headers=headers(demo.dave.id),
    ).json()
    assert first["pending_action"]["tool"] == "update_ticket_status"
    assert first["route"] == "tickets"

    second = api.post(
        "/api/v1/assistant/chat",
        json={"message": "yes", "session_id": first["session_id"]},
        headers=headers(demo.dave.id),
    ).json()
    assert second["pending_action"] is None
    assert second["tool_calls"][0]["name"] == "update_ticket_status"
    assert second["tool_calls"][0]["ok"] is True

    ticket = api.get(f"/api/v1/tickets/{demo.invoice.id}").json()
    assert ticket["status"] == "Closed"


def test_sessions_are_listed_per_user(
    api: TestClient, demo: DemoData, fake_llm: FakeLLM
) -> None:
    fake_llm.route_for = lambda _m: "greeting"
    sid = api.post(
        "/api/v1/assistant/chat",
        json={"message": "hello"},
        headers=headers(demo.dave.id),
    ).json()["session_id"]
    mine = api.get("/api/v1/assistant/sessions", headers=headers(demo.dave.id)).json()
    assert [s["id"] for s in mine] == [sid]
    assert (
        api.get("/api/v1/assistant/sessions", headers=headers(demo.erin.id)).json()
        == []
    )

    detail = api.get(
        f"/api/v1/assistant/sessions/{sid}", headers=headers(demo.dave.id)
    ).json()
    assert [m["role"] for m in detail["messages"]] == ["user", "assistant"]
    other = api.get(f"/api/v1/assistant/sessions/{sid}", headers=headers(demo.erin.id))
    assert other.status_code == 404


def test_chat_into_foreign_session_is_404(
    api: TestClient, demo: DemoData, fake_llm: FakeLLM
) -> None:
    fake_llm.route_for = lambda _m: "greeting"
    sid = api.post(
        "/api/v1/assistant/chat",
        json={"message": "hello"},
        headers=headers(demo.dave.id),
    ).json()["session_id"]
    response = api.post(
        "/api/v1/assistant/chat",
        json={"message": "hello", "session_id": sid},
        headers=headers(demo.erin.id),
    )
    assert response.status_code == 404


def test_health_reports_components(api: TestClient, demo: DemoData) -> None:
    body = api.get("/api/v1/assistant/health").json()
    assert body["llm_configured"] is False
    assert body["knowledge_base_chunks"] > 0
    assert body["mcp_reachable"] is True


def test_ingest_is_admin_only(api: TestClient, demo: DemoData) -> None:
    assert (
        api.post("/api/v1/assistant/ingest", headers=headers(demo.dave.id)).status_code
        == 403
    )
    ok = api.post("/api/v1/assistant/ingest", headers=headers(demo.admin.id))
    assert ok.status_code == 200 and ok.json()["added"] == 0


def test_my_tickets_is_scoped_by_policy(api: TestClient, demo: DemoData) -> None:
    dave = api.get("/api/v1/assistant/my-tickets", headers=headers(demo.dave.id)).json()
    assert {t["id"] for t in dave} == {demo.refund.id, demo.login.id, demo.invoice.id}
    erin = api.get("/api/v1/assistant/my-tickets", headers=headers(demo.erin.id)).json()
    assert [t["id"] for t in erin] == [demo.upload.id]
    assert api.get("/api/v1/assistant/my-tickets").status_code == 400
