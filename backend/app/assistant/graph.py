"""LangGraph workflow for the support assistant.

    START -> guard --+--> execute_pending ----------------------------> END
                     +--> cancel_pending -----------------------------> END
                     +--> refuse ---------------------------------------> END
                     +--> router --+--> knowledge (RAG) ----------------> END
                                   +--> tickets (MCP tool agent) -------> END
                                   +--> clarify / greeting / out_of_scope -> END

* guard     - deterministic: confirmation replies and prompt-injection checks.
* router    - LLM structured output picks the route (keyword fallback if the
              LLM is down).
* knowledge - retrieve -> relevance threshold -> grounded answer or abstain.
* tickets   - tool-calling loop over MCP tools (+ a knowledge-base tool for
              multi-step requests). Read-only tools run immediately; mutating
              tools are intercepted and turned into a pending action that the
              user must confirm. Execution happens on the next turn in
              execute_pending, and success is reported only from the tool result.
"""

from __future__ import annotations

import json
import logging
import re
from datetime import UTC, datetime
from typing import Any, TypedDict, cast

from langchain_core.messages import (
    AIMessage,
    BaseMessage,
    HumanMessage,
    SystemMessage,
    ToolMessage,
)
from langgraph.graph import END, START, StateGraph
from langgraph.graph.state import CompiledStateGraph

from app.assistant.config import AssistantSettings
from app.assistant.guardrails import (
    REFUSAL_MESSAGE,
    detect_injection,
    is_confirmation,
    is_rejection,
)
from app.assistant.llm import AssistantLLM, LLMUnavailableError, RouteDecision
from app.assistant.mcp_client import (
    TicketToolClient,
    ToolResult,
    ToolServiceUnavailableError,
)
from app.assistant.prompts import AGENT_SYSTEM, NOT_IN_KB, wrap_documents
from app.assistant.rag.vector_store import (
    KnowledgeBase,
    RetrievalUnavailableError,
    RetrievedChunk,
)

logger = logging.getLogger(__name__)

KB_TOOL_NAME = "search_knowledge_base"
KB_TOOL = {
    "type": "function",
    "function": {
        "name": KB_TOOL_NAME,
        "description": "Search the support knowledge base (policies, SLA, priority "
        "guidelines, lifecycle, how-to, FAQ). Returns passages.",
        "parameters": {
            "type": "object",
            "properties": {"query": {"type": "string"}},
            "required": ["query"],
        },
    },
}
HIDDEN_TOOLS = {"whoami"}

ABSTAIN_MESSAGE = (
    "I couldn't find information about that in our support knowledge base, so I "
    "won't guess. You could rephrase the question, or I can help you create a "
    "support ticket so a team member can answer it."
)
LLM_DOWN_MESSAGE = (
    "Sorry - the AI service is temporarily unavailable, so I can't process that "
    "request right now. Nothing was changed. Please try again shortly, or use the "
    "Tickets pages directly."
)
TOOLS_DOWN_MESSAGE = (
    "Sorry - I couldn't reach the ticket service, so I can't look up or change "
    "ticket data right now. Nothing was changed. Please try again shortly or use "
    "the Tickets pages."
)
KB_DOWN_MESSAGE = (
    "Sorry - the knowledge base is temporarily unavailable, so I can't answer "
    "policy questions reliably right now. Please try again shortly."
)
CONFIRM_SUFFIX = "\n\nShall I go ahead? Reply **yes** to confirm or **no** to cancel."


class AssistantState(TypedDict, total=False):
    # inputs
    user: dict[str, Any]
    message: str
    context: str
    pending_action: dict[str, Any] | None
    # working / outputs
    route: str
    decision: dict[str, Any]
    degraded: bool
    reply: str
    sources: list[dict[str, Any]]
    tool_calls: list[dict[str, Any]]
    ticket_ids: list[int]
    tickets: dict[int, dict[str, Any]]
    new_pending_action: dict[str, Any] | None


def _ticket_ids_from(data: dict[str, Any]) -> list[int]:
    ids: list[int] = []
    ticket = data.get("ticket")
    if isinstance(ticket, dict) and isinstance(ticket.get("id"), int):
        ids.append(ticket["id"])
    for item in data.get("tickets", []) or []:
        if isinstance(item, dict) and isinstance(item.get("id"), int):
            ids.append(item["id"])
    comment = data.get("comment")
    if isinstance(comment, dict) and isinstance(comment.get("ticket_id"), int):
        ids.append(comment["ticket_id"])
    return ids


TICKET_CARD_FIELDS = ("id", "title", "status", "priority", "updated_at")


