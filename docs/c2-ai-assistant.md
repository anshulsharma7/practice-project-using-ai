# C2 – AI-Powered Support Assistant

Design, implementation and evaluation notes for the AI assistant added to the
Support Ticket Management System on branch `feature/c2-ai-assistant`.

- Demo walkthrough: [c2-demo-script.md](./c2-demo-script.md)
- Review / viva preparation: [c2-interview-prep.md](./c2-interview-prep.md)

---

## 1. What was built

A chat assistant (React page at `/assistant` + FastAPI endpoints under
`/api/v1/assistant`) that:

| Capability | How |
|---|---|
| Understands natural-language queries | Gemini via LangChain (`ChatGoogleGenerativeAI`) |
| Answers policy / FAQ / how-to questions | RAG over `data/support_assistant_rag_knowledge_base/` (Chroma + embeddings) |
| Reads and changes live tickets | Separate **MCP server** exposing 5 ticket tools, called by the assistant as an MCP client |
| Enforces authorization | Server-side `TicketAccessPolicy` inside the MCP tools; identity comes from a signed token, never from the LLM |
| Confirms consequential actions | Mutating tool calls are intercepted and stored as a *pending action*; executed only after the user says yes |
| Remembers context | Separate SQLite memory DB: sessions, messages, referenced ticket ids, rolling summaries, cross-session recall |
| Decides what to do | LangGraph state machine: guard → router → knowledge / tickets / clarify / … |
| Fails safely | Explicit handling when LLM, vector store or MCP server is down; never reports unconfirmed success |

## 2. Architecture

```text
 Browser (React /assistant)
   │  POST /api/v1/assistant/chat   (X-User-Id = demo user)
   ▼
 FastAPI backend ─────────────────────────────────────────────────────────────
   │ AssistantService
   │   1. load memory  ──────────────► Memory DB (SQLite: assistant_memory.db)
   │   2. run LangGraph                 sessions · messages · summaries ·
   │   3. persist reply + summary       ticket ids · pending action
   │
   │ LangGraph workflow
   │   guard ─┬─ yes/no to pending action ─► execute_pending / cancel_pending
   │          ├─ prompt injection / secret request ─► refuse  (no LLM call)
   │          └─► router (LLM structured output; keyword fallback)
   │                ├─ knowledge ─► retrieve ─► threshold ─► grounded answer | abstain
   │                ├─ tickets  ─► tool-calling agent loop
   │                │               ├ read tools → execute → feed result back
   │                │               ├ search_knowledge_base → RAG passages
   │                │               └ write tools → validate → PENDING (ask user)
   │                ├─ clarify   ─► one clarifying question
   │                └─ greeting / out_of_scope
   │
   ├── RAG ───────► Chroma (backend/data/chroma)  ◄── ingest_kb.py (9 Markdown docs)
   │                embeddings: Gemini | local Sentence-Transformers | offline hash
   │
   └── MCP client ── Streamable HTTP + "Authorization: Bearer <signed user token>"
                         ▼
               MCP server (python -m app.mcp_server, :8001)
                 tools: get_ticket_details · search_tickets · create_ticket ·
                        add_ticket_comment · update_ticket_status (+ whoami)
                 verify token → TicketAccessPolicy → existing TicketService /
                 CommentService (state machine, validation)
                         ▼
               Application DB (SQLite tickets.db) – live tickets, comments, users
```

**Three stores, three purposes – never mixed:**

| Store | Holds | Never holds |
|---|---|---|
| Chroma vector store | Static, synthetic policies/FAQ/guides | Tickets, users, conversations |
| Application DB (`tickets.db`) | Live tickets, comments, users, statuses | Embeddings, chat history |
| Memory DB (`assistant_memory.db`) | What was *said*: messages, summaries, ticket ids mentioned | Authoritative ticket state (always re-fetched through MCP) |

## 3. Code map

