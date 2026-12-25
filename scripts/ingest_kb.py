#!/usr/bin/env python3
"""Ingest the synthetic RAG knowledge pack into the vector store.

    cd backend && uv run python ../scripts/ingest_kb.py [--query "SLA policy"]

Incremental: only new/changed chunks are embedded (content-hash ids), so
re-running does not spend embedding quota again.
"""

from __future__ import annotations

import argparse

from app.assistant.config import get_assistant_settings
from app.assistant.rag.chunking import load_knowledge_base
from app.assistant.rag.embeddings import build_embedder
from app.assistant.rag.vector_store import KnowledgeBase


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--query", action="append", default=[], help="test query to run after ingest"
    )
    parser.add_argument("--show-chunks", action="store_true")
    args = parser.parse_args()

    settings = get_assistant_settings()
    chunks = load_knowledge_base(settings.knowledge_base_dir, settings.chunk_max_chars)
    if args.show_chunks:
        for c in chunks:
            print(f"--- {c.id} {c.metadata}\n{c.text}\n")

    kb = KnowledgeBase(
        settings.vector_store_dir, settings.vector_collection, build_embedder(settings)
    )
    report = kb.ingest(chunks)
    print(
        f"Ingested {report.total_chunks} chunks with {report.embedding_model}: "
        f"added={report.added} removed={report.removed} unchanged={report.unchanged}"
    )
    print(f"Relevance threshold (RAG_MIN_SCORE): {settings.effective_min_score}")
    for query in args.query:
        print(f"\nQ: {query}")
        for hit in kb.search(query, settings.rag_top_k):
            flag = "OK " if hit.score >= settings.effective_min_score else "low"
            print(f"  [{flag}] {hit.score:.3f}  {hit.source} > {hit.section}")


if __name__ == "__main__":
    main()
