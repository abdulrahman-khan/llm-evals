"""An LRU (least-recently-used) cache with optional per-entry time-to-live.

Standard library only; the cache is O(1) average time for ``get``, ``put`` and
``delete``, and it is *not* thread-safe.

Recency and expiry rules
------------------------
* ``get`` marks the returned key most recently used; it does **not** extend the
  entry's TTL.
* ``put`` (re)inserts a key, resets its TTL and marks it most recently used.
* ``in`` and ``keys()`` observe liveness but do not change recency.
* An entry expires when ``clock() - stored_at >= ttl``; expired entries behave
  exactly as if they were never there (invisible to ``get``/``in``/``keys``/
  ``len`` and ``delete`` returns ``False`` for them).
* Inserting a new key discards every expired entry first and then evicts least
  recently used live entries until the key fits.

Example
-------
>>> cache = LRUCache(2, ttl=60.0, clock=lambda: 1000.0)
>>> cache.put("a", 1)
>>> cache.put("b", 2)
>>> cache.get("a")
1
>>> cache.put("c", 3)          # evicts "b" (least recently used)
>>> cache.keys()
['a', 'c']
"""

from __future__ import annotations

import time
from collections import OrderedDict
from typing import Any, Callable, Generic, TypeVar

__all__ = ["LRUCache"]

_K = TypeVar("_K")
_V = TypeVar("_V")

# Internal entry layout kept in the OrderedDict:
#     key -> (value, stored_at)
# where ``stored_at`` is the reading of ``clock()`` taken when the entry was
# last (re)inserted.  Tuples are used instead of an object so that overwriting
# an entry allocates a single short tuple and the hot paths stay allocation
# light.

_Entry = tuple


class LRUCache(Generic[_K, _V]):
    """Fixed-capacity LRU cache with optional per-entry TTL.

    Parameters
    ----------
    capacity:
        Maximum number of live entries.  Must be ``>= 1``.
    ttl:
        Lifetime in seconds of a single entry, measured from the moment it was
        (re)inserted.  ``None`` (the default) means entries never expire.
        Must be ``> 0`` when given; ``math.inf`` is therefore a valid "infinite
        but explicit" TTL.
    clock:
        Zero-argument callable returning a monotonically non-decreasing time in
        seconds.  Defaults to :func:`time.monotonic`.  Injecting a fake clock
        makes the expiry behaviour trivially testable.
    """

    __slots__ = ("_capacity", "_ttl", "_clock", "_data")

    def __init__(
        self,
        capacity: int,
        ttl: float | None = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if capacity < 1:
            raise ValueError(f"capacity must be >= 1, got {capacity!r}")
        if ttl is not None and not ttl > 0:
            raise ValueError(f"ttl must be > 0 or None, got {ttl!r}")
        if not callable(clock):
            raise TypeError(f"clock must be callable, got {clock!r}")

        self._capacity: int = capacity
        self._ttl: float | None = ttl
        self._clock: Callable[[], float] = clock
        # Iteration order is "least recently used first".
        self._data: OrderedDict[_K, _Entry] = OrderedDict()

    # ------------------------------------------------------------------
    # internals
    # ------------------------------------------------------------------
    def _is_live(self, entry: _Entry, now: float) -> bool:
        ttl = self._ttl
        return ttl is None or now - entry[1] < ttl

    def _sweep(self) -> None:
        """Drop every expired entry.  O(n); only used by non-O(1) methods."""
        ttl = self._ttl
        if ttl is None:
            return
        now = self._clock()
        data = self._data
        stale = [key for key, entry in data.items() if now - entry[1] >= ttl]
        for key in stale:
            del data[key]

    # ------------------------------------------------------------------
    # public API
    # ------------------------------------------------------------------
    def get(self, key: _K, default: Any = None) -> Any:
        """Return the value for ``key``, or ``default`` if it is absent/expired.

        A hit marks ``key`` most recently used.  A hit does *not* extend the
        entry's TTL.
        """
        data = self._data
        entry = data.get(key)
        if entry is None:
            return default
        now = self._clock()
        if not self._is_live(entry, now):
            del data[key]
            return default
        data.move_to_end(key)  # most recently used
        return entry[0]

    def put(self, key: _K, value: _V) -> None:
        """Insert or overwrite ``key``, resetting its TTL and recency."""
        data = self._data
        now = self._clock()
        entry = data.get(key)
        if entry is not None and self._is_live(entry, now):
            entry = (value, now)
            data[key] = entry
            data.move_to_end(key)
            return
        if entry is not None:  # expired placeholder, reclaim its slot
            del data[key]
        if len(data) >= self._capacity:
            self._sweep()  # discard expired entries before evicting live ones
            while len(data) >= self._capacity:
                data.popitem(last=False)  # least recently used
        data[key] = (value, now)

    def delete(self, key: _K) -> bool:
        """Remove ``key``; return ``True`` only if a live entry was removed."""
        data = self._data
        entry = data.get(key)
        if entry is None:
            return False
        del data[key]
        return self._is_live(entry, self._clock())

    def keys(self) -> list:
        """Live keys, ordered least recently used first."""
        self._sweep()
        return list(reversed(self._data))

    def clear(self) -> None:
        """Remove every entry, live or expired."""
        self._data.clear()

    # ------------------------------------------------------------------
    # container protocol
    # ------------------------------------------------------------------
    def __len__(self) -> int:
        """Number of live entries."""
        self._sweep()
        return len(self._data)

    def __contains__(self, key: object) -> bool:
        """Whether ``key`` is present and live.  Does not affect recency."""
        entry = self._data.get(key)  # type: ignore[arg-type]
        if entry is None:
            return False
        if self._is_live(entry, self._clock()):
            return True
        del self._data[key]  # type: ignore[arg-type]
        return False

    def __repr__(self) -> str:
        return (
            f"{type(self).__name__}(capacity={self._capacity!r}, "
            f"ttl={self._ttl!r}, size={len(self._data)})"
        )