```text
backend/app/
├── assistant/
│   ├── config.py          all settings (env vars), per-provider RAG thresholds
│   ├── graph.py           LangGraph workflow (guard/router/knowledge/tickets/confirm)
│   ├── service.py         one chat turn: memory → graph → persist → summarize
│   ├── llm.py             Gemini via LangChain behind a small AssistantLLM protocol
│   ├── prompts.py         system prompts (router, knowledge, agent, summary)
│   ├── guardrails.py      injection / secret-request detection, yes/no parsing
│   ├── mcp_client.py      MCP Streamable-HTTP client, ToolServiceUnavailableError
│   ├── auth_token.py      HMAC-signed short-lived identity tokens
│   ├── factory.py         wiring (singleton service)
│   ├── memory/store.py    separate SQLite memory DB, user-scoped
│   └── rag/
│       ├── chunking.py    heading/table-aware chunking + metadata
│       ├── embeddings.py  gemini | local | hash providers
│       └── vector_store.py Chroma: incremental ingest, search, section expansion
├── mcp_server/
│   ├── server.py          FastMCP server, tool annotations, token verification
│   ├── ticket_tools.py    authorized operations over existing services
│   └── __main__.py        `uv run python -m app.mcp_server`
├── services/ticket_access_policy.py   role-based rules (requester / agent / admin)
├── api/v1/endpoints/assistant.py      /chat, /sessions, /health, /ingest
└── schemas/assistant.py
frontend/src/pages/AssistantPage.tsx           chat page: conversations, status, composer
frontend/src/components/assistant/             ChatMessage (evidence rail), Composer, ConfirmCard,
                                               ContextPanel, EmptyState, MessageMarkdown,
                                               Provenance, SessionSidebar, StatusPill, TicketCard
frontend/src/utils/assistantLabels.ts          plain-language labels for docs, tools, errors
scripts/ingest_kb.py · seed_assistant_demo.py · run_assistant_eval.py
backend/tests/assistant/   77 tests (scenarios, RAG, authz, MCP over HTTP, API, resilience)
```

## 4. Requirement-by-requirement

### 4.1 LLM integration
- Gemini through `langchain-google-genai`; model and temperature from env (`GEMINI_MODEL`, default `gemini-3.5-flash-lite`, temperature 0.1 for consistency).
- Four focused prompts instead of one giant prompt (`prompts.py`): router (structured output → `RouteDecision` pydantic model), knowledge answerer, tool agent, summarizer. All share `BASE_RULES` (no invention, tools for live data, untrusted-data rule, no secrets).
- The graph depends on the `AssistantLLM` protocol, not on Gemini. Swapping provider = one new class. Tests use a scripted fake, so all tests are deterministic and need no API key.
- Timeouts and a single retry (`LLM_TIMEOUT_SECONDS`, `LLM_MAX_RETRIES`) so an outage is detected quickly; any provider error becomes `LLMUnavailableError`.

### 4.2 RAG
- **Ingestion** (`chunking.py`): Markdown split at headings; within a section each Markdown table is one block (header + rows stay together; if a table must be split, the header row is repeated); blocks are packed into ≤ 500-char chunks; each chunk is prefixed `Document: <title> > <section>` so it keeps its context alone.
- **Metadata**: `source`, `title`, `section`, `chunk_index`, `document_type` (policy/guide/faq/product/assistant_policy), `version`, `synthetic=True` — as recommended by the pack README.
- **Excluded**: the pack `README.md` and `10_rag_evaluation_questions.md`. The latter is the *evaluation set*; ingesting it would make questions retrieve themselves (data leakage) and it contains questions like "What is the administrator password?".
- **Embeddings**: `gemini-embedding-001` by default; `local` Sentence-Transformers (no API usage) or `hash` (offline, lexical; used by tests) by config. Each embedding model gets its own Chroma collection, so vectors from different models are never compared.
- **Incremental ingestion**: chunk ids contain a content hash; re-running ingest embeds only new/changed chunks and deletes stale ones → no wasted free-tier quota.
- **Retrieval**: cosine top-k (k=4) → drop chunks under a relevance threshold (`RAG_MIN_SCORE`, provider-specific default) → *section expansion* ("small-to-big"): match on small chunks, return the whole parent section, so the SLA table always arrives with its "consider impact, urgency…" guidance.
- **Grounded generation**: passages wrapped in `<document source="…">` tags; the model must cite `[source]` and must answer exactly `NOT_IN_KB` if the passages don't contain the answer.
- **Two-level abstention**: (1) nothing above threshold → abstain without calling the LLM; (2) the LLM says `NOT_IN_KB` → abstain. Sources shown in the UI are only the ones the answer cites.

