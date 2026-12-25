#!/usr/bin/env python3
"""Seed deterministic demo data for the C2 AI assistant scenarios.

Adds two *requester* (customer) users with a few curated tickets, plus an
optional "yesterday" conversation in assistant memory for the refund
follow-up scenario. Safe to re-run (idempotent by email / ticket title).

    cd backend
    uv run python ../scripts/seed_assistant_demo.py            # users + tickets
    uv run python ../scripts/seed_assistant_demo.py --memory   # + prior chat
    uv run python ../scripts/seed_assistant_demo.py --reset    # clean demo state

--reset (run before a demo): restores the demo tickets' statuses, removes
tickets/comments the demo customers created afterwards, clears the demo
customers' assistant conversations and re-seeds the "yesterday" chat.
"""

from __future__ import annotations

import argparse
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select

from app.assistant.config import get_assistant_settings
from app.assistant.memory.store import (
    ConversationMessage,
    ConversationSession,
    MemoryStore,
)
from app.db.session import SessionLocal
from app.models.comment import Comment
from app.models.ticket import Ticket
from app.models.user import User

DEMO_USERS = [
    {"name": "Dave Customer", "email": "dave@example.com", "role": "requester"},
    {"name": "Erin Customer", "email": "erin@example.com", "role": "requester"},
]

# (owner email, title, description, priority, status, days ago, comments)
DEMO_TICKETS = [
    (
        "dave@example.com",
        "Refund not received for duplicate charge",
        "I was charged twice for my TaskFlow Team subscription on the same day. "
        "I requested a refund for the duplicate charge but have not received it.",
        "medium",
        "In Progress",
        2,
        [
            "Finance is reviewing the duplicate charge. "
            "Expect an update within 2 business days."
        ],
    ),
    (
        "dave@example.com",
        "Login fails with 'session expired' error on mobile",
        "Since the last update the mobile app shows 'session expired' immediately "
        "after login. Web login works.",
        "medium",
        "Open",
        6,
        [],
    ),
    (
        "dave@example.com",
        "Invoice PDF shows wrong totals",
        "The invoice PDF for November shows a total that does not match the order.",
        "low",
        "Resolved",
        20,
        ["Fixed in the latest release - totals are recalculated. Please confirm."],
    ),
    (
        "erin@example.com",
        "Cannot upload attachment to ticket",
        "Uploading a 2 MB PNG to a ticket fails with 'upload error'.",
        "low",
        "Open",
        3,
        [],
    ),
]


def upsert_users(session) -> dict[str, User]:  # type: ignore[no-untyped-def]
    users: dict[str, User] = {}
    for payload in DEMO_USERS:
        user = session.scalar(select(User).where(User.email == payload["email"]))
        if user is None:
            user = User(**payload)
            session.add(user)
            session.flush()
        users[payload["email"]] = user
    return users


def seed_tickets(session, users: dict[str, User]) -> dict[str, Ticket]:  # type: ignore[no-untyped-def]
    agent = session.scalar(select(User).where(User.role == "agent").order_by(User.id))
    now = datetime.now(UTC)
    created: dict[str, Ticket] = {}
    for email, title, description, priority, status, days_ago, comments in DEMO_TICKETS:
        owner = users[email]
        ticket = session.scalar(
            select(Ticket).where(Ticket.title == title, Ticket.created_by == owner.id)
        )
        if ticket is None:
            when = now - timedelta(days=days_ago)
            ticket = Ticket(
                title=title,
                description=description,
                priority=priority,
                status=status,
                created_by=owner.id,
                assigned_to=agent.id if agent and status != "Open" else None,
                created_at=when,
                updated_at=when + timedelta(hours=5),
            )
            session.add(ticket)
            session.flush()
            for text in comments:
                session.add(
                    Comment(
                        ticket_id=ticket.id,
                        message=text,
                        created_by=agent.id if agent else owner.id,
                        created_at=when + timedelta(hours=4),
                    )
                )
        created[title] = ticket
    return created


def seed_memory(user: User, refund_ticket: Ticket) -> None:
    store = MemoryStore(get_assistant_settings().memory_database_url)
    yesterday = datetime.now(UTC) - timedelta(days=1)
    session_id = f"demo-refund-{user.id}"
    with store._sessions() as db:  # noqa: SLF001 - demo seeding helper
        if db.get(ConversationSession, session_id) is not None:
            return
        db.add(
            ConversationSession(
                id=session_id,
                user_id=user.id,
                title="Refund for duplicate charge",
                created_at=yesterday,
                updated_at=yesterday,
            )
        )
        db.flush()
        db.add_all(
            [
                ConversationMessage(
                    session_id=session_id,
                    role="user",
                    content="I was charged twice and asked for a refund of the "
                    "duplicate charge. "
                    "Can you check my refund ticket?",
                    created_at=yesterday,
                ),
                ConversationMessage(
                    session_id=session_id,
                    role="assistant",
                    content=f"I found ticket #{refund_ticket.id} "
                    f'"{refund_ticket.title}". Its status at that time was '
                    "In Progress and Finance was reviewing it.",
                    route="tickets",
                    ticket_ids=f"[{refund_ticket.id}]",
                    created_at=yesterday + timedelta(minutes=1),
                ),
            ]
        )
        db.commit()


def reset_demo(session, users: dict[str, User]) -> None:  # type: ignore[no-untyped-def]
    """Put the demo customers' data back to the freshly seeded state."""
    seeded = {(row[0], row[1]): row[4] for row in DEMO_TICKETS}
    seeded_comments = {text for *_, comments in DEMO_TICKETS for text in comments}
    ids = [u.id for u in users.values()]
    owned = select(Ticket).where(Ticket.created_by.in_(ids))
    for ticket in session.scalars(owned).all():
        owner = next(e for e, u in users.items() if u.id == ticket.created_by)
        if (owner, ticket.title) in seeded:
            ticket.status = seeded[(owner, ticket.title)]
            for comment in list(ticket.comments):
                if comment.message not in seeded_comments:
                    session.delete(comment)
        else:
            session.delete(ticket)
    session.flush()

    store = MemoryStore(get_assistant_settings().memory_database_url)
    with store._sessions() as db:  # noqa: SLF001 - demo seeding helper
        sessions = db.scalars(
            select(ConversationSession.id).where(ConversationSession.user_id.in_(ids))
        ).all()
        db.execute(
            delete(ConversationMessage).where(
                ConversationMessage.session_id.in_(sessions)
            )
        )
        db.execute(
            delete(ConversationSession).where(ConversationSession.id.in_(sessions))
        )
        db.commit()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--memory", action="store_true", help="also seed a prior chat")
    parser.add_argument("--reset", action="store_true", help="restore clean demo state")
    args = parser.parse_args()
    if args.reset:
        args.memory = True
    with SessionLocal() as session:
        users = upsert_users(session)
        if args.reset:
            reset_demo(session, users)
            print("demo data reset")
        tickets = seed_tickets(session, users)
        session.commit()
        for email, user in users.items():
            print(f"user id={user.id} {user.name} <{email}> role={user.role}")
        for title, t in tickets.items():
            print(f"ticket #{t.id} owner={t.created_by} status={t.status} {title}")
        if args.memory:
            dave = users["dave@example.com"]
            seed_memory(dave, tickets["Refund not received for duplicate charge"])
            print(f"seeded 'yesterday' refund conversation for user {dave.id}")


if __name__ == "__main__":
    main()