def _ticket_cards_from(data: dict[str, Any]) -> list[dict[str, Any]]:
    """Compact ticket summaries (for UI cards) found in a tool result."""
    found = [data.get("ticket")] + list(data.get("tickets", []) or [])
    return [
        {k: t.get(k) for k in TICKET_CARD_FIELDS}
        for t in found
        if isinstance(t, dict) and isinstance(t.get("id"), int)
    ]


def _message_text(message: AIMessage) -> str:
    content = message.content
    if isinstance(content, str):
        return content.strip()
    return "".join(
        p.get("text", "") if isinstance(p, dict) else str(p) for p in content
    ).strip()


def heuristic_route(message: str) -> str:
    """Keyword routing used only when the LLM router is unavailable."""
    text = message.lower()
    if re.search(r"#\s*\d+|\bticket\s+(tck-)?\d+|\btck-\d+", text):
        return "tickets"
    if re.search(
        r"\bpolicy\b|\bsla\b|\bwhat (is|are)\b|\bhow (do|can|should)\b|\bdifference\b",
        text,
    ):
        return "knowledge"
    if re.search(
        r"\bmy (ticket|issue|request)s?\b|\b(create|open|raise)\b.*\bticket\b"
        r"|\bcomment\b|\bcancel\b|\bclose\b|\bupdate\b",
        text,
    ):
        return "tickets"
    return "knowledge"