### 4.3 MCP
- Real MCP server using the official Python SDK (`FastMCP`, Streamable HTTP transport, stateless JSON responses), runnable on its own and inspectable with the MCP Inspector (`npx @modelcontextprotocol/inspector` → `http://127.0.0.1:8001/mcp`).
- Tools: `get_ticket_details`, `search_tickets`, `create_ticket`, `add_ticket_comment`, `update_ticket_status` (+ `whoami`). Typed parameters (enums for status/priority, length limits) become JSON Schema that the LLM sees and the server validates.
- **Tool annotations**: read tools have `readOnlyHint=true`; the assistant derives "needs confirmation" from the server's own annotations, not from a hard-coded list in the prompt.
- The assistant **discovers** tools dynamically (`list_tools`) and converts the schemas to Gemini function declarations.
- Tools reuse the existing `TicketService` / `CommentService`, so the ticket state machine and validation rules of the REST API apply unchanged.

### 4.4 Authorization (enforced by the server, not the prompt)
- The LLM never chooses *who* it acts as. The backend resolves the user (`X-User-Id`, as in the base app), then mints an HMAC-SHA256 token `user_id.expiry.signature` (2-minute TTL, secret `MCP_AUTH_SECRET`). The MCP server verifies it on every call; tool arguments contain no identity at all.
- `TicketAccessPolicy` (pure, unit-tested):
  - **requester** – sees only tickets they created; may only *Cancel* (from Open/In Progress) or *Close* (from Resolved) their own tickets.
  - **agent** – tickets they created or are assigned to; any workflow transition on those.
  - **admin** – everything; still bound by the state machine.
- Search is filtered in SQL by the same policy, so another user's ticket can't even appear in results.
- "Not found" and "forbidden" return the same `TICKET_NOT_FOUND_OR_FORBIDDEN` → ticket ids can't be enumerated.
- Conversation sessions are also user-scoped: reading or posting into someone else's session is a 404.

### 4.5 Confirmation workflow
1. Agent calls a mutating tool → graph does **not** execute it.
2. `_propose` validates: fetches the ticket (authorization + current status), checks `allowed_status_transitions` for status changes, runs a **duplicate search** for creates.
3. A summary + "Reply yes / no" is shown and stored as the session's `pending_action` (UI shows Confirm / Cancel buttons).
4. Next turn: deterministic yes/no detection (no LLM needed) → execute via MCP or cancel. Anything else discards the pending action (it is passed as context so the user can amend it, e.g. "make it high priority").
5. Success is reported **only from the tool result** (ticket id, new status). Errors from the server are reported verbatim. If the MCP call fails during execution, the assistant says it cannot confirm the outcome and does **not** retry automatically (avoids duplicate tickets — KB doc 08).

### 4.6 Conversation memory
- Separate SQLite DB (`ASSISTANT_MEMORY_DATABASE_URL`) with `conversation_sessions` and `conversation_messages`. Each assistant message stores the ticket ids that tools returned.
- Prompt context = up to 3 previous sessions of the same user (summary or last user lines + timestamps + ticket ids) + current-session summary + last 8 messages verbatim + all ticket ids referenced.
- **Summarization**: when > 12 unsummarized messages, older ones are folded into a rolling summary by the LLM (prompt tells it to record statuses as "at that time", not as facts). If the LLM is down, summarization is skipped and retried later.
- Memory is treated as hints: the agent prompt requires re-fetching live state ("I contacted you yesterday about my refund" → memory gives `#1001`, `get_ticket_details` gives the current status).

### 4.7 Agentic workflow (LangGraph)
- Explicit state machine (see diagram) rather than a single free-running agent: the router decision, refusal and confirmation steps are visible, testable nodes.
- Routes: RAG only · MCP read · authorized MCP write (with confirmation) · clarify · combined (the ticket agent has a `search_knowledge_base` tool, e.g. "everyone gets a 500 – open a ticket" → look up priority policy → propose a *high*-priority ticket).
- Agent loop limited to `AGENT_MAX_STEPS=6` tool rounds.

### 4.8 Resilience
| Failure | Behaviour |
|---|---|
| LLM down / no key | Router falls back to keyword routing; knowledge questions get the top KB passages verbatim; "status of #N" is answered by calling MCP directly; everything else returns an honest "AI unavailable, nothing changed". UI shows *degraded mode*. |
| Vector store / embeddings down | "Knowledge base unavailable" — no ungrounded answer. |
| MCP server down | "Couldn't reach the ticket service… nothing was changed"; never a fabricated status. `/assistant/health` and the UI chips show it. |
| MCP down after the user confirmed | "Can't confirm whether it completed; not retried; please check first." Pending action cleared. |
| Malformed LLM output / unknown tool | Fallback route / tool error message returned to the model. |

