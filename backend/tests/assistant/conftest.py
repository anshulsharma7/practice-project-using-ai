"""Fixtures for assistant tests: fake LLM, in-process tools, seeded tickets."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pytest
from langchain_core.messages import AIMessage, BaseMessage
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.assistant.config import AssistantSettings
from app.assistant.llm import LLMUnavailableError, RouteDecision
from app.assistant.mcp_client import ToolResult, ToolServiceUnavailableError, ToolSpec
from app.assistant.memory.store import MemoryStore
from app.assistant.rag.embeddings import HashEmbedder
from app.assistant.rag.vector_store import KnowledgeBase
from app.assistant.service import AssistantService
from app.mcp_server.server import create_mcp_server
from app.mcp_server.ticket_tools import TicketToolService
from app.models.comment import Comment
from app.models.ticket import Ticket
from app.models.user import User


@dataclass
class DemoData:
    agent: User
    admin: User
    dave: User  # requester
    erin: User  # requester
    refund: Ticket  # dave, In Progress
    login: Ticket  # dave, Open
    invoice: Ticket  # dave, Resolved
    upload: Ticket  # erin, Open


@pytest.fixture
def session_factory(migrated_engine: Engine) -> Callable[[], Session]:
    return sessionmaker(bind=migrated_engine, autoflush=False, autocommit=False)


@pytest.fixture
def demo(db_session: Session) -> DemoData:
    agent = User(name="Alice Agent", email="alice@example.com", role="agent")
    admin = User(name="Carol Admin", email="carol@example.com", role="admin")
    dave = User(name="Dave Customer", email="dave@example.com", role="requester")
    erin = User(name="Erin Customer", email="erin@example.com", role="requester")
    db_session.add_all([agent, admin, dave, erin])
    db_session.flush()

    def ticket(
        owner: User, title: str, status: str, assignee: User | None = None
    ) -> Ticket:
        t = Ticket(
            title=title,
            description=f"{title}. Synthetic description for tests.",
            priority="medium",
            status=status,
            created_by=owner.id,
            assigned_to=assignee.id if assignee else None,
        )
        db_session.add(t)
        db_session.flush()
        return t

    refund = ticket(
        dave, "Refund not received for duplicate charge", "In Progress", agent
    )
    login = ticket(dave, "Login fails with session expired error", "Open")
    invoice = ticket(dave, "Invoice PDF shows wrong totals", "Resolved", agent)
    upload = ticket(erin, "Cannot upload attachment", "Open")
    db_session.add(
        Comment(
            ticket_id=refund.id, message="Finance is reviewing.", created_by=agent.id
        )
    )
    db_session.commit()
    return DemoData(agent, admin, dave, erin, refund, login, invoice, upload)


def user_dict(user: User) -> dict[str, Any]:
    return {"id": user.id, "name": user.name, "role": user.role}


# --------------------------------------------------------------------- LLM fake
def tool_call(name: str, **args: Any) -> AIMessage:
    return AIMessage(
        content="", tool_calls=[{"name": name, "args": args, "id": f"call_{name}"}]
    )


def text(content: str) -> AIMessage:
    return AIMessage(content=content)


class FakeLLM:
    """Scripted AssistantLLM. Records every prompt it receives."""

    def __init__(self) -> None:
        self.route_for: Callable[[str], str] = lambda _m: "knowledge"
        self.clarifying_question: str | None = None
        self.agent_script: list[AIMessage] = []
        self.kb_answer: Callable[[str, str], str] = self._default_kb_answer
        self.unavailable: set[str] = set()
        self.route_calls: list[tuple[str, str]] = []
        self.kb_calls: list[tuple[str, str, str]] = []
        self.agent_calls: list[list[BaseMessage]] = []
        self.summary_calls: list[tuple[str, str]] = []

    @staticmethod
    def _default_kb_answer(_question: str, documents: str) -> str:
        sources = [part.split('"', 1)[0] for part in documents.split('source="')[1:]]
        return "Grounded answer. " + " ".join(f"[{s}]" for s in dict.fromkeys(sources))

    def _check(self, name: str) -> None:
        if name in self.unavailable or "all" in self.unavailable:
            raise LLMUnavailableError("simulated outage")

    async def route(self, message: str, context: str) -> RouteDecision:
        self._check("route")
        self.route_calls.append((message, context))
        return RouteDecision(
            route=self.route_for(message),  # type: ignore[arg-type]
            clarifying_question=self.clarifying_question,
        )

    async def answer_from_kb(self, question: str, documents: str, context: str) -> str:
        self._check("answer_from_kb")
        self.kb_calls.append((question, documents, context))
        return self.kb_answer(question, documents)

    async def agent_step(
        self, messages: list[BaseMessage], tools: list[dict[str, Any]]
    ) -> AIMessage:
        self._check("agent_step")
        self.agent_calls.append(list(messages))
        if not self.agent_script:
            return text("(no scripted reply)")
        return self.agent_script.pop(0)

    async def summarize(self, previous_summary: str, transcript: str) -> str:
        self._check("summarize")
        self.summary_calls.append((previous_summary, transcript))
        return f"SUMMARY({len(transcript)} chars)"


# ------------------------------------------------------------------ tool client
class InProcessToolClient:
    """Calls TicketToolService directly but advertises the real MCP tool specs."""

    def __init__(self, service: TicketToolService, specs: list[ToolSpec]) -> None:
        self._service = service
        self._specs = specs
        self.down = False
        self.calls: list[tuple[int, str, dict[str, Any]]] = []

    async def list_tools(self, user_id: int) -> list[ToolSpec]:
        if self.down:
            raise ToolServiceUnavailableError("connection refused")
        return self._specs

    async def call_tool(
        self, user_id: int, name: str, arguments: dict[str, Any]
    ) -> ToolResult:
        if self.down:
            raise ToolServiceUnavailableError("connection refused")
        self.calls.append((user_id, name, arguments))
        data = getattr(self._service, name)(user_id, **arguments)
        if data.get("ok") is False:
            err = data["error"]
            return ToolResult(
                ok=False,
                data=data,
                error_code=err["code"],
                error_message=err["message"],
            )
        return ToolResult(ok=True, data=data)


@pytest.fixture
async def tool_specs(session_factory: Callable[[], Session]) -> list[ToolSpec]:
    server = create_mcp_server(session_factory)
    tools = await server.list_tools()
    return [
        ToolSpec(
            name=t.name,
            description=t.description or "",
            input_schema=t.inputSchema,
            read_only=bool(t.annotations and t.annotations.readOnlyHint),
        )
        for t in tools
    ]


@pytest.fixture
def tool_client(
    session_factory: Callable[[], Session], tool_specs: list[ToolSpec]
) -> InProcessToolClient:
    return InProcessToolClient(TicketToolService(session_factory), tool_specs)


# -------------------------------------------------------------- settings / KB
@pytest.fixture
def assistant_settings(tmp_path: Path) -> AssistantSettings:
    return AssistantSettings(
        EMBEDDING_PROVIDER="hash",
        GEMINI_API_KEY="",
        VECTOR_STORE_DIR=tmp_path / "chroma",
        ASSISTANT_MEMORY_DATABASE_URL=f"sqlite:///{tmp_path / 'memory.db'}",
        MCP_AUTH_SECRET="test-secret",
    )  # type: ignore[call-arg]


@pytest.fixture
def knowledge_base(assistant_settings: AssistantSettings) -> KnowledgeBase:
    kb = KnowledgeBase(assistant_settings.vector_store_dir, "test_kb", HashEmbedder())
    kb.ingest_directory(
        assistant_settings.knowledge_base_dir, assistant_settings.chunk_max_chars
    )
    return kb


@pytest.fixture
def fake_llm() -> FakeLLM:
    return FakeLLM()


@pytest.fixture
def assistant(
    assistant_settings: AssistantSettings,
    fake_llm: FakeLLM,
    tool_client: InProcessToolClient,
    knowledge_base: KnowledgeBase,
) -> AssistantService:
    return AssistantService(
        settings=assistant_settings,
        llm=fake_llm,
        memory=MemoryStore(assistant_settings.memory_database_url),
        tools=tool_client,
        knowledge_base=knowledge_base,
    )
