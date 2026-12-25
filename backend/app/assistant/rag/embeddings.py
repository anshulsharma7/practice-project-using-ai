"""Embedding providers for the knowledge base.

* ``gemini`` - Gemini embedding API (default; same key as the chat model).
* ``local``  - Sentence Transformers running on this machine (no API usage;
  install with ``uv pip install sentence-transformers``).
* ``hash``   - deterministic lexical hashing embedding with no network access.
  Used by the test-suite and as an offline fallback; it matches on shared
  words rather than meaning, so retrieval quality is lower.
"""

from __future__ import annotations

import hashlib
import math
import re
from typing import Protocol

from app.assistant.config import AssistantSettings


class Embedder(Protocol):
    """Minimal embedding interface used by ingestion and retrieval."""

    name: str

    def embed_documents(self, texts: list[str]) -> list[list[float]]: ...

    def embed_query(self, text: str) -> list[float]: ...


_STOPWORDS = set(
    "a an and are as at be by can do does for from how i if in is it my of on or "
    "our should the this to what when where which who why will with you your".split()
)


def _stem(word: str) -> str:
    for suffix in ("ing", "ed", "es", "s"):
        if word.endswith(suffix) and len(word) - len(suffix) >= 3:
            return word[: -len(suffix)]
    return word


class HashEmbedder:
    """Signed feature-hashing of word unigrams and bigrams, L2-normalised."""

    def __init__(self, dimensions: int = 2048) -> None:
        self.dimensions = dimensions
        self.name = f"hash-{dimensions}"

    def _vector(self, text: str) -> list[float]:
        words = [
            _stem(w)
            for w in re.findall(r"[a-z0-9]+", text.lower())
            if len(w) > 1 and w not in _STOPWORDS
        ]
        features = words + [f"{a}_{b}" for a, b in zip(words, words[1:], strict=False)]
        vec = [0.0] * self.dimensions
        for feature in features:
            digest = hashlib.md5(feature.encode()).digest()
            index = int.from_bytes(digest[:4], "little") % self.dimensions
            vec[index] += 1.0 if digest[4] & 1 else -1.0
        norm = math.sqrt(sum(v * v for v in vec)) or 1.0
        return [v / norm for v in vec]

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [self._vector(t) for t in texts]

    def embed_query(self, text: str) -> list[float]:
        return self._vector(text)


class GeminiEmbedder:
    """Gemini embeddings via langchain-google-genai."""

    def __init__(self, settings: AssistantSettings) -> None:
        from langchain_google_genai import GoogleGenerativeAIEmbeddings

        if not settings.llm_configured:
            raise RuntimeError(
                "GEMINI_API_KEY is required for EMBEDDING_PROVIDER=gemini"
            )
        assert settings.gemini_api_key is not None
        self.name = f"gemini:{settings.gemini_embedding_model}"
        self._client = GoogleGenerativeAIEmbeddings(
            model=settings.gemini_embedding_model,
            api_key=settings.gemini_api_key,
        )

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return self._client.embed_documents(texts)

    def embed_query(self, text: str) -> list[float]:
        return self._client.embed_query(text)


class LocalEmbedder:
    """Sentence Transformers model running locally."""

    def __init__(self, settings: AssistantSettings) -> None:
        try:
            from sentence_transformers import (  # type: ignore[import-not-found]
                SentenceTransformer,
            )
        except ImportError as exc:  # pragma: no cover - optional dependency
            raise RuntimeError(
                "Install local embeddings: uv pip install sentence-transformers"
            ) from exc
        self.name = f"local:{settings.local_embedding_model}"
        self._model = SentenceTransformer(settings.local_embedding_model)

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [
            list(map(float, v))
            for v in self._model.encode(texts, normalize_embeddings=True)
        ]

    def embed_query(self, text: str) -> list[float]:
        return list(
            map(float, self._model.encode([text], normalize_embeddings=True)[0])
        )


def build_embedder(settings: AssistantSettings) -> Embedder:
    """Return the configured embedding provider."""
    if settings.embedding_provider == "hash":
        return HashEmbedder()
    if settings.embedding_provider == "local":
        return LocalEmbedder(settings)
    return GeminiEmbedder(settings)
