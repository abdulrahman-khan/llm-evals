"""A fixed-capacity LRU cache with an optional per-entry time-to-live.

Two :class:`collections.OrderedDict` indexes are maintained -- one ordered by
write time and one ordered by recency.  Because every entry shares the same
TTL, entries always expire in write-time order, so expired entries form a
prefix of the write-time index and can be reaped one at a time in O(1).  This
keeps ``get``, ``put``, ``delete``, ``len`` and ``in`` O(1) average while
``keys()`` remains a straightforward O(n) walk.

Standard library only.
"""

from __future__ import annotations

import operator
import time
from collections import OrderedDict
from collections.abc import Callable, Hashable, Iterator
from typing import Generic, TypeVar

__all__ = ["LRUCache"]

_K = TypeVar("_K", bound=Hashable)
_V = TypeVar("_V")


class _Entry(Generic[_V]):
    """A cached value together with the clock reading of its last write."""

    __slots__ = ("put_at", "value")

    def __init__(self, value: _V, put_at: float) -> None:
        self.put_at = put_at
        self.value = value


class LRUCache(Generic[_K, _V]):
    """LRU cache whose entries may expire after a TTL.

    Semantics
    ---------
    * At most ``capacity`` live entries are retained; ``capacity`` must be >= 1.
    * ``ttl`` is either ``None`` (entries never expire) or a strictly positive
      number of clock ticks (seconds with the default clock).  An entry expires
      when ``clock() - put_at >= ttl``; the comparison is inclusive, so an entry
      is already gone exactly ``ttl`` after it was written.
    * Expired entries behave exactly like absent ones: :meth:`get` returns the
      default, ``key in cache`` is false, :meth:`keys` omits them, ``len()``
      ignores them, :meth:`delete` reports ``False``, and they do not occupy
      capacity.
    * :meth:`get` promotes a key to most-recently-used *without* extending its
      TTL.  ``in`` does not affect recency at all.
    * :meth:`put` always restarts the TTL and promotes the key.  Inserting a
      key beyond capacity first discards all expired entries, then evicts the
      least recently used live entries until the new entry fits.

    Complexity
    ----------
    :meth:`get`, :meth:`put`, :meth:`delete`, ``len()`` and ``in`` are O(1)
    average (expired entries are reaped lazily and opportunistically).
    :meth:`keys`, ``iter()`` and ``reversed()`` are O(n).

    The cache is *not* thread-safe: share one instance between threads only with
    an external lock.

    Example
    -------
    >>> cache = LRUCache(capacity=2, ttl=1000.0)
    >>> cache.put("a", 1)
    >>> cache.put("b", 2)
    >>> cache.keys()
    ['a', 'b']
    >>> cache.get("a")              # a hit promotes "a" to most recently used
    1
    >>> cache.keys()
    ['b', 'a']
    >>> cache.put("c", 3)           # over capacity -> LRU live entry "b" evicted
    >>> cache.keys()
    ['a', 'c']
    >>> "b" in cache
    False
    >>> cache.delete("a"), cache.delete("a")
    (True, False)

    Expiry is measured from the last write and is inclusive at the boundary:

    >>> now = [0.0]
    >>> cache = LRUCache(capacity=4, ttl=1.0, clock=lambda: now[0])
    >>> cache.put("x", 42)
    >>> "x" in cache                # membership does not change recency
    True
    >>> now[0] = 0.999
    >>> cache.get("x")
    42
    >>> now[0] = 1.0                # exactly ttl after the write -> expired
    >>> cache.get("x") is None
    True
    >>> len(cache)
    0
    """

    __slots__ = ("_by_put", "_by_use", "_capacity", "_clock", "_ttl")

    def __init__(
        self,
        capacity: int,
        ttl: float | None = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        """Create a cache holding at most ``capacity`` entries.

        Args:
            capacity: Maximum number of live entries (>= 1).  Any object
                implementing ``__index__`` is accepted.
            ttl: Lifetime of an entry, or ``None`` for entries that never
                expire.  Must be strictly positive when given.
            clock: Zero-argument callable returning the current time.  Must be
                non-decreasing for expiry to behave sensibly; defaults to
                :func:`time.monotonic`.

        Raises:
            ValueError: If ``capacity < 1``, or ``ttl`` is not ``None`` and is
                not strictly positive (this also rejects NaN and -0.0).
            TypeError: If ``capacity`` is not integral or ``clock`` is not
                callable.
        """
        capacity = operator.index(capacity)
        if capacity < 1:
            raise ValueError(f"capacity must be >= 1, got {capacity}")
        if ttl is not None:
            if not (ttl > 0):  # False for <= 0, -0.0 and NaN
                raise ValueError(f"ttl must be > 0 or None, got {ttl!r}")
            ttl = float(ttl)
        if not callable(clock):
            raise TypeError(f"clock must be callable, got {clock!r}")

        self._capacity = capacity
        self._ttl = ttl
        self._clock = clock
        # key -> _Entry, ordered by write time (oldest first).  Every entry
        # shares the same ttl, so expiry order equals write order and the
        # expired entries are always a prefix of this index.
        self._by_put: OrderedDict[_K, _Entry[_V]] = OrderedDict()
        # key -> None, ordered by recency (least recently used first).  The
        # values are unused; this dict exists only for move_to_end/popitem.
        # Invariant: both indexes hold exactly the same keys.
        self._by_use: OrderedDict[_K, None] = OrderedDict()

    # ------------------------------------------------------------------
    # Introspection
    # ------------------------------------------------------------------

    @property
    def capacity(self) -> int:
        """Maximum number of live entries retained by this cache."""
        return self._capacity

    @property
    def ttl(self) -> float | None:
        """Per-entry time-to-live, or ``None`` if entries never expire."""
        return self._ttl

    def __repr__(self) -> str:
        self._reap_expired()
        return (
            f"{type(self).__name__}(capacity={self._capacity}, "
            f"ttl={self._ttl!r}, size={len(self._by_put)})"
        )

    # ------------------------------------------------------------------
    # Core API
    # ------------------------------------------------------------------

    def get(self, key: _K, default: _V | None = None) -> _V | None:
        """Return the live value for ``key``, else ``default``.

        A hit promotes ``key`` to most-recently-used; the TTL of the entry is
        left untouched.  A hit on an expired entry removes it and returns
        ``default``.  O(1) average.
        """
        entry = self._by_put.get(key)
        if entry is None:
            return default
        if self._is_expired(entry, self._clock()):
            self._remove(key)
            return default
        self._by_use.move_to_end(key)
        return entry.value

    def put(self, key: _K, value: _V) -> None:
        """Insert or overwrite ``key``, restart its TTL, mark it most recently used.

        If the key is new and the cache is full, expired entries are discarded
        first and then the least recently used live entries are evicted until
        the new entry fits.  O(1) average.
        """
        by_put, by_use = self._by_put, self._by_use
        now = self._clock()

        entry = by_put.get(key)
        if entry is not None:
            if not self._is_expired(entry, now):
                entry.value = value
                entry.put_at = now          # restart the TTL
                by_use.move_to_end(key)     # ... and mark it MRU
                return
            self._remove(key)               # an expired entry counts as absent

        if len(by_put) >= self._capacity:
            self._reap_expired(now)         # reclaim expired entries first
        while len(by_put) >= self._capacity:
            lru_key = next(iter(by_use))    # least recently used
            del by_put[lru_key]
            del by_use[lru_key]

        by_put[key] = _Entry(value, now)
        by_use[key] = None

    def delete(self, key: _K) -> bool:
        """Remove ``key`` and return ``True`` if a live entry was removed.

        Returns ``False`` when the key is absent or expired (an expired key is
        dropped but not reported as deleted).  O(1) average.
        """
        entry = self._by_put.get(key)
        if entry is None:
            return False
        expired = self._is_expired(entry, self._clock())
        self._remove(key)
        return not expired

    def keys(self) -> list[_K]:
        """Return the live keys, least recently used first. O(n)."""
        self._reap_expired()
        return list(self._by_use)

    def purge_expired(self) -> int:
        """Eagerly drop every expired entry; return how many were removed.

        Purely a space-reclaiming operation -- it changes no observable
        behaviour.  O(n) worst case, O(1) amortised per previous ``put``.
        """
        before = len(self._by_put)
        self._reap_expired()
        return before - len(self._by_put)

    def clear(self) -> None:
        """Drop every entry, live or not. O(n)."""
        self._by_put.clear()
        self._by_use.clear()

    # ------------------------------------------------------------------
    # Mapping-ish conveniences
    # ------------------------------------------------------------------

    def __len__(self) -> int:
        """Number of live entries; expired entries are not counted.

        Amortised O(1): the bookkeeping sweep only removes entries that are
        actually expired.
        """
        self._reap_expired()
        return len(self._by_put)

    def __contains__(self, key: _K) -> bool:
        """Return whether ``key`` currently maps to a live value.

        Does not affect recency.  Amortised O(1).
        """
        entry = self._by_put.get(key)
        if entry is None:
            return False
        if self._is_expired(entry, self._clock()):
            self._remove(key)
            return False
        return True

    def __iter__(self) -> Iterator[_K]:
        """Iterate live keys, least recently used first (like :meth:`keys`)."""
        self._reap_expired()
        return iter(self._by_use)

    def __reversed__(self) -> Iterator[_K]:
        """Iterate live keys, most recently used first."""
        self._reap_expired()
        return reversed(list(self._by_use))

    # ------------------------------------------------------------------
    # Internals
    # ------------------------------------------------------------------

    def _is_expired(self, entry: _Entry[_V], now: float) -> bool:
        """Whether ``entry`` has reached its TTL as of clock reading ``now``."""
        ttl = self._ttl
        return ttl is not None and (now - entry.put_at) >= ttl

    def _remove(self, key: _K) -> None:
        """Delete ``key`` from both indexes, keeping them in sync."""
        del self._by_put[key]
        del self._by_use[key]

    def _reap_expired(self, now: float | None = None) -> None:
        """Discard the (prefix) of entries that have expired.

        Args:
            now: Optional clock reading to reuse instead of calling ``clock``.
        """
        ttl = self._ttl
        if ttl is None or not self._by_put:
            return
        if now is None:
            now = self._clock()
        by_put, by_use = self._by_put, self._by_use
        while by_put:
            key, entry = next(iter(by_put.items()))
            if (now - entry.put_at) < ttl:
                break  # the newest writes expire last: nothing else is expired
            del by_put[key]
            del by_use[key]
