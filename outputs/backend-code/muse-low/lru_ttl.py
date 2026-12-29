"""LRU cache with optional per-entry time-to-live.

Standard library only.  ``get``, ``put`` and ``delete`` are O(1)
average.  Expired entries are treated as absent everywhere and are
removed lazily.

Expiry is tracked with a heap keyed by expiry time.  Because every
entry in a cache shares the same ``ttl``, purging expired entries
amortizes to O(1) per insertion: each entry is pushed onto and popped
from the heap at most once per ``put``.
"""

from __future__ import annotations

import heapq
import time
from collections import OrderedDict
from collections.abc import Callable
from itertools import count
from typing import Any, Generic, Hashable, TypeVar

__all__ = ["LRUCache"]

K = TypeVar("K", bound=Hashable)
V = TypeVar("V")


class _Entry(Generic[V]):
    """A single cached value together with its expiry instant."""

    __slots__ = ("value", "expires_at")

    def __init__(self, value: V, expires_at: float | None) -> None:
        self.value = value
        self.expires_at = expires_at  # None => never expires


class LRUCache(Generic[K, V]):
    """Least-recently-used cache with an optional TTL.

    Parameters
    ----------
    capacity:
        Maximum number of *live* entries.  Must be ``>= 1``.
    ttl:
        Time-to-live in seconds, or ``None`` for entries that never
        expire.  When not ``None`` it must be ``> 0``.  An entry
        expires when ``clock() - last_put_time >= ttl``.
    clock:
        Monotonic time source, called to obtain the current time.
        Injectable for deterministic testing.

    Recency is updated by :meth:`get` (on a live hit) and by
    :meth:`put`.  Membership tests (``in``) do not affect recency.
    ``get`` does not extend an entry's TTL; ``put`` does.
    """

    def __init__(
        self,
        capacity: int,
        ttl: float | None = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if capacity < 1:
            raise ValueError(f"capacity must be >= 1, got {capacity!r}")
        if ttl is not None and ttl <= 0:
            raise ValueError(f"ttl must be > 0 or None, got {ttl!r}")

        self._capacity = capacity
        self._ttl = ttl
        self._clock = clock

        # Ordered by recency: least recently used first, most
        # recently used last.
        self._data: OrderedDict[K, _Entry[V]] = OrderedDict()

        # Heap of (expires_at, sequence, key).  The sequence breaks
        # ties so keys themselves are never compared.  Entries may be
        # stale (overwritten / deleted / evicted); they are validated
        # against ``_data`` when popped.
        self._expiry_heap: list[tuple[float, int, K]] = []
        self._seq = count()

    # ------------------------------------------------------------------
    # Internal helpers
    # ------------------------------------------------------------------
    def _is_expired(self, entry: _Entry[V], now: float) -> bool:
        return entry.expires_at is not None and now >= entry.expires_at

    def _lookup_live(self, key: K, now: float) -> _Entry[V] | None:
        """Return the live entry for ``key``, dropping it if expired."""
        entry = self._data.get(key)
        if entry is None:
            return None
        if self._is_expired(entry, now):
            del self._data[key]
            return None
        return entry

    def _purge_expired(self, now: float | None = None) -> None:
        """Remove every expired entry.  Amortized O(1) per entry."""
        if self._ttl is None or not self._expiry_heap:
            return
        if now is None:
            now = self._clock()
        heap = self._expiry_heap
        data = self._data
        while heap and heap[0][0] <= now:
            expires_at, _, key = heapq.heappop(heap)
            entry = data.get(key)
            # Skip stale heap records superseded by a later put.
            if entry is not None and entry.expires_at == expires_at:
                del data[key]

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------
    def get(self, key: K, default: Any = None) -> Any:
        """Return the value for ``key``, or ``default`` if absent/expired.

        A live hit marks the entry most recently used but does not
        extend its TTL.
        """
        now = self._clock() if self._ttl is not None else 0.0
        entry = self._lookup_live(key, now)
        if entry is None:
            return default
        self._data.move_to_end(key)
        return entry.value

    def put(self, key: K, value: V) -> None:
        """Insert or overwrite ``key`` with ``value``.

        Resets the entry's TTL and marks it most recently used.  For a
        new key, all expired entries are discarded first, then the
        least recently used live entries are evicted until the cache
        fits within capacity.
        """
        if self._ttl is None:
            existing = self._data.get(key)
            if existing is not None:
                existing.value = value
                self._data.move_to_end(key)
                return
            if len(self._data) >= self._capacity:
                self._data.popitem(last=False)
            self._data[key] = _Entry(value, None)
            return

        now = self._clock()
        expires_at = now + self._ttl

        existing = self._lookup_live(key, now)
        if existing is not None:
            existing.value = value
            existing.expires_at = expires_at
            self._data.move_to_end(key)
            heapq.heappush(self._expiry_heap, (expires_at, next(self._seq), key))
            return

        # New (or previously expired) key: reclaim expired space first.
        self._purge_expired(now)
        while len(self._data) >= self._capacity:
            self._data.popitem(last=False)

        self._data[key] = _Entry(value, expires_at)
        heapq.heappush(self._expiry_heap, (expires_at, next(self._seq), key))

    def delete(self, key: K) -> bool:
        """Remove ``key``.  Return True iff a live entry was removed."""
        if self._ttl is None:
            return self._data.pop(key, None) is not None
        now = self._clock()
        if self._lookup_live(key, now) is None:
            return False
        del self._data[key]
        return True

    def keys(self) -> list[K]:
        """Return live keys ordered least recently used first."""
        if self._ttl is not None:
            self._purge_expired()
        return list(self._data.keys())

    def __len__(self) -> int:
        """Return the number of live entries."""
        if self._ttl is not None:
            self._purge_expired()
        return len(self._data)

    def __contains__(self, key: object) -> bool:
        """Return True iff ``key`` is present and live.

        Does not change recency.
        """
        if self._ttl is None:
            return key in self._data
        now = self._clock()
        return self._lookup_live(key, now) is not None  # type: ignore[arg-type]
