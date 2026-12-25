"""MCP client used by the assistant to discover and call ticket tools."""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass, field
from typing import Any, Protocol

import httpx
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

from app.assistant.auth_token import create_token
from app.assistant.config import AssistantSettings

logger = logging.getLogger(__name__)


class ToolServiceUnavailableError(Exception):
    """The MCP server could not be reached or did not answer in time."""


@dataclass(frozen=True)
class ToolSpec:
    """A tool advertised by the MCP server."""

    name: str
    description: str
    input_schema: dict[str, Any]
    read_only: bool

    def as_llm_tool(self) -> dict[str, Any]:
        """OpenAI-style function declaration accepted by LangChain bind_tools."""
        return {
            "type": "function",
            "function": {
                "name": self.name,
                "description": self.description,
                "parameters": self.input_schema,
            },
        }


@dataclass
class ToolResult:
    """Normalised outcome of a tool call."""

    ok: bool
    data: dict[str, Any] = field(default_factory=dict)
    error_code: str | None = None
    error_message: str | None = None

    def for_llm(self) -> str:
        if self.ok:
            return json.dumps(self.data, default=str)
        return json.dumps(
            {
                "ok": False,
                "error": {"code": self.error_code, "message": self.error_message},
            }
        )


class TicketToolClient(Protocol):
    """Interface the agent depends on (real MCP client or a test fake)."""

    async def list_tools(self, user_id: int) -> list[ToolSpec]: ...

    async def call_tool(
        self, user_id: int, name: str, arguments: dict[str, Any]
    ) -> ToolResult: ...


def _parse_result(result: Any) -> ToolResult:
    payload: dict[str, Any] | None = None
    if result.structuredContent:
        payload = result.structuredContent
        # FastMCP wraps non-object returns as {"result": ...}
        if set(payload) == {"result"} and isinstance(payload["result"], dict):
            payload = payload["result"]
    else:
        for block in result.content:
            text = getattr(block, "text", None)
            if text:
                try:
                    payload = json.loads(text)
                except json.JSONDecodeError:
                    payload = {"ok": not result.isError, "message": text}
                break
    if result.isError:
        message = (payload or {}).get("message") if payload else None
        if message is None and result.content:
            message = getattr(result.content[0], "text", "tool error")
        code = (
            "UNAUTHENTICATED"
            if message and "UNAUTHENTICATED" in message
            else "TOOL_ERROR"
        )
        return ToolResult(ok=False, error_code=code, error_message=message)
    payload = payload or {}
    if payload.get("ok") is False:
        err = payload.get("error", {})
        return ToolResult(
            ok=False,
            data=payload,
            error_code=err.get("code", "TOOL_ERROR"),
            error_message=err.get("message"),
        )
    return ToolResult(ok=True, data=payload)


class McpTicketToolClient:
    """Streamable-HTTP MCP client that injects a signed identity per call."""

    def __init__(self, settings: AssistantSettings) -> None:
        self._url = settings.mcp_server_url
        self._secret = settings.mcp_auth_secret.get_secret_value()
        self._ttl = settings.mcp_token_ttl_seconds
        self._timeout = settings.mcp_timeout_seconds
        self._tools_cache: list[ToolSpec] | None = None

    def _http_client(self, user_id: int) -> httpx.AsyncClient:
        token = create_token(user_id, self._secret, self._ttl)
        return httpx.AsyncClient(
            headers={"Authorization": f"Bearer {token}"},
            timeout=httpx.Timeout(self._timeout),
        )

    async def _with_session(self, user_id: int, fn: Any) -> Any:
        try:
            async with (
                self._http_client(user_id) as http,
                streamable_http_client(self._url, http_client=http) as (read, write, _),
                ClientSession(read, write) as session,
            ):
                await session.initialize()
                return await fn(session)
        except ToolServiceUnavailableError:
            raise
        except Exception as exc:  # connection refused, timeout, protocol error
            logger.warning("mcp_unavailable url=%s error=%r", self._url, exc)
            raise ToolServiceUnavailableError(str(exc) or type(exc).__name__) from exc

    async def list_tools(self, user_id: int) -> list[ToolSpec]:
        if self._tools_cache is not None:
            return self._tools_cache

        async def fn(session: ClientSession) -> list[ToolSpec]:
            listed = await session.list_tools()
            return [
                ToolSpec(
                    name=t.name,
                    description=t.description or "",
                    input_schema=t.inputSchema,
                    read_only=bool(t.annotations and t.annotations.readOnlyHint),
                )
                for t in listed.tools
            ]

        self._tools_cache = await self._with_session(user_id, fn)
        return self._tools_cache

    async def call_tool(
        self, user_id: int, name: str, arguments: dict[str, Any]
    ) -> ToolResult:
        async def fn(session: ClientSession) -> ToolResult:
            result = await session.call_tool(name, arguments)
            return _parse_result(result)

        result: ToolResult = await self._with_session(user_id, fn)
        logger.info("mcp_tool_call tool=%s user=%s ok=%s", name, user_id, result.ok)
        return result

    async def ping(self) -> bool:
        try:
            await self.list_tools(user_id=0)
            return True
        except ToolServiceUnavailableError:
            return False
