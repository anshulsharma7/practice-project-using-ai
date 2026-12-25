# Support Ticket Management System

AI-assisted full-stack assessment project for creating, assigning, transitioning, commenting on, searching, and exporting support tickets.

> **Status:** Core implementation complete — ticket CRUD, enforced status state
> machine, comments, search/filter, and CSV export are implemented end to end
> with backend and frontend tests passing.
> Engineering foundation: [docs/project-foundation.md](./docs/project-foundation.md)

## Tech stack

| Layer | Stack |
|-------|--------|
| Backend | Python 3.13+, FastAPI, SQLAlchemy, Alembic, SQLite, UV |
| Frontend | React, TypeScript, Vite, Material UI, TanStack Query, Axios, React Router, React Hook Form, Zod |
| Tooling | Ruff, Black, MyPy, Pytest, ESLint, Prettier, Pre-commit, GitHub Actions |

Architecture details: [docs/architecture.md](./docs/architecture.md)

## Prerequisites

- Python 3.13+
- [UV](https://docs.astral.sh/uv/) package manager
- Node.js 20+ (LTS recommended)
- npm
- Git

## Repository structure

```text
new-project/
├── backend/          # FastAPI application (UV)
├── frontend/         # React + Vite SPA
├── data/             # Synthetic datasets (e.g. RAG knowledge pack)
├── docs/             # Planning & architecture (source of truth)
├── artifacts/        # Assessment artifacts
├── scripts/          # Bootstrap / seed / run helpers
├── .github/          # CI, PR & issue templates
└── .cursor/          # Cursor rules
```

Full tree: [docs/directory-structure.md](./docs/directory-structure.md)

## Synthetic RAG knowledge pack (C2 AI assistant)

Fictional support policies, FAQs, and guides for **Retrieval-Augmented Generation** when building an AI support assistant on this application.

| Resource | Path |
|----------|------|
| Knowledge pack (Markdown) | [data/support_assistant_rag_knowledge_base/](./data/support_assistant_rag_knowledge_base/) |
| Ingestion notes | [data/support_assistant_rag_knowledge_base/README.md](./data/support_assistant_rag_knowledge_base/README.md) |

Use these documents for **static** policy and how-to answers. Keep **live** tickets, comments, users, and statuses in the application database and retrieve them through authorized APIs or MCP tools—not by embedding the live database into a vector store. All content is synthetic; do not send client or company confidential data to public LLM APIs.

## C2 AI support assistant

An AI chat assistant (`/assistant` page, `/api/v1/assistant/*`) that answers
policy questions with **RAG**, reads and changes live tickets through an
**MCP server** with server-side authorization, asks for confirmation before
any change, remembers conversations and is orchestrated with **LangGraph**.

| Doc | |
|-----|---|
| Design, decisions, limitations | [docs/c2-ai-assistant.md](./docs/c2-ai-assistant.md) |
| Demo script (12 scenarios) | [docs/c2-demo-script.md](./docs/c2-demo-script.md) |
| Review / viva prep | [docs/c2-interview-prep.md](./docs/c2-interview-prep.md) |

```bash
cd backend
cp .env.example .env        # set GEMINI_API_KEY (free: https://aistudio.google.com/apikey) + MCP_AUTH_SECRET
uv sync --group dev
uv run alembic upgrade head
uv run python ../scripts/seed_db.py
uv run python ../scripts/check_gemini.py                   # verify key + model
uv run python ../scripts/seed_assistant_demo.py --memory   # demo customers + tickets
uv run python ../scripts/ingest_kb.py                      # embed the knowledge pack (incremental)

uv run python -m app.mcp_server                            # terminal 1: MCP tools on :8001
uv run uvicorn app.main:app --reload                       # terminal 2: API on :8000
cd ../frontend && npm install && npm run dev               # terminal 3: http://localhost:5173/assistant
```

Before a demo, `uv run python ../scripts/seed_assistant_demo.py --reset` restores
the demo tickets and re-creates the "yesterday" conversation.

Behind an HTTPS-inspecting corporate proxy, set
`SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt` before starting the backend
(`scripts/run_dev.sh` does this automatically), otherwise Gemini calls fail with
`CERTIFICATE_VERIFY_FAILED` and the assistant falls back to degraded mode.

Without a Gemini key the assistant runs in a clearly labelled degraded mode;
`EMBEDDING_PROVIDER=hash` gives fully offline retrieval. Live evaluation of
all scenarios: `uv run python ../scripts/run_assistant_eval.py`.

## Quick start

```bash
git clone <repo-url>
cd new-project
./scripts/bootstrap.sh
```

### Backend

```bash
cd backend
uv sync --group dev
cp .env.example .env
uv run alembic upgrade head            # create the SQLite schema
uv run python ../scripts/seed_db.py    # seed 3 demo users + ~1000 synthetic tickets
uv run uvicorn app.main:app --reload
```

- API docs: http://localhost:8000/docs
- Health: http://localhost:8000/health

> Data persists in `backend/data/tickets.db`. Re-running the seed script is
> idempotent (users upsert by email; tickets only load when the table is empty).
> To replace ticket data with a fresh ~1000-row synthetic set spanning ~5 years:
>
> ```bash
> uv run python ../scripts/seed_db.py --force
> ```

Useful UV commands:

```bash
uv sync --group dev          # install runtime + dev deps
uv run ruff check app tests  # lint
uv run black app tests       # format
uv run mypy app              # typecheck
uv run pytest                # tests
uv run alembic upgrade head  # migrations (after models exist)
```

### Frontend

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

- App: http://localhost:5173

Useful npm commands:

```bash
npm run dev           # Vite dev server
npm run lint          # ESLint
npm run format        # Prettier write
npm run format:check  # Prettier check
npm run build         # production build
```

### Both servers

```bash
./scripts/run_dev.sh
```

## Environment variables

### Backend (`backend/.env`)

| Variable | Description | Example |
|----------|-------------|---------|
| `DATABASE_URL` | SQLAlchemy URL | `sqlite:///./data/tickets.db` |
| `CORS_ORIGINS` | Allowed origins (CSV) | `http://localhost:5173` |
| `APP_NAME` | OpenAPI title | `Support Ticket API` |
| `APP_ENV` | `development` \| `production` \| `test` | `development` |
| `LOG_LEVEL` | Logging level | `INFO` |
| `API_V1_PREFIX` | API mount prefix | `/api/v1` |
| `GEMINI_API_KEY` | Gemini key for the assistant (never commit) | – |
| `GEMINI_MODEL` | Chat model | `gemini-3.5-flash-lite` |
| `EMBEDDING_PROVIDER` | `gemini` \| `local` \| `hash` | `gemini` |
| `MCP_SERVER_URL` | Assistant → MCP server | `http://127.0.0.1:8001/mcp` |
| `MCP_AUTH_SECRET` | Signs assistant→MCP identity tokens | long random string |
| `ASSISTANT_MEMORY_DATABASE_URL` | Conversation memory DB | `sqlite:///./data/assistant_memory.db` |

### Frontend (`frontend/.env`)

| Variable | Description | Example |
|----------|-------------|---------|
| `VITE_API_URL` | Backend API base | `http://localhost:8000/api/v1` |
| `VITE_DEFAULT_USER_ID` | Demo user for `X-User-Id` | `1` |

Root `.env.example` points at the package-specific examples.

## Development workflow

1. Create a branch: `cursor/<short-description>`
2. Install hooks once: `cd backend && uv run pre-commit install` (from repo root: `uv run --directory backend pre-commit install`)
3. Implement behind thin API / service layers — see Cursor rules under `.cursor/rules/`
4. Run lint, types, and tests before opening a PR
5. Open a PR using the template in `.github/PULL_REQUEST_TEMPLATE.md`

Git conventions: [docs/git-workflow.md](./docs/git-workflow.md)

## Tests

```bash
# Backend — unit + integration (state machine, CRUD, comments, search, export)
cd backend && uv run pytest

# Frontend — Vitest component/unit tests, then lint + production build
cd frontend && npm test && npm run lint && npm run build
```

## Documentation

| Resource | Path |
|----------|------|
| Docs index | [docs/README.md](./docs/README.md) |
| Implementation plan | [docs/implementation-plan.md](./docs/implementation-plan.md) |
| API contract | [docs/api-contract.md](./docs/api-contract.md) |
| Acceptance criteria | [docs/acceptance-criteria.md](./docs/acceptance-criteria.md) |
| RAG knowledge pack | [data/support_assistant_rag_knowledge_base/README.md](./data/support_assistant_rag_knowledge_base/README.md) |

## Known limitations (assessment scope)

- No authentication in core; the active user is supplied via the `X-User-Id`
  header (defaulted in the frontend). Impersonation is possible by design and
  documented as accepted risk.
- SQLite is used for local development; single-writer concurrency limits apply.
- API timestamps are serialized without an explicit UTC offset (naive ISO 8601)
  because SQLite stores naive datetimes; values are UTC by convention.
- CSV export returns the caller's own tickets (`created_by = X-User-Id`) and does
  not include a comments column (one row per ticket), per the API contract.

See [docs/security.md](./docs/security.md).
