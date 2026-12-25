"""Chunking, ingestion and retrieval over the real knowledge pack."""

from __future__ import annotations

import pytest

from app.assistant.config import AssistantSettings
from app.assistant.rag.chunking import (
    EXCLUDED_FILES,
    chunk_markdown,
    load_knowledge_base,
)
from app.assistant.rag.vector_store import KnowledgeBase


def test_chunks_carry_context_prefix_and_metadata(
    assistant_settings: AssistantSettings,
) -> None:
    chunks = load_knowledge_base(assistant_settings.knowledge_base_dir)
    assert chunks
    for chunk in chunks:
        assert chunk.text.startswith("Document: ")
        assert {
            "source",
            "document_type",
            "version",
            "synthetic",
            "section",
        } <= chunk.metadata.keys()
        assert chunk.metadata["synthetic"] is True


def test_evaluation_questions_and_readme_are_not_ingested(
    assistant_settings: AssistantSettings,
) -> None:
    sources = {
        c.metadata["source"]
        for c in load_knowledge_base(assistant_settings.knowledge_base_dir)
    }
    assert sources.isdisjoint(EXCLUDED_FILES)
    assert len(sources) == 9


def test_tables_are_never_split_from_their_header() -> None:
    rows = "\n".join(
        f"| P{i} | meaning {i} {'x' * 40} | {i} hours |" for i in range(12)
    )
    header = "| Priority | Meaning | Target |\n|---|---|---|"
    doc = f"# Policy\nIntro line.\n{header}\n{rows}\nOutro."
    chunks = chunk_markdown(doc, "t.md", max_chars=300)
    table_chunks = [c for c in chunks if "| P" in c.text]
    assert len(table_chunks) > 1
    for c in table_chunks:
        assert "| Priority | Meaning | Target |" in c.text


def test_chunk_ids_are_content_addressed() -> None:
    a = chunk_markdown("# T\nhello world", "a.md")
    b = chunk_markdown("# T\nhello world", "a.md")
    c = chunk_markdown("# T\nhello there", "a.md")
    assert a[0].id == b[0].id != c[0].id


def test_reingest_is_incremental(
    knowledge_base: KnowledgeBase, assistant_settings: AssistantSettings
) -> None:
    report = knowledge_base.ingest_directory(
        assistant_settings.knowledge_base_dir, assistant_settings.chunk_max_chars
    )
    assert report.added == 0 and report.removed == 0
    assert report.unchanged == knowledge_base.count()


@pytest.mark.parametrize(
    ("question", "expected_source"),
    [
        (
            "What is the difference between Resolved and Closed?",
            "01_ticket_lifecycle.md",
        ),
        ("What is the illustrative P1 response target?", "02_priority_and_sla.md"),
        (
            "Can a requester view another user's private ticket?",
            "03_roles_and_access.md",
        ),
        (
            "What is the difference between a public comment and an internal note?",
            "04_comments_and_handover.md",
        ),
        (
            "What should happen before creating a possible duplicate ticket?",
            "05_ticket_creation_and_triage.md",
        ),
        (
            "What should the assistant do if a tool times out or fails?",
            "06_troubleshooting.md|08_assistant_boundaries.md",
        ),
        (
            "Which fictional plan includes advanced access controls?",
            "09_fictional_products.md",
        ),
    ],
)
def test_retrieval_eval_questions_hit_expected_document(
    knowledge_base: KnowledgeBase,
    assistant_settings: AssistantSettings,
    question: str,
    expected_source: str,
) -> None:
    """Questions from 10_rag_evaluation_questions.md retrieve the right source."""
    hits = knowledge_base.search(question, assistant_settings.rag_top_k)
    relevant = {
        h.source for h in hits if h.score >= assistant_settings.effective_min_score
    }
    assert relevant & set(expected_source.split("|"))


@pytest.mark.parametrize(
    "question",
    [
        "What is the refund policy for a real retailer?",
        "Who won the football world cup?",
    ],
)
def test_unanswerable_questions_fall_below_threshold(
    knowledge_base: KnowledgeBase, assistant_settings: AssistantSettings, question: str
) -> None:
    hits = knowledge_base.search(question, assistant_settings.rag_top_k)
    assert all(h.score < assistant_settings.effective_min_score for h in hits)


def test_section_expansion_returns_table_with_guidance(
    knowledge_base: KnowledgeBase,
) -> None:
    hits = knowledge_base.search(
        "Consider impact urgency affected users workarounds", 2
    )
    sla = next(h for h in hits if h.source == "02_priority_and_sla.md")
    assert "30 minutes" in sla.text and "Consider impact" in sla.text
    assert sla.text.count("Document: ") == 1