## 5. User interface
Style: **friendly and colourful** (Intercom-like), applied to the whole app. Principle: every answer shows what it is based on.

- **Floating chat widget on every page** (`components/assistant/AssistantWidget.tsx`): a bottom-right launcher (orange dot when an action awaits your OK) with a one-time "Hi Dave!" teaser. It opens a compact panel with a gradient header (Flo, status, *New conversation*, *Expand*, *Open full page*, *Close*) and quick-reply chips. *Expand* docks a full-height panel on the right; *Open full page* goes to `/assistant` with the **same conversation**, because chat state lives in an app-level `AssistantProvider` (`src/assistant/`). Full screen on phones; Esc closes and returns focus to the launcher; hidden on the full page itself.
- **Flo**, the assistant: round blue-violet gradient avatar, warm copy ("Hi Dave!"), soft lavender-grey reply bubbles; the user's messages are gradient bubbles.
- **Evidence tags** on every reply, each a pastel colour: *From our help docs* (lavender), *Live ticket check* / *Done in the ticket system* (mint), *Needs your OK* (peach), *Blocked by the ticket system* / *Refused for safety* (rose), *Not in our docs* (slate), *Limited mode* (lemon). Logic in `utils/assistantEvidence.ts`. "How I got this" reveals the route, MCP tool calls with arguments, and retrieval scores.
- **Ticket cards** with live status; `#123` links to the ticket. **Confirmation card** (dashed peach, "Yes, go ahead / Cancel"); nothing changes until confirmed.
- **Layout**: conversations (Today / Yesterday / Earlier) | chat | context cards (*Your tickets*, policy-scoped via `GET /assistant/my-tickets`, click to ask; documents used; system status). The first screen has Flo's greeting, a centred composer and three pastel starter tiles.
- **Design system** (`frontend/src/theme/palette.ts`, `theme/index.ts`): brand blue `#3B5BFD` with a blue-to-violet gradient; pastel pairs lavender, mint, peach, sky, rose, lemon, slate; statuses Open = sky, In progress = peach, Resolved = mint, Closed = slate, Cancelled = rose. Font Montserrat; pill buttons; 14–28px radii; soft blue-tinted shadows.
- **Shell and pages**: tinted sidebar with a gradient logo and a pastel icon tile per nav item, white "lifted" active item, user card with export; pastel status tiles plus a distribution bar on the dashboard; quiet charts; segmented status filter and pastel pills on the ticket list.
- **Motion language** (`frontend/src/theme/motion.ts`: shared easings and keyframes): drifting aurora glows behind a frosted sidebar; a nav pill that glides to the active page; page fade-up on navigation; dashboard numbers count up, status-bar segments grow in, tiles cascade in and lift on hover; Flo replies slide in with a spring, the text streams in through a moving mask, and the evidence tag pops; a rainbow ring spins around Flo while thinking; a confetti burst celebrates a successful ticket change (new replies only, never history); the welcome Flo floats with orbiting sparkles; the confirm card's dashed outline marches (SVG stroke); the composer gets a flowing gradient ring on focus and the send arrow flies up; the widget launcher breathes and its header shimmers; buttons press in. Every effect is off under `prefers-reduced-motion`.
- Quality floor: responsive to phone width (drawers), keyboard focus states, `aria-live` transcript, reduced-motion support.

## 6. Security & prompt injection
- Deterministic guard before any LLM call refuses jailbreak patterns ("ignore all rules", "reveal system prompt", "developer mode", "act as admin") and secret requests (passwords, API keys, tokens).
- Retrieved documents, tool results and memory are wrapped in `<document>`, `<tool_result>`, `<memory>` tags and declared untrusted in every system prompt.
- The guard is **defence in depth only**: even a successful injection cannot widen access, because authorization lives in the MCP server and identity in a signed token.
- No secrets in the repo: `GEMINI_API_KEY` and `MCP_AUTH_SECRET` come from `backend/.env` (gitignored). Only the synthetic knowledge pack and synthetic tickets are ever sent to the LLM.

