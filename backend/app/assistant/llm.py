"""LLM access layer (Gemini through LangChain).

The agent depends on the small ``AssistantLLM`` protocol rather than on a
provider SDK, so the provider can be swapped and tests can use a scripted fake.
"""

from __future__ import annotations

import logging
from typing import Any, Literal, Protocol

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage
from pydantic import BaseModel, Field

from app.assistant.config import AssistantSettings
from app.assistant.prompts import KNOWLEDGE_SYSTEM, ROUTER_SYSTEM, SUMMARY_SYSTEM

logger = logging.getLogger(__name__)

Route = Literal["knowledge", "tickets", "clarify", "greeting", "out_of_scope"]


class LLMUnavailableError(Exception):
    """The language model could not be reached, timed out or is not configured."""


class RouteDecision(BaseModel):
    """Structured output of the router."""

    route: Route
    reason: str = Field(default="", description="One short sentence")
    clarifying_question: str | None = Field(
        default=None, description="Only for route=clarify"
    )


class AssistantLLM(Protocol):
    async def route(self, message: str, context: str) -> RouteDecision: ...

    async def answer_from_kb(
        self, question: str, documents: str, context: str
    ) -> str: ...

    async def agent_step(
        self, messages: list[BaseMessage], tools: list[dict[str, Any]]
    ) -> AIMessage: ...

    async def summarize(self, previous_summary: str, transcript: str) -> str: ...


def _text(message: BaseMessage) -> str:
    content = message.content
    if isinstance(content, str):
        return content.strip()
    parts = [p.get("text", "") if isinstance(p, dict) else str(p) for p in content]
    return "".join(parts).strip()


class LangChainAssistantLLM:
    """``AssistantLLM`` backed by any LangChain chat model (Gemini by default)."""

    def __init__(self, model: BaseChatModel) -> None:
        self._model = model

    async def _call(self, fn: Any, *args: Any) -> Any:
        try:
            return await fn(*args)
        except LLMUnavailableError:
            raise
        except Exception as exc:  # network, quota, auth, timeout, safety block
            logger.warning("llm_call_failed error=%r", exc)
            raise LLMUnavailableError(str(exc) or type(exc).__name__) from exc

    async def route(self, message: str, context: str) -> RouteDecision:
        structured = self._model.with_structured_output(RouteDecision)
        result = await self._call(
            structured.ainvoke,
            [
                SystemMessage(ROUTER_SYSTEM),
                HumanMessage(
                    f"<memory>\n{context}\n</memory>\n\nLatest user message:\n{message}"
                ),
            ],
        )
        if isinstance(result, dict):
            result = RouteDecision.model_validate(result)
        return result  # type: ignore[no-any-return]

    async def answer_from_kb(self, question: str, documents: str, context: str) -> str:
        reply = await self._call(
            self._model.ainvoke,
            [
                SystemMessage(KNOWLEDGE_SYSTEM),
                HumanMessage(
                    f"<memory>\n{context}\n</memory>\n\n{documents}\n\n"
                    f"Question: {question}"
                ),
            ],
        )
        return _text(reply)

    async def agent_step(
        self, messages: list[BaseMessage], tools: list[dict[str, Any]]
    ) -> AIMessage:
        bound = self._model.bind_tools(tools)
        reply = await self._call(bound.ainvoke, messages)
        assert isinstance(reply, AIMessage)
        return reply

    async def summarize(self, previous_summary: str, transcript: str) -> str:
        reply = await self._call(
            self._model.ainvoke,
            [
                SystemMessage(SUMMARY_SYSTEM),
                HumanMessage(
                    f"Previous summary:\n{previous_summary or '(none)'}\n\n"
                    f"New messages:\n{transcript}"
                ),
            ],
        )
        return _text(reply)


class UnconfiguredLLM:
    """Placeholder used when no API key is set; every call is 'unavailable'."""

    async def route(self, message: str, context: str) -> RouteDecision:
        raise LLMUnavailableError("GEMINI_API_KEY is not configured")

    async def answer_from_kb(self, question: str, documents: str, context: str) -> str:
        raise LLMUnavailableError("GEMINI_API_KEY is not configured")

    async def agent_step(
        self, messages: list[BaseMessage], tools: list[dict[str, Any]]
    ) -> AIMessage:
        raise LLMUnavailableError("GEMINI_API_KEY is not configured")

    async def summarize(self, previous_summary: str, transcript: str) -> str:
        raise LLMUnavailableError("GEMINI_API_KEY is not configured")


def build_llm(settings: AssistantSettings) -> AssistantLLM:
    """Create the configured LLM client."""
    if not settings.llm_configured:
        logger.warning("GEMINI_API_KEY not set - assistant runs in degraded mode")
        return UnconfiguredLLM()
    from langchain_google_genai import ChatGoogleGenerativeAI

    assert settings.gemini_api_key is not None
    model = ChatGoogleGenerativeAI(
        model=settings.gemini_model,
        api_key=settings.gemini_api_key,
        temperature=settings.llm_temperature,
        timeout=settings.llm_timeout_seconds,
        max_retries=settings.llm_max_retries,
    )
    return LangChainAssistantLLM(model)
