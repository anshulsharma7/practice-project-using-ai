"""LLM/retrieval outages, routing edge cases and conversation memory."""

from __future__ import annotations

import pytest

from app.assistant.graph import KB_DOWN_MESSAGE, LLM_DOWN_MESSAGE
from app.assistant.memory.store import SessionNotFoundError
from app.assistant.rag.vector_store import RetrievalUnavailableError
from app.assistant.service import AssistantService

from .conftest import DemoData, FakeLLM, text, tool_call, user_dict


async def test_llm_down_knowledge_falls_back_to_excerpts(
    assistant: AssistantService, fake_llm: FakeLLM, demo: DemoData
) -> None:
    fake_llm.unavailable = {"all"}
    result = await assistant.chat(
        user_dict(demo.dave), "What is your SLA policy for P1?"
    )
    assert result.degraded is True
    assert "passages from the knowledge base" in result.reply
    assert "30 minutes" in result.reply


async def test_llm_down_ticket_status_uses_direct_lookup(
    assistant: AssistantService, fake_llm: FakeLLM, demo: DemoData
) -> None:
    fake_llm.unavailable = {"all"}
    result = await assistant.chat(
        user_dict(demo.dave), f"status of ticket #{demo.refund.id}"
    )
    assert result.degraded is True
    assert "currently **In Progress**" in result.reply


async def test_llm_down_during_agent_step(
    assistant: AssistantService, fake_llm: FakeLLM, demo: DemoData
) -> None:
    fake_llm.route_for = lambda _m: "tickets"
    fake_llm.unavailable = {"agent_step"}
    result = await assistant.chat(
        user_dict(demo.dave), "create a ticket for my login issue"
    )
    assert result.reply == LLM_DOWN_MESSAGE
    assert result.pending_action is None


async def test_retrieval_service_down(
    assistant: AssistantService, demo: DemoData, monkeypatch: pytest.MonkeyPatch
) -> None:
    def boom(*_a: object, **_k: object) -> None:
        raise RetrievalUnavailableError("vector store offline")

    monkeypatch.setattr(assistant.knowledge_base, "search", boom)
    result = await assistant.chat(
        user_dict(demo.dave), "What is the P1 response target?"
    )
    assert result.reply == KB_DOWN_MESSAGE


async def test_ambiguous_message_gets_clarifying_question(
    assistant: AssistantService, fake_llm: FakeLLM, demo: DemoData
) -> None:
    fake_llm.route_for = lambda _m: "clarify"
    fake_llm.clarifying_question = "Is this about an existing ticket or a new problem?"
    result = await assistant.chat(user_dict(demo.dave), "it doesn't work")
    assert result.reply == "Is this about an existing ticket or a new problem?"
    assert result.tool_calls == []


async def test_out_of_scope_request(
    assistant: AssistantService, fake_llm: FakeLLM, demo: DemoData
) -> None:
    fake_llm.route_for = lambda _m: "out_of_scope"
    result = await assistant.chat(user_dict(demo.dave), "Write me a poem about cats")
    assert "not covered" in result.reply and "support assistant" in result.reply


async def test_multi_step_agent_combines_kb_and_tools(
    assistant: AssistantService, fake_llm: FakeLLM, demo: DemoData
) -> None:
    fake_llm.route_for = lambda _m: "tickets"
    fake_llm.agent_script = [
        tool_call("search_knowledge_base", query="priority for widespread outage"),
        tool_call(
            "create_ticket",
            title="Dashboard outage for all users",
            description="Dashboard returns 500 for every user since 9am.",
            priority="high",
        ),
    ]
    result = await assistant.chat(
        user_dict(demo.erin), "Everyone gets 500 on the dashboard - open a ticket"
    )
    assert result.pending_action is not None
    assert "**Priority:** high" in result.reply
    assert any(s["source"] == "02_priority_and_sla.md" for s in result.sources)
    kb_tool_message = fake_llm.agent_calls[1][-1]
    assert "P1 Critical" in str(kb_tool_message.content)


