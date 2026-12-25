"""The assistant singleton must be safe under concurrent first requests."""

from __future__ import annotations

import threading
from typing import Any

import pytest

from app.assistant import factory


def test_concurrent_first_calls_build_the_service_once(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    builds: list[int] = []
    barrier = threading.Barrier(8)

    def slow_build() -> Any:
        builds.append(1)
        return object()

    monkeypatch.setattr(factory, "build_assistant_service", slow_build)
    factory._cached_service.cache_clear()
    results: list[Any] = []

    def worker() -> None:
        barrier.wait()
        results.append(factory.get_assistant_service())

    threads = [threading.Thread(target=worker) for _ in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    factory._cached_service.cache_clear()

    assert len(builds) == 1
    assert len({id(r) for r in results}) == 1
