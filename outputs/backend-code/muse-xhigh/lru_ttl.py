"""An LRU cache with optional per-entry time-to-live (TTL).

The cache keeps entries in most-recently-used order.  Entries expire
based on the time of their most recent :meth:`LRUCache.put`, not on
accesses via :meth:`LRUCache.get`.  The clock is expected to be
monotonic (non-decreasing), as is the default :func:`time.monotonic`.

``get``, ``put`` and ``delete`` are O(1) on average.  This is achieved
with a hash map plus two doubly-linked lists: one ordered by recency
and one ordered by expiry (put) time.  The latter allows expired
entries to be discarded from the front in amortized O(1) time.
``keys`` and ``__len__`` are O(n) / amortized O(1) respectively.

The cache is not thread-safe.
"""

from __future__ import annotations

import time
from collections.abc import Callable, Iterator
from typing import Any

__all__ = ["LRUCache"]


class _Node:
    """A node participating in both the recency and expiry lists."""

    __slots__ = (
        "key",
        "value",
        "timestamp",
        "prev_rec",
        "next_rec",
        "prev_exp",
        "next_exp",
    )

    def __init__(self, key: Any, value: Any, timestamp: float) -> None:
        self.key = key
        self.value = value
        self.timestamp = timestamp
        self.prev_rec: _Node | None = None
        self.next_rec: _Node | None = None
        self.prev_exp: _Node | None = None
        self.next_exp: _Node | None = None


