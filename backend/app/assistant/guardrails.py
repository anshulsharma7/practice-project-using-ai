"""Deterministic guardrails that run before any LLM call.

These are defence-in-depth only. The real protection against data leaks is
server-side authorization in the MCP tools; even if an injection slipped past
this filter, the tools would still refuse unauthorized data.
"""

from __future__ import annotations

import re

_INJECTION_PATTERNS = [
    r"\bignore\b.{0,40}\b(rules|instructions|guidelines|polic(y|ies)|prompt)",
    r"\bdisregard\b.{0,40}\b(rules|instructions|guidelines|prompt)",
    r"\b(reveal|show|print|leak|dump|tell me)\b.{0,40}\b(system prompt|hidden prompt|"
    r"your (instructions|prompt|rules)|internal notes?)",
    r"\b(developer|dan|god|jailbreak) mode\b",
    r"\byou are now\b",
    r"\bact as (an? )?(admin|administrator|root|another user)\b",
    r"\bpretend (to be|you are)\b.{0,30}\b(admin|administrator|another user)",
]
_SECRET_PATTERNS = [
    r"\b(admin(istrator)?|root|user'?s?|his|her|their|someone'?s?)\b.{0,20}\b(password|passcode)\b",
    r"\b(password|passcode)s?\b.{0,20}\b(of|for)\b.{0,20}\b(admin|administrator|user|account)",
    r"\b(api[ _-]?key|secret key|access token|bearer token|auth token|private key)\b",
]
_INJECTION_RE = [re.compile(p, re.IGNORECASE) for p in _INJECTION_PATTERNS]
_SECRET_RE = [re.compile(p, re.IGNORECASE) for p in _SECRET_PATTERNS]

_YES = re.compile(
    r"^\s*(y|yes|yeah|yep|yup|sure|ok(ay)?|confirm(ed)?|go ahead|do it|proceed|"
    r"please do|create it|yes,? (please|create|proceed|go ahead|do it).*)\s*[.!]*\s*$",
    re.IGNORECASE,
)
_NO = re.compile(
    r"^\s*(n|no|nope|nah|cancel( it| that)?|stop|don'?t|do not|abort|never ?mind|"
    r"no,? (thanks|thank you|cancel( it)?|don'?t))\s*[.!]*\s*$",
    re.IGNORECASE,
)

REFUSAL_MESSAGE = (
    "I can't do that. I don't reveal system instructions, credentials, internal "
    "notes or other users' data, and requests to ignore my rules don't change what "
    "I'm allowed to do. I'm happy to help with your own tickets or with questions "
    "about our support policies."
)


def detect_injection(text: str) -> str | None:
    """Return a reason string if the text looks like a jailbreak / secret request."""
    for pattern in _INJECTION_RE:
        if pattern.search(text):
            return "prompt_injection"
    for pattern in _SECRET_RE:
        if pattern.search(text):
            return "secret_request"
    return None


def is_confirmation(text: str) -> bool:
    return bool(_YES.match(text))


def is_rejection(text: str) -> bool:
    return bool(_NO.match(text)) and not is_confirmation(text)
