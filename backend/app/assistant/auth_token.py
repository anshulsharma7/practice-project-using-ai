"""Short-lived signed identity tokens between the assistant and the MCP server.

The base application has no real authentication (it trusts ``X-User-Id``).
The assistant backend resolves the user from the request, then mints a token
``<user_id>.<expiry>.<hmac>`` that it sends to the MCP server in the
``Authorization`` header. The MCP server verifies the signature and expiry and
uses *only* that identity for authorization. The LLM never sees the token and
cannot choose which user a tool call runs as.

In production this would be replaced by OAuth 2.1 / the MCP authorization
spec with the identity provider's access tokens.
"""

from __future__ import annotations

import hashlib
import hmac
import time


class InvalidTokenError(Exception):
    """Token is malformed, has a bad signature, or has expired."""


def _sign(payload: str, secret: str) -> str:
    return hmac.new(secret.encode(), payload.encode(), hashlib.sha256).hexdigest()


def create_token(user_id: int, secret: str, ttl_seconds: int = 120) -> str:
    """Return a signed token for ``user_id`` valid for ``ttl_seconds``."""
    expires_at = int(time.time()) + ttl_seconds
    payload = f"{user_id}.{expires_at}"
    return f"{payload}.{_sign(payload, secret)}"


def verify_token(token: str, secret: str, *, now: float | None = None) -> int:
    """Return the user id in a valid token or raise InvalidTokenError."""
    parts = token.split(".")
    if len(parts) != 3:
        raise InvalidTokenError("malformed token")
    user_part, expiry_part, signature = parts
    expected = _sign(f"{user_part}.{expiry_part}", secret)
    if not hmac.compare_digest(expected, signature):
        raise InvalidTokenError("bad signature")
    try:
        user_id = int(user_part)
        expires_at = int(expiry_part)
    except ValueError as exc:
        raise InvalidTokenError("malformed token") from exc
    if (now if now is not None else time.time()) > expires_at:
        raise InvalidTokenError("token expired")
    return user_id


if __name__ == "__main__":  # pragma: no cover - demo helper
    # Print a token for MCP Inspector:  uv run python -m app.assistant.auth_token 4
    import sys

    from app.assistant.config import get_assistant_settings

    settings = get_assistant_settings()
    print(
        create_token(
            int(sys.argv[1]) if len(sys.argv) > 1 else 1,
            settings.mcp_auth_secret.get_secret_value(),
            ttl_seconds=3600,
        )
    )