class AssistantGraph:
    """Builds and runs the LangGraph state machine."""

    def __init__(
        self,
        llm: AssistantLLM,
        knowledge_base: KnowledgeBase | None,
        tools: TicketToolClient,
        settings: AssistantSettings,
    ) -> None:
        self._llm = llm
        self._kb = knowledge_base
        self._tools = tools
        self._settings = settings
        self.graph: CompiledStateGraph[Any, Any, Any, Any] = self._build()

    # ---------------------------------------------------------------- building
    def _build(self) -> CompiledStateGraph[Any, Any, Any, Any]:
        g: StateGraph[AssistantState, Any, Any, Any] = StateGraph(AssistantState)
        g.add_node("guard", self.guard)
        g.add_node("router", self.router)
        g.add_node("knowledge", self.knowledge)
        g.add_node("tickets", self.tickets)
        g.add_node("execute_pending", self.execute_pending)
        g.add_node("cancel_pending", self.cancel_pending)
        g.add_node("refuse", self.refuse)
        g.add_node("clarify", self.clarify)
        g.add_node("greeting", self.greeting)
        g.add_node("out_of_scope", self.out_of_scope)

        g.add_edge(START, "guard")
        g.add_conditional_edges(
            "guard",
            lambda s: s["route"],
            {
                "execute_pending": "execute_pending",
                "cancel_pending": "cancel_pending",
                "refuse": "refuse",
                "router": "router",
            },
        )
        g.add_conditional_edges(
            "router",
            lambda s: s["route"],
            {
                r: r
                for r in ("knowledge", "tickets", "clarify", "greeting", "out_of_scope")
            },
        )
        for node in (
            "knowledge", "tickets", "execute_pending", "cancel_pending",
            "refuse", "clarify", "greeting", "out_of_scope",
        ):  # fmt: skip
            g.add_edge(node, END)
        return g.compile()

    async def run(self, state: AssistantState) -> AssistantState:
        state.setdefault("sources", [])
        state.setdefault("tool_calls", [])
        state.setdefault("ticket_ids", [])
        state.setdefault("tickets", {})
        state.setdefault("new_pending_action", None)
        state.setdefault("degraded", False)
        result = await self.graph.ainvoke(state)
        return cast(AssistantState, result)

    # ------------------------------------------------------------------- nodes
    async def guard(self, state: AssistantState) -> dict[str, Any]:
        message = state["message"]
        if state.get("pending_action"):
            if is_confirmation(message):
                return {"route": "execute_pending"}
            if is_rejection(message):
                return {"route": "cancel_pending"}
        if detect_injection(message):
            logger.info("guard_refused user=%s", state["user"]["id"])
            return {"route": "refuse"}
        return {"route": "router"}

    async def router(self, state: AssistantState) -> dict[str, Any]:
        try:
            decision = await self._llm.route(state["message"], state.get("context", ""))
        except LLMUnavailableError:
            route = heuristic_route(state["message"])
            logger.info("router_fallback route=%s", route)
            return {
                "route": route,
                "degraded": True,
                "decision": {"route": route, "reason": "fallback"},
            }
        except Exception as exc:  # malformed structured output
            logger.warning("router_parse_failed error=%r", exc)
            decision = RouteDecision(route=heuristic_route(state["message"]))  # type: ignore[arg-type]
        return {"route": decision.route, "decision": decision.model_dump()}

    async def refuse(self, state: AssistantState) -> dict[str, Any]:
        return {"reply": REFUSAL_MESSAGE, "route": "refuse"}

    async def clarify(self, state: AssistantState) -> dict[str, Any]:
        question = (state.get("decision") or {}).get("clarifying_question") or (
            "Could you tell me a bit more? For example, is this about an existing "
            "ticket (please share its number), a new problem, or a policy question?"
        )
        return {"reply": question}

    async def greeting(self, state: AssistantState) -> dict[str, Any]:
        name = state["user"].get("name", "there").split()[0]
        return {
            "reply": f"Hi {name}! I can answer questions about our support policies, "
            "check the live status of your tickets, and help you create or update "
            "tickets. What can I do for you?"
        }

    async def out_of_scope(self, state: AssistantState) -> dict[str, Any]:
        return {
            "reply": "That's not covered by our support knowledge base, and I won't "
            "guess. I'm the support assistant for the ticket system, so I can help "
            "with support policies, your tickets and related how-to questions."
        }

    # --------------------------------------------------------------- knowledge
    def _retrieve(self, query: str) -> list[RetrievedChunk]:
        if self._kb is None:
            raise RetrievalUnavailableError("knowledge base not initialised")
        hits = self._kb.search(query, self._settings.rag_top_k)
        threshold = self._settings.effective_min_score
        return [h for h in hits if h.score >= threshold]

    @staticmethod
    def _sources(
        hits: list[RetrievedChunk], answer: str | None = None
    ) -> list[dict[str, Any]]:
        seen: dict[str, dict[str, Any]] = {}
        for h in hits:
            if (
                answer
                and f"[{h.source}]" not in answer
                and any(f"[{x.source}]" in answer for x in hits)
            ):
                continue  # model cited specific sources; keep only those
            if h.source not in seen:
                seen[h.source] = {
                    "source": h.source,
                    "section": h.section,
                    "score": h.score,
                }
        return list(seen.values())

    async def knowledge(self, state: AssistantState) -> dict[str, Any]:
        question = state["message"]
        try:
            hits = self._retrieve(question)
        except RetrievalUnavailableError:
            return {"reply": KB_DOWN_MESSAGE, "route": "knowledge"}
        if not hits:
            logger.info("rag_abstain reason=below_threshold")
            return {"reply": ABSTAIN_MESSAGE, "route": "knowledge", "sources": []}

        if state.get("degraded"):
            return self._excerpt_reply(hits)
        documents = wrap_documents([(h.source, h.text) for h in hits])
        try:
            answer = await self._llm.answer_from_kb(
                question, documents, state.get("context", "")
            )
        except LLMUnavailableError:
            return self._excerpt_reply(hits)
        if not answer or NOT_IN_KB in answer:
            logger.info("rag_abstain reason=llm_not_in_kb")
            return {"reply": ABSTAIN_MESSAGE, "route": "knowledge", "sources": []}
        return {
            "reply": answer,
            "route": "knowledge",
            "sources": self._sources(hits, answer),
        }

    def _excerpt_reply(self, hits: list[RetrievedChunk]) -> dict[str, Any]:
        lines = [
            "The AI service is unavailable right now, so here are the most relevant "
            "passages from the knowledge base instead of a generated answer:",
        ]
        for h in hits[:2]:
            body = h.text.split("\n", 1)[-1]
            lines.append(f"\n[{h.source}]\n{body}")
        return {
            "reply": "\n".join(lines),
            "route": "knowledge",
            "sources": self._sources(hits),
            "degraded": True,
        }

    # ----------------------------------------------------------------- tickets
    async def _call(
        self, state: AssistantState, name: str, args: dict[str, Any]
    ) -> ToolResult:
        result = await self._tools.call_tool(state["user"]["id"], name, args)
        state["tool_calls"].append(
            {
                "name": name,
                "arguments": args,
                "ok": result.ok,
                "error_code": result.error_code,
            }
        )
        if result.ok:
            state["ticket_ids"].extend(_ticket_ids_from(result.data))
            for card in _ticket_cards_from(result.data):
                state["tickets"][card["id"]] = card
        return result

    async def tickets(self, state: AssistantState) -> dict[str, Any]:
        out: dict[str, Any] = {"route": "tickets"}
        try:
            if state.get("degraded"):
                out.update(await self._degraded_ticket_lookup(state))
            else:
                out.update(await self._agent_loop(state))
        except ToolServiceUnavailableError:
            out["reply"] = TOOLS_DOWN_MESSAGE
        except LLMUnavailableError:
            out["reply"] = LLM_DOWN_MESSAGE
        out.setdefault("sources", state.get("sources", []))
        out["tool_calls"] = state["tool_calls"]
        out["ticket_ids"] = sorted(set(state["ticket_ids"]))
        out["tickets"] = state["tickets"]
        return out

    async def _degraded_ticket_lookup(self, state: AssistantState) -> dict[str, Any]:
        match = re.search(
            r"#\s*(\d+)|\bticket\s+(?:tck-)?(\d+)", state["message"], re.IGNORECASE
        )
        if not match:
            return {"reply": LLM_DOWN_MESSAGE}
        ticket_id = int(match.group(1) or match.group(2))
        result = await self._call(state, "get_ticket_details", {"ticket_id": ticket_id})
        if not result.ok:
            return {"reply": result.error_message or LLM_DOWN_MESSAGE}
        t = result.data["ticket"]
        return {
            "degraded": True,
            "reply": f"Ticket #{t['id']} \"{t['title']}\" is currently "
            f"**{t['status']}** (priority {t['priority']}). The AI model is offline, "
            "so this is the live record without further explanation.",
        }

    async def _agent_loop(self, state: AssistantState) -> dict[str, Any]:
        user = state["user"]
        specs = await self._tools.list_tools(user["id"])
        by_name = {s.name: s for s in specs if s.name not in HIDDEN_TOOLS}
        llm_tools = [s.as_llm_tool() for s in by_name.values()] + [KB_TOOL]

        previous = state.get("pending_action")
        pending_note = (
            f"\nAn earlier proposed action was NOT confirmed and has been discarded: "
            f"{previous.get('summary')}. If the user is amending it, propose it again "
            f"with the changes.\n"
            if previous
            else ""
        )
        messages: list[BaseMessage] = [
            SystemMessage(
                AGENT_SYSTEM.format(
                    user_name=user["name"], user_id=user["id"], user_role=user["role"]
                )
            ),
            HumanMessage(
                f"<memory>\n{state.get('context', '')}\n</memory>\n{pending_note}\n"
                f"User message: {state['message']}"
            ),
        ]
        for _step in range(self._settings.agent_max_steps):
            ai = await self._llm.agent_step(messages, llm_tools)
            messages.append(ai)
            if not ai.tool_calls:
                return {
                    "reply": _message_text(ai) or "Could you give me a bit more detail?"
                }

            for call in ai.tool_calls:
                name = call["name"]
                args = call.get("args") or {}
                call_id = call.get("id") or name
                if name == KB_TOOL_NAME:
                    content, sources = self._kb_tool(str(args.get("query", "")))
                    state["sources"] = state.get("sources", []) + sources
                    messages.append(ToolMessage(content=content, tool_call_id=call_id))
                    continue
                spec = by_name.get(name)
                if spec is None:
                    messages.append(
                        ToolMessage(
                            content=f"Unknown tool {name}", tool_call_id=call_id
                        )
                    )
                    continue
                if not spec.read_only:
                    # Never execute a mutation without explicit confirmation.
                    proposal = await self._propose(state, name, args)
                    proposal["sources"] = state.get("sources", [])
                    return proposal
                result = await self._call(state, name, args)
                messages.append(
                    ToolMessage(
                        content=f"<tool_result>{result.for_llm()}</tool_result>",
                        tool_call_id=call_id,
                    )
                )
        return {
            "reply": "I wasn't able to complete that in a reasonable number of steps. "
            "Could you rephrase or break the request down?",
            "sources": state.get("sources", []),
        }

    def _kb_tool(self, query: str) -> tuple[str, list[dict[str, Any]]]:
        try:
            hits = self._retrieve(query)
        except RetrievalUnavailableError:
            return "Knowledge base unavailable.", []
        if not hits:
            return "No relevant passages found in the knowledge base.", []
        return wrap_documents([(h.source, h.text) for h in hits]), self._sources(hits)

    # -------------------------------------------------- confirmation workflow
    async def _propose(
        self, state: AssistantState, name: str, args: dict[str, Any]
    ) -> dict[str, Any]:
        """Validate a mutating tool call and turn it into a pending action."""
        if name in {"update_ticket_status", "add_ticket_comment"}:
            try:
                ticket_id = int(args.get("ticket_id"))  # type: ignore[arg-type]
            except (TypeError, ValueError):
                return {"reply": "Which ticket do you mean? Please give the number."}
            details = await self._call(
                state, "get_ticket_details", {"ticket_id": ticket_id}
            )
            if not details.ok:
                return {
                    "reply": details.error_message or "I couldn't access that ticket."
                }
            ticket = details.data["ticket"]
            args = {**args, "ticket_id": ticket_id}
            if name == "update_ticket_status":
                target = str(args.get("status", ""))
                allowed = ticket.get("allowed_status_transitions", [])
                if target not in allowed:
                    hint = (
                        f" You can change it to: {', '.join(allowed)}."
                        if allowed
                        else (
                            " No status changes are available to you for this ticket."
                        )
                    )
                    return {
                        "reply": f"Ticket #{ticket_id} is currently "
                        f"**{ticket['status']}**, and changing it to **{target}** "
                        f"isn't allowed for your role or by the ticket workflow.{hint}"
                    }
                summary = (
                    f"Change the status of ticket #{ticket_id} \"{ticket['title']}\" "
                    f"from **{ticket['status']}** to **{target}**."
                )
            else:
                comment = str(args.get("comment", "")).strip()
                if not comment:
                    return {"reply": f"What should the comment on #{ticket_id} say?"}
                summary = (
                    f"Add this comment to ticket #{ticket_id} "
                    f"\"{ticket['title']}\":\n> {comment}"
                )
        elif name == "create_ticket":
            title = str(args.get("title", "")).strip()
            description = str(args.get("description", "")).strip()
            priority = str(args.get("priority", "")).lower().strip()
            if (
                not title
                or not description
                or priority not in {"low", "medium", "high"}
            ):
                return {
                    "reply": "I need a short title, a description of the problem and "
                    "its impact before I can create the ticket. Could you share those?"
                }
            args = {"title": title, "description": description, "priority": priority}
            summary = (
                "Create a new ticket:\n"
                f"- **Title:** {title}\n- **Description:** {description}\n"
                f"- **Priority:** {priority}"
            )
            duplicates = await self._call(
                state,
                "search_tickets",
                {"query": title, "only_active": True, "limit": 3, "min_matches": 2},
            )
            matches = duplicates.data.get("tickets", []) if duplicates.ok else []
            if matches:
                listed = "\n".join(
                    f"- #{t['id']} \"{t['title']}\" ({t['status']})" for t in matches
                )
                summary += (
                    "\n\n**Possible duplicates** - you already have similar active "
                    f"tickets:\n{listed}\nIf it's the same issue, I can add your "
                    "details as a comment on one of those instead (just tell me "
                    "which). Otherwise, confirm to create a new ticket."
                )
        else:
            return {"reply": "That operation isn't supported."}

        pending = {
            "tool": name,
            "arguments": args,
            "summary": summary,
            "proposed_at": datetime.now(UTC).isoformat(),
        }
        return {"reply": summary + CONFIRM_SUFFIX, "new_pending_action": pending}

    async def execute_pending(self, state: AssistantState) -> dict[str, Any]:
        pending = state["pending_action"] or {}
        name, args = pending.get("tool", ""), pending.get("arguments", {})
        out: dict[str, Any] = {"route": "execute_pending", "new_pending_action": None}
        try:
            result = await self._call(state, name, args)
        except ToolServiceUnavailableError:
            out["reply"] = (
                "I couldn't reach the ticket service, so I can't confirm whether the "
                "action was completed. I haven't retried automatically to avoid "
                "duplicates - please check the ticket (or ask me again in a moment) "
                "before repeating the request."
            )
            out["tool_calls"] = state["tool_calls"]
            return out
        out["tool_calls"] = state["tool_calls"]
        out["ticket_ids"] = sorted(set(state["ticket_ids"]))
        out["tickets"] = state["tickets"]
        if not result.ok:
            out["reply"] = (
                f"The application rejected the request: {result.error_message} "
                "Nothing was changed."
            )
            return out
        data = result.data
        if name == "create_ticket":
            t = data["ticket"]
            out["reply"] = (
                f"Done - ticket **#{t['id']}** \"{t['title']}\" has been created with "
                f"status {t['status']} and priority {t['priority']}."
            )
        elif name == "add_ticket_comment":
            ticket_id = data["comment"]["ticket_id"]
            out["reply"] = f"Done - your comment was added to ticket **#{ticket_id}**."
        elif name == "update_ticket_status":
            t = data["ticket"]
            out["reply"] = (
                f"Done - ticket **#{t['id']}** changed from "
                f"{data.get('previous_status')} to **{t['status']}**."
            )
        else:
            out["reply"] = "Done: " + json.dumps(data)
        return out

    async def cancel_pending(self, state: AssistantState) -> dict[str, Any]:
        return {
            "route": "cancel_pending",
            "new_pending_action": None,
            "reply": "Okay, I've cancelled that - nothing was changed.",
        }