class LRUCache:
    """A fixed-capacity least-recently-used cache with optional TTL.

    Parameters
    ----------
    capacity:
        Maximum number of live entries.  Must be at least 1.
    ttl:
        Time-to-live in seconds for each entry, measured from the
        last :meth:`put` for that key.  ``None`` means entries never
        expire.  Otherwise it must be greater than 0.  An entry is
        expired when ``clock() - last_put_time >= ttl``.
    clock:
        Zero-argument callable returning the current time in seconds.
        Defaults to :func:`time.monotonic`.
    """

    def __init__(
        self,
        capacity: int,
        ttl: float | None = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if capacity < 1:
            raise ValueError("capacity must be at least 1")
        if ttl is not None and not ttl > 0:
            raise ValueError("ttl must be greater than 0 or None")
        if not callable(clock):
            raise TypeError("clock must be callable")

        self._capacity = capacity
        self._ttl = ttl
        self._clock = clock
        self._map: dict[Any, _Node] = {}

        # Sentinel nodes for the recency list: head -> LRU, tail -> MRU.
        self._rec_head = _Node(None, None, 0.0)
        self._rec_tail = _Node(None, None, 0.0)
        self._rec_head.next_rec = self._rec_tail
        self._rec_tail.prev_rec = self._rec_head

        # Sentinel nodes for the expiry list: head -> earliest put,
        # tail -> latest put.  With a monotonic clock this list is
        # ordered by expiry time.
        self._exp_head = _Node(None, None, 0.0)
        self._exp_tail = _Node(None, None, 0.0)
        self._exp_head.next_exp = self._exp_tail
        self._exp_tail.prev_exp = self._exp_head

    # ------------------------------------------------------------------
    # Properties
    # ------------------------------------------------------------------

    @property
    def capacity(self) -> int:
        """Maximum number of live entries."""
        return self._capacity

    @property
    def ttl(self) -> float | None:
        """Time-to-live in seconds, or ``None`` if entries never expire."""
        return self._ttl

    # ------------------------------------------------------------------
    # Internal linked-list helpers (all O(1))
    # ------------------------------------------------------------------

    def _is_expired(self, node: _Node, now: float) -> bool:
        ttl = self._ttl
        return ttl is not None and now - node.timestamp >= ttl

    def _unlink_rec(self, node: _Node) -> None:
        prev_node = node.prev_rec
        next_node = node.next_rec
        if prev_node is not None:
            prev_node.next_rec = next_node
        if next_node is not None:
            next_node.prev_rec = prev_node
        node.prev_rec = None
        node.next_rec = None

    def _unlink_exp(self, node: _Node) -> None:
        prev_node = node.prev_exp
        next_node = node.next_exp
        if prev_node is not None:
            prev_node.next_exp = next_node
        if next_node is not None:
            next_node.prev_exp = prev_node
        node.prev_exp = None
        node.next_exp = None

    def _link_rec_mru(self, node: _Node) -> None:
        """Insert *node* just before the recency tail (most recent)."""
        tail = self._rec_tail
        prev_node = tail.prev_rec
        node.prev_rec = prev_node
        node.next_rec = tail
        if prev_node is not None:
            prev_node.next_rec = node
        tail.prev_rec = node

    def _link_exp_latest(self, node: _Node) -> None:
        """Insert *node* just before the expiry tail (latest put)."""
        tail = self._exp_tail
        prev_node = tail.prev_exp
        node.prev_exp = prev_node
        node.next_exp = tail
        if prev_node is not None:
            prev_node.next_exp = node
        tail.prev_exp = node

    def _move_to_mru(self, node: _Node) -> None:
        self._unlink_rec(node)
        self._link_rec_mru(node)

    def _move_to_exp_latest(self, node: _Node) -> None:
        self._unlink_exp(node)
        self._link_exp_latest(node)

    def _remove(self, node: _Node) -> None:
        self._unlink_rec(node)
        self._unlink_exp(node)
        if self._map.get(node.key) is node:
            del self._map[node.key]

    def _purge_expired(self, now: float) -> None:
        """Discard all expired entries, oldest-expiring first."""
        ttl = self._ttl
        if ttl is None:
            return
        while True:
            node = self._exp_head.next_exp
            if node is None or node is self._exp_tail:
                return
            if now - node.timestamp < ttl:
                return
            self._remove(node)

    def _evict_lru(self) -> None:
        node = self._rec_head.next_rec
        if node is None or node is self._rec_tail:
            return
        self._remove(node)

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def get(self, key: Any, default: Any = None) -> Any:
        """Return the value for *key*, or *default* if absent/expired.

        A live hit marks the entry as most recently used, but does
        not extend its TTL.  An expired entry is removed.
        """
        now = self._clock() if self._ttl is not None else 0.0
        node = self._map.get(key)
        if node is None:
            return default
        if self._is_expired(node, now):
            self._remove(node)
            return default
        self._move_to_mru(node)
        return node.value

    def put(self, key: Any, value: Any) -> None:
        """Insert or overwrite *key* with *value*.

        The entry's TTL is reset and it becomes most recently used.
        Inserting a new key into a full cache first discards all
        expired entries, then evicts least recently used live entries
        until the cache fits within capacity.
        """
        now = self._clock() if self._ttl is not None else 0.0

        existing = self._map.get(key)
        if existing is not None:
            existing.value = value
            existing.timestamp = now
            self._move_to_mru(existing)
            self._move_to_exp_latest(existing)
            return

        if len(self._map) >= self._capacity:
            if self._ttl is not None:
                self._purge_expired(now)
            while len(self._map) >= self._capacity:
                self._evict_lru()

        node = _Node(key, value, now)
        self._map[key] = node
        self._link_rec_mru(node)
        self._link_exp_latest(node)

    def delete(self, key: Any) -> bool:
        """Remove *key*; return True iff a live entry was removed."""
        now = self._clock() if self._ttl is not None else 0.0
        node = self._map.get(key)
        if node is None:
            return False
        if self._is_expired(node, now):
            self._remove(node)
            return False
        self._remove(node)
        return True

    def keys(self) -> list[Any]:
        """Return live keys ordered least recently used first."""
        now = self._clock() if self._ttl is not None else 0.0
        result: list[Any] = []
        node = self._rec_head.next_rec
        while node is not None and node is not self._rec_tail:
            next_node = node.next_rec
            if self._is_expired(node, now):
                self._remove(node)
            else:
                result.append(node.key)
            node = next_node
        return result

    def clear(self) -> None:
        """Remove all entries, live and expired."""
        self._map.clear()
        self._rec_head.next_rec = self._rec_tail
        self._rec_tail.prev_rec = self._rec_head
        self._exp_head.next_exp = self._exp_tail
        self._exp_tail.prev_exp = self._exp_head

    def __len__(self) -> int:
        """Return the number of live (unexpired) entries."""
        if self._ttl is not None:
            self._purge_expired(self._clock())
        return len(self._map)

    def __contains__(self, key: Any) -> bool:
        """Return True iff *key* is present and live.

        Does not change recency order.
        """
        now = self._clock() if self._ttl is not None else 0.0
        node = self._map.get(key)
        if node is None:
            return False
        if self._is_expired(node, now):
            self._remove(node)
            return False
        return True

    def __iter__(self) -> Iterator[Any]:
        return iter(self.keys())

    def __repr__(self) -> str:
        return (
            f"{type(self).__name__}("
            f"capacity={self._capacity!r}, ttl={self._ttl!r})"
        )
