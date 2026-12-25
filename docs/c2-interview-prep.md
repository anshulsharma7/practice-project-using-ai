# C2 – Review / viva preparation

Short answers to questions reviewers are likely to ask. Each points at the code.

## Concepts

**RAG vs MCP vs memory vs agent – what is the difference?**
- *RAG* = read-only retrieval of **static knowledge** (policies) to ground an answer. `app/assistant/rag/`.
- *MCP* = a standard protocol to expose **application actions/live data** as tools the model can call; executed by our server with our auth. `app/mcp_server/`.
- *Memory* = what was **said** in conversations (context, follow-ups); never the source of truth for live state. `app/assistant/memory/`.
- *Agent workflow* = the **decision logic** that picks which of these to use and in which order. `app/assistant/graph.py`.

**Why not put tickets in the vector store?** They change constantly (stale embeddings), they need per-user authorization (a vector store would leak across users), and they are structured – exact lookups beat similarity search.

**How do you prevent hallucination?**
Grounding (passages only, citations), relevance threshold, explicit `NOT_IN_KB` abstention, low temperature, success messages generated from tool results not by the model, and "never invent ids/statuses" in every prompt. Tests: `test_s07_*`.

**What happens when retrieval returns irrelevant chunks?** Chunks below `RAG_MIN_SCORE` are dropped; if none remain we abstain without calling the LLM. If marginal chunks pass but don't answer the question, the model returns `NOT_IN_KB`.

**Why chunk by headings / keep tables whole?** The docs are short structured pages; splitting a table from its header makes rows meaningless. Each chunk also carries "Document: X > Section" so it is self-describing. Section expansion returns the whole section so a matched row comes with its surrounding guidance.

**Why exclude `10_rag_evaluation_questions.md`?** It is the test set. Ingesting it is data leakage: questions would retrieve themselves and inflate retrieval quality.

## Security

**How is authorization enforced "by the server, not the prompt"?** The MCP server resolves the user from a signed token in the HTTP `Authorization` header (`auth_token.py`) and checks `TicketAccessPolicy` in every tool (`ticket_tools.py`). Tool arguments carry no user id, so the LLM cannot change who it acts as. `test_s08_*`, `test_mcp_http.py::test_forged_token_is_rejected`.

**Why an HMAC token and not just pass `user_id`?** If the MCP server trusted a plain id, anyone (or any compromised client) could impersonate others. The token is signed with a server secret and expires in 2 minutes. In production: OAuth 2.1 per the MCP authorization spec.

**Why the same error for "not found" and "forbidden"?** So a user can't probe which ticket ids exist.

**How do you handle prompt injection?** Three layers: (1) deterministic guard refuses obvious jailbreak/secret requests before any LLM call; (2) retrieved docs, tool results and memory are wrapped in tags and declared untrusted data in the system prompt; (3) – the one that really matters – authorization and confirmation are enforced in code, so even a fully compromised model can't access other users' data or mutate without the user's yes.

**Could the LLM create a ticket without confirmation?** No. Any tool whose MCP annotation is not `readOnlyHint=true` is intercepted in `_agent_loop` and turned into a pending action; execution happens only in the `execute_pending` node, which is reached only when the *user's* message matches yes.

## Design decisions

**Why LangGraph?** The requirement is explicitly about routing between RAG / tools / mutation / clarification / multi-step. A graph makes those decisions explicit nodes and edges (easy to test and explain) while still allowing an LLM tool loop inside the `tickets` node.

**Why a router *and* a tool agent instead of one agent?** The router keeps policy questions on the cheap, grounded RAG path and lets us add deterministic nodes (refuse, confirm) around the agent. The tool agent still handles multi-step work (e.g. KB lookup + create ticket).

**Why Streamable HTTP for MCP instead of stdio?** Separate process (real client/server boundary), HTTP headers carry identity, multiple clients (MCP Inspector) can connect, and "server unavailable" is a realistic failure to demonstrate.

**Why pin `mcp<2`?** 2.x renamed core APIs and targets a new protocol revision; 1.x (`FastMCP`) is the stable, widely documented line.

**Why Chroma?** Local, persistent, metadata filtering (needed for section expansion), no server to run. FAISS would need a separate metadata store.

**Why separate memory DB?** Enforces the "keep memory separate from KB and live records" requirement physically; easy to wipe; no migration of the app schema.

**How does summarization work and why?** When a session has > 12 unsummarized messages, older ones are folded into a rolling LLM summary; the last 8 stay verbatim. It bounds prompt size (context-window limits) while keeping ticket ids. If the LLM is down it's skipped and retried later.

**How does "I contacted you yesterday" work?** New session → `build_context` adds the user's previous sessions with timestamps and ticket ids → the agent sees `#1001` → it calls `get_ticket_details(1001)` for fresh data. Memory is a hint, MCP is the truth.

**Model choice?** `gemini-3.5-flash-lite`: free tier, fast, reliable function calling and structured output; temperature 0.1 for consistent routing. Configurable via `GEMINI_MODEL`.

## Failure handling

| Question | Answer |
|---|---|
| LLM is down? | Keyword router; KB passages returned verbatim; direct ticket lookup for "#N status"; otherwise honest error. `test_llm_down_*` |
| MCP down? | Fixed message, nothing fabricated; health endpoint shows it. `test_s10_*` |
| MCP times out after a confirmed create? | Don't retry (could duplicate); tell user it's unconfirmed and to check. KB doc 08 rule. |
| Gemini returns malformed structured output? | Caught → keyword route. |
| Free-tier rate limit (429)? | Surfaces as `LLMUnavailableError` → degraded path. Ingestion is incremental to save quota. |

## Limitations to state honestly
`X-User-Id` demo identity; keyword guard can be paraphrased around; priority scale mismatch (P1–P4 vs low/medium/high); no internal notes in the data model; threshold must be tuned per embedding model; no streaming.

## Numbers to remember
- 9 documents ingested → 19 chunks (500 chars max), top-k 4.
- 6 MCP tools (3 read, 3 write).
- 181 backend tests (77 new), 57 frontend tests.
- Memory: last 8 messages verbatim, summarize after 12, 3 prior sessions.

## UI / UX decisions
**Why the evidence rail?** The core risk of an AI assistant is unearned trust. Marking every reply with what it is based on (policy document, live ticket check, refusal, blocked access, pending confirmation) makes grounding visible, and doubles as a demo of RAG vs MCP vs guardrails.
**Why a context panel?** Users don't remember ticket numbers; showing their live tickets (scoped by the same server-side policy) turns "which ticket?" into one click.
**Why confirmation as a card, not a typed "yes"?** It makes the consequential step explicit and hard to trigger by accident; typed yes/no still works for API clients.
