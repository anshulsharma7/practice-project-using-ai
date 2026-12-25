#!/usr/bin/env bash
# Start MCP tool server, backend and frontend dev servers.
# Override ports with BACKEND_PORT / MCP_PORT if they are already in use.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

cleanup() {
  trap - EXIT INT TERM
  [ -n "${MCP_PID:-}" ] && kill "$MCP_PID" 2>/dev/null || true
  [ -n "${BACKEND_PID:-}" ] && kill "$BACKEND_PID" 2>/dev/null || true
  [ -n "${FRONTEND_PID:-}" ] && kill "$FRONTEND_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

# Behind an HTTPS-inspecting proxy, Python's async HTTP client must trust the
# system CA store to reach the Gemini API (harmless elsewhere).
if [ -z "${SSL_CERT_FILE:-}" ] && [ -f /etc/ssl/certs/ca-certificates.crt ]; then
  export SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt
fi

BACKEND_PORT="${BACKEND_PORT:-8000}"
MCP_PORT="${MCP_PORT:-8001}"
export MCP_PORT MCP_SERVER_URL="http://127.0.0.1:${MCP_PORT}/mcp"

echo "==> Starting MCP ticket-tool server on :${MCP_PORT}"
(cd backend && uv run python -m app.mcp_server) &
MCP_PID=$!

echo "==> Starting backend on :${BACKEND_PORT}"
(cd backend && uv run uvicorn app.main:app --reload --host 0.0.0.0 --port "$BACKEND_PORT") &
BACKEND_PID=$!

echo "==> Starting frontend on :5173"
(cd frontend && VITE_API_URL="http://localhost:${BACKEND_PORT}/api/v1" npm run dev) &
FRONTEND_PID=$!

wait