async def test_unrelated_message_discards_pending_action(
    assistant: AssistantService, fake_llm: FakeLLM, demo: DemoData
) -> None:
    user = user_dict(demo.dave)
    fake_llm.route_for = lambda m: "tickets" if "Cancel" in m else "knowledge"
    fake_llm.agent_script = [
        tool_call("update_ticket_status", ticket_id=demo.login.id, status="Cancelled")
    ]
    proposal = await assistant.chat(user, f"Cancel ticket #{demo.login.id}")
    other = await assistant.chat(
        user, "What is the P1 response target?", proposal.session_id
    )
    assert other.pending_action is None
    later_yes = await assistant.chat(user, "yes", proposal.session_id)
    assert later_yes.route != "execute_pending"


# ------------------------------------------------------------------ memory
async def test_memory_summarizes_older_messages(
    assistant: AssistantService, fake_llm: FakeLLM, demo: DemoData
) -> None:
    assistant.settings.memory_summarize_after = 4
    assistant.settings.memory_recent_messages = 2
    fake_llm.route_for = lambda _m: "greeting"
    user = user_dict(demo.dave)
    first = await assistant.chat(user, "hello")
    for i in range(3):
        await assistant.chat(user, f"hi again {i}", first.session_id)

    session = assistant.memory.get_session(first.session_id, demo.dave.id)
    assert session.summary.startswith("SUMMARY(")
    assert session.summarized_until > 0
    context = assistant.build_context(session, demo.dave.id)
    assert "Summary of earlier messages" in context
    assert "hello" not in context.split("Recent messages")[-1]  # old turns folded away


async def test_memory_summary_failure_keeps_conversation_working(
    assistant: AssistantService, fake_llm: FakeLLM, demo: DemoData
) -> None:
    assistant.settings.memory_summarize_after = 2
    fake_llm.route_for = lambda _m: "greeting"
    fake_llm.unavailable = {"summarize"}
    first = await assistant.chat(user_dict(demo.dave), "hello")
    second = await assistant.chat(user_dict(demo.dave), "hello again", first.session_id)
    assert second.reply.startswith("Hi Dave")
    assert assistant.memory.get_session(first.session_id, demo.dave.id).summary == ""


async def test_sessions_are_private_to_their_owner(
    assistant: AssistantService, demo: DemoData
) -> None:
    session = assistant.memory.create_session(demo.dave.id)
    with pytest.raises(SessionNotFoundError):
        assistant.memory.get_session(session.id, demo.erin.id)
    with pytest.raises(SessionNotFoundError):
        await assistant.chat(user_dict(demo.erin), "hello", session.id)


async def test_memory_never_contains_other_users_conversations(
    assistant: AssistantService, fake_llm: FakeLLM, demo: DemoData
) -> None:
    fake_llm.route_for = lambda _m: "greeting"
    await assistant.chat(user_dict(demo.erin), "my secret project codename is BLUEBIRD")
    fake_llm.route_for = lambda _m: "tickets"
    fake_llm.agent_script = [text("ok")]
    await assistant.chat(user_dict(demo.dave), "any update on my tickets?")
    assert "BLUEBIRD" not in str(fake_llm.agent_calls[-1][1].content)


async def test_reply_carries_ticket_cards_and_persists_details(
    assistant: AssistantService, fake_llm: FakeLLM, demo: DemoData
) -> None:
    fake_llm.route_for = lambda _m: "tickets"
    fake_llm.agent_script = [
        tool_call("get_ticket_details", ticket_id=demo.refund.id),
        text("It is In Progress."),
    ]
    result = await assistant.chat(user_dict(demo.dave), f"status of #{demo.refund.id}")
    assert result.tickets == [
        {
            "id": demo.refund.id,
            "title": "Refund not received for duplicate charge",
            "status": "In Progress",
            "priority": "medium",
            "updated_at": result.tickets[0]["updated_at"],
        }
    ]
    stored = assistant.memory.get_session(result.session_id, demo.dave.id).messages[-1]
    assert stored.details is not None
    assert stored.details["tool_calls"][0]["name"] == "get_ticket_details"
    assert stored.details["tickets"][0]["id"] == demo.refund.id
