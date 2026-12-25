"""Chroma-backed knowledge base: incremental ingestion and similarity search."""

from __future__ import annotations

import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import chromadb
from chromadb.config import Settings as ChromaSettings

from app.assistant.rag.chunking import Chunk, load_knowledge_base
from app.assistant.rag.embeddings import Embedder

logger = logging.getLogger(__name__)


class RetrievalUnavailableError(Exception):
    """The vector store or embedding service failed."""


@dataclass
class RetrievedChunk:
    id: str
    text: str
    source: str
    section: str
    score: float  # cosine similarity in [-1, 1]


@dataclass
class IngestReport:
    total_chunks: int
    added: int
    removed: int
    unchanged: int
    embedding_model: str


class KnowledgeBase:
    """Persistent Chroma collection holding embedded knowledge-pack chunks."""

    def __init__(self, persist_dir: Path, collection: str, embedder: Embedder) -> None:
        persist_dir.mkdir(parents=True, exist_ok=True)
        self._client = chromadb.PersistentClient(
            path=str(persist_dir),
            settings=ChromaSettings(anonymized_telemetry=False),
        )
        self._embedder = embedder
        # One collection per embedding model: vectors from different models
        # are not comparable, so switching provider never mixes them.
        safe_model = "".join(c if c.isalnum() else "_" for c in embedder.name)[:40]
        self._collection = self._client.get_or_create_collection(
            name=f"{collection}_{safe_model}",
            metadata={"hnsw:space": "cosine", "embedding_model": embedder.name},
            embedding_function=None,
        )

    @property
    def embedding_model(self) -> str:
        return self._embedder.name

    def count(self) -> int:
        return int(self._collection.count())

    def ingest(self, chunks: list[Chunk]) -> IngestReport:
        """Upsert new/changed chunks and delete stale ones.

        Chunk ids contain a content hash, so unchanged chunks are skipped and
        re-running ingestion does not spend embedding quota again.
        """
        existing = set(self._collection.get(include=[])["ids"])
        wanted = {c.id: c for c in chunks}
        to_add = [c for cid, c in wanted.items() if cid not in existing]
        to_remove = sorted(existing - wanted.keys())
        if to_remove:
            self._collection.delete(ids=to_remove)
        if to_add:
            vectors = self._embedder.embed_documents([c.text for c in to_add])
            self._collection.add(
                ids=[c.id for c in to_add],
                documents=[c.text for c in to_add],
                embeddings=vectors,  # type: ignore[arg-type]
                metadatas=[c.metadata for c in to_add],
            )
        report = IngestReport(
            total_chunks=len(wanted),
            added=len(to_add),
            removed=len(to_remove),
            unchanged=len(wanted) - len(to_add),
            embedding_model=self._embedder.name,
        )
        logger.info("kb_ingest %s", report)
        return report

    def ingest_directory(self, directory: Path, max_chars: int) -> IngestReport:
        return self.ingest(load_knowledge_base(directory, max_chars))

    def search(
        self, query: str, k: int = 4, *, expand_sections: bool = True
    ) -> list[RetrievedChunk]:
        """Return the top-k matches by cosine similarity (highest first).

        With ``expand_sections`` ("small-to-big" retrieval), chunks are matched
        individually but each hit is returned as its whole parent section, so a
        table is never separated from the guidance around it. Several hits
        from the same section collapse into one result with the best score.
        """
        hits = self._search_chunks(query, k)
        if not expand_sections:
            return hits
        merged: dict[tuple[str, str], RetrievedChunk] = {}
        for hit in hits:
            key = (hit.source, hit.section)
            if key not in merged:
                merged[key] = RetrievedChunk(
                    id=hit.id,
                    text=self._section_text(hit.source, hit.section) or hit.text,
                    source=hit.source,
                    section=hit.section,
                    score=hit.score,
                )
        return list(merged.values())

    def _section_text(self, source: str, section: str) -> str:
        rows: Any = self._collection.get(
            where={"$and": [{"source": source}, {"section": section}]},
            include=["documents", "metadatas"],
        )
        parts = sorted(
            zip(rows["metadatas"], rows["documents"], strict=False),
            key=lambda pair: int(pair[0].get("chunk_index", 0)),
        )
        texts = [str(doc) for _meta, doc in parts]
        if not texts:
            return ""
        # Every chunk repeats the "Document: ..." prefix line; keep it once.
        prefix: str = texts[0].split("\n", 1)[0]
        bodies = [
            t.split("\n", 1)[1] if t.startswith(prefix + "\n") else t for t in texts
        ]
        return prefix + "\n" + "\n".join(bodies)

    def _search_chunks(self, query: str, k: int) -> list[RetrievedChunk]:
        if self.count() == 0:
            return []
        try:
            vector = self._embedder.embed_query(query)
            result: Any = self._collection.query(
                query_embeddings=[vector],  # type: ignore[arg-type]
                n_results=min(k, self.count()),
                include=["documents", "metadatas", "distances"],
            )
        except Exception as exc:
            logger.warning("kb_search_failed error=%r", exc)
            raise RetrievalUnavailableError(str(exc)) from exc
        hits: list[RetrievedChunk] = []
        for cid, doc, meta, dist in zip(
            result["ids"][0],
            result["documents"][0],
            result["metadatas"][0],
            result["distances"][0],
            strict=False,
        ):
            hits.append(
                RetrievedChunk(
                    id=cid,
                    text=doc,
                    source=str(meta.get("source", "")),
                    section=str(meta.get("section", "")),
                    score=round(1.0 - float(dist), 4),
                )
            )
        return hits