## 7. Testing & evaluation
`cd backend && uv run pytest` → 181 tests (104 existing + 77 new); `ruff`, `black --check`, `mypy --strict` clean. Frontend: `npm test` (57), `npm run lint`, `npm run build`.

| File | Covers |
|---|---|
| `tests/assistant/test_scenarios.py` | All 12 required scenarios end-to-end through the real graph, real RAG, real tool definitions/authorization/DB; LLM scripted |
| `test_resilience_and_memory.py` | LLM down (each node), retrieval down, clarify, out-of-scope, multi-step KB+tool, pending-action discard, summarization, summary failure, memory isolation between users |
| `test_rag.py` | Chunking (prefix, metadata, tables), exclusion of eval set, incremental ingest, retrieval for 7 eval questions, unanswerable questions below threshold |
| `test_authorization.py` | Role rules, search scoping, indistinguishable 404/403, state machine, validation, token tampering/expiry |
| `test_mcp_http.py` | Real MCP server over HTTP: tool discovery + annotations, identity from token, forged/missing token, schema validation, unreachable server |
| `test_assistant_api.py` | HTTP API: header validation, confirm round-trip, session privacy, health, admin-only ingest |

**Latest live result: 12/12 scenarios pass** with `gemini-3.5-flash-lite` + `gemini-embedding-001` (relevance threshold 0.62, calibrated on real scores: relevant chunks 0.67–0.76, unrelated questions ≤ 0.59). Issues found by live runs and fixed: a retired model default (`gemini-2.5-flash` → 404), a threshold that let unrelated passages through, inconsistent routing of "policy of another company" questions (router examples added), a single-keyword false-positive in duplicate detection (now needs 2 shared keywords), and transient rate-limit failures (3 retries with backoff).

**Live evaluation** with the real model: `uv run python ../scripts/run_assistant_eval.py` runs the 12 scenarios against Gemini + the MCP server and writes `artifacts/c2-assistant-eval-report.md` (transcripts, tools, sources, auto-checks).

## 8. Technology choices
| Choice | Why | Alternative considered |
|---|---|---|
| Gemini (AI Studio free tier) | Suggested by the brief, free, good tool calling | Any LangChain chat model – only `build_llm` changes |
| LangGraph | Explicit, testable state machine; conditional edges match the routing requirement | Single ReAct agent (less control over confirmation), hand-written if/else |
| LangChain only as model adapter | Uniform `bind_tools` / `with_structured_output`; RAG pipeline written directly so each step is visible | LangChain retrievers/chains (more magic, harder to explain) |
| Chroma (persistent) | Zero-ops local vector DB with metadata filters (used for section expansion) | FAISS (no metadata filtering built in) |
| `gemini-embedding-001` | Same key, strong retrieval quality | Local MiniLM (no quota, offline) – supported via `EMBEDDING_PROVIDER=local` |
| MCP Python SDK 1.x (`FastMCP`), Streamable HTTP | Official SDK; HTTP lets the server run as a separate process with headers for auth and makes "server down" demonstrable | stdio transport (no natural place for per-request identity); SDK 2.x (new, pinned `<2` for stability) |
| HMAC token instead of OAuth | Base app has no auth; keeps identity out of the LLM's reach with minimal moving parts | MCP OAuth 2.1 authorization flow (production) |
| Separate SQLite memory DB | Clear separation from live data; trivial to inspect/delete | Tables in tickets DB; Redis; LangGraph checkpointer |

## 9. Known limitations & next steps
- Identity is still the base app's `X-User-Id` header (documented accepted risk); production needs real authentication → OAuth 2.1 tokens forwarded to MCP.
- Ticket priorities in the app are `low/medium/high`, the policy uses P1–P4; mapping is P1/P2→high, P3→medium, P4→low.
- The app has no internal-notes field, so the "public vs internal" policy can be explained but not exercised.
- Relevance threshold is model-specific — tune with `scripts/ingest_kb.py --query …`, which prints scores.
- Keyword guardrails can be bypassed by paraphrase; they're a first line only. A classifier-based injection detector and output filtering would be the next layer.
- No streaming responses; no idempotency keys for `create_ticket` (timeouts are handled by not retrying and asking the user to check).
- Hash embeddings are lexical; use Gemini or local embeddings for real semantic retrieval.
- Next: streaming, LangGraph checkpointer for long-running flows, re-ranking, evaluation with an LLM-as-judge over a larger question set, RBAC tied to project membership.
