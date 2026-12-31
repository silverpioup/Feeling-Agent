"""Shared fixtures.

Memory stores use :memory: SQLite — pytest's tmp_path dirs lose inherited
ACLs under the DSH Windows sandbox, which breaks SQLite file creation there.
"""
import pytest

from backend.memory import MemoryStore


@pytest.fixture
def store():
    db = MemoryStore(":memory:")
    yield db
    db.close()
