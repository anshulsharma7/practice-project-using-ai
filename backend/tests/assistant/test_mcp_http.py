"""End-to-end MCP over Streamable HTTP: real server, real client, real auth."""

from __future__ import annotations

import socket
import threading
import time
from collections.abc import Callable, Generator

import httpx
import pytest
import uvicorn
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client
from sqlalchemy.orm import Session

from app.assistant.config import AssistantSettings, get_assistant_settings
from app.assistant.mcp_client import McpTicketToolClient, ToolServiceUnavailableError
from app.mcp_server.server import create_mcp_server

from .conftest import DemoData


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


@pytest.fixture
def mcp_url(
    session_factory: Callable[[], Session], monkeypatch: pytest.MonkeyPatch
) -> Generator[str]:
    monkeypatch.setenv("MCP_AUTH_SECRET", "http-test-secret")
    get_assistant_settings.cache_clear()
    port = _free_port()
    app = create_mcp_server(session_factory, port=port).streamable_http_app()
    server = uvicorn.Server(
        uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning")
    )
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    deadline = time.time() + 10
    while not server.started and time.time() < deadline:
        time.sleep(0.05)
    yield f"http://127.0.0.1:{port}/mcp"
    server.should_exit = True
    thread.join(timeout=5)
    get_assistant_settings.cache_clear()


def _client(url: str, secret: str = "http-test-secret") -> McpTicketToolClient:
    return McpTicketToolClient(
        AssistantSettings(MCP_SERVER_URL=url, MCP_AUTH_SECRET=secret)  # type: ignore[call-arg]
    )


async def test_lists_tools_with_read_only_annotations(
    mcp_url: str, demo: DemoData
) -> None:
    specs = {s.name: s for s in await _client(mcp_url).list_tools(demo.dave.id)}
    assert {
        "get_ticket_details",
        "search_tickets",
        "create_ticket",
        "add_ticket_comment",
        "update_ticket_status",
    } <= specs.keys()
    assert specs["get_ticket_details"].read_only and specs["search_tickets"].read_only
    assert (
        not specs["create_ticket"].read_only
        and not specs["update_ticket_status"].read_only
    )


async def test_identity_comes_from_token(mcp_url: str, demo: DemoData) -> None:
    client = _client(mcp_url)
    me = await client.call_tool(demo.dave.id, "whoami", {})
    assert me.ok and me.data["user"]["name"] == "Dave Customer"
    own = await client.call_tool(
        demo.dave.id, "get_ticket_details", {"ticket_id": demo.refund.id}
    )
    assert own.ok and own.data["ticket"]["status"] == "In Progress"
    other = await client.call_tool(
        demo.dave.id, "get_ticket_details", {"ticket_id": demo.upload.id}
    )
    assert not other.ok and other.error_code == "TICKET_NOT_FOUND_OR_FORBIDDEN"


async def test_forged_token_is_rejected(mcp_url: str, demo: DemoData) -> None:
    forged = _client(mcp_url, secret="attacker-guess")
    result = await forged.call_tool(
        demo.admin.id, "get_ticket_details", {"ticket_id": demo.upload.id}
    )
    assert not result.ok and result.error_code == "UNAUTHENTICATED"


async def test_missing_token_is_rejected(mcp_url: str, demo: DemoData) -> None:
    async with (
        httpx.AsyncClient() as http,
        streamable_http_client(mcp_url, http_client=http) as (read, write, _),
        ClientSession(read, write) as session,
    ):
        await session.initialize()
        result = await session.call_tool(
            "get_ticket_details", {"ticket_id": demo.refund.id}
        )
    assert result.isError
    assert "UNAUTHENTICATED" in result.content[0].text  # type: ignore[union-attr]


async def test_invalid_arguments_rejected_by_schema(
    mcp_url: str, demo: DemoData
) -> None:
    result = await _client(mcp_url).call_tool(
        demo.dave.id,
        "update_ticket_status",
        {"ticket_id": demo.login.id, "status": "Deleted"},
    )
    assert not result.ok


async def test_unreachable_server_raises_unavailable(demo: DemoData) -> None:
    client = _client(f"http://127.0.0.1:{_free_port()}/mcp")
    with pytest.raises(ToolServiceUnavailableError):
        await client.call_tool(demo.dave.id, "whoami", {})
    assert await client.ping() is False
