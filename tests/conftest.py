from __future__ import annotations

import pytest

from backend.engine import analyzer


@pytest.fixture(scope="session", autouse=True)
def cleanup_stockfish_singleton():
    yield
    analyzer.close()
