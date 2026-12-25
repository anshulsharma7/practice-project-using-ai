"""Construct the assistant service from settings (singleton per process)."""

from __future__ import annotations

import logging
import threading
from functools import lru_cache

from app.assistant.config import AssistantSettings, get_assistant_settings
from app.assistant.llm import build_llm
from app.assistant.mcp_client import McpTicketToolClient
from app.assistant.memory.store import MemoryStore
from app.assistant.rag.embeddings import build_embedder
from app.assistant.rag.vector_store import KnowledgeBase
from app.assistant.service import AssistantService

logger = logging.getLogger(__name__)


def build_knowledge_base(settings: AssistantSettings) -> KnowledgeBase | None:
    """Open the vector store; ingest the pack on first use. None if unavailable."""
    try:
        kb = KnowledgeBase(
            settings.vector_store_dir,
            settings.vector_collection,
            build_embedder(settings),
        )
        if kb.count() == 0:
            logger.info(
                "knowledge base empty - ingesting %s", settings.knowledge_base_dir
            )
            kb.ingest_directory(settings.knowledge_base_dir, settings.chunk_max_chars)
        return kb
    except Exception as exc:
        logger.error("knowledge_base_unavailable error=%r", exc)
        return None


def build_assistant_service(
    settings: AssistantSettings | None = None,
) -> AssistantService:
    settings = settings or get_assistant_settings()
    return AssistantService(
        settings=settings,
        llm=build_llm(settings),
        memory=MemoryStore(settings.memory_database_url),
        tools=McpTicketToolClient(settings),
        knowledge_base=build_knowledge_base(settings),
    )


_service_lock = threading.Lock()


@lru_cache
def _cached_service() -> AssistantService:
    return build_assistant_service()


def get_assistant_service() -> AssistantService:
    """Process-wide singleton.

    FastAPI runs sync endpoints in a thread pool, so the first requests can
    arrive concurrently; the lock ensures Chroma is opened exactly once.
    """
    with _service_lock:
        return _cached_service()
