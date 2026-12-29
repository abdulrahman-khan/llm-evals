"""A thread-safe, continuously refilling token bucket.

The bucket holds up to ``capacity`` tokens and gains ``rate`` tokens per second
of elapsed (injected) clock time, with fractional tokens allowed.  Callers
either probe with :meth:`TokenBucket.try_acquire` or ask, without consuming,
how long a purchase would block with :meth:`TokenBucket.wait_time`.

Example:
    >>> now = [0.0]
    >>> bucket = TokenBucket(rate=1, capacity=1, clock=lambda: now[0])
    >>> bucket.try_acquire()
    True
    >>> bucket.try_acquire()
    False
    >>> bucket.wait_time()          # one token comes back after one second
    1.0
    >>> now[0] = 1.0
    >>> bucket.try_acquire()
    True
"""

from __future__ import annotations

import threading
import time
from typing import Callable

__all__ = ["TokenBucket"]

#: Slack used when comparing float token counts.  Accumulated float error in
#: the stored token count is on the order of 1e-16 per arithmetic step and is
#: proportional to the bucket size, so the tolerance is scaled accordingly.
_EPSILON = 1e-9


class TokenBucket:
    """A token bucket that refills at ``rate`` tokens per second.

    Args:
        rate: Tokens added per second.  Must be positive.
        capacity: Maximum number of tokens the bucket can hold, and the
            largest single purchase it can serve.  Must be positive.
        clock: Zero-argument callable returning the current time in seconds
            (e.g. ``time.monotonic``).  Injected so tests can drive time.

    The bucket starts full.  Time is only ever counted forward: if the clock
    returns a value older than the most recent one observed, that reading is
    ignored (no tokens are added and no time is lost), which makes the bucket
    robust against clocks that can step backwards.

    All public methods are safe to call concurrently from multiple threads.

    Raises:
        ValueError: If ``rate <= 0``, ``capacity <= 0``, or a ``tokens``
            argument is non-positive or larger than ``capacity``.
        TypeError: If ``clock`` is not callable.
    """

    __slots__ = ("_rate", "_capacity", "_tokens", "_clock", "_last", "_lock")

    def __init__(
        self,
        rate: float,
        capacity: int,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        # ``not (x > 0)`` also rejects NaN, which neither ``> 0`` nor ``< 0``
        # would catch on its own.
        if not rate > 0:
            raise ValueError(f"rate must be positive, got {rate!r}")
        if not capacity > 0:
            raise ValueError(f"capacity must be positive, got {capacity!r}")
        if not callable(clock):
            raise TypeError(f"clock must be callable, got {clock!r}")

        self._rate = float(rate)
        self._capacity = float(capacity)
        self._tokens = self._capacity  # the bucket starts full
        self._clock = clock
        self._last = clock()
        self._lock = threading.Lock()

    # ------------------------------------------------------------------ API

    def try_acquire(self, tokens: int = 1) -> bool:
        """Acquire ``tokens`` if they are available right now.

        Refills the bucket for all elapsed clock time, then removes ``tokens``
        and returns ``True``.  If fewer than ``tokens`` are available, nothing
        is removed and ``False`` is returned.

        Args:
            tokens: Number of tokens to consume (``0 < tokens <= capacity``).

        Returns:
            ``True`` if the tokens were consumed, otherwise ``False``.

        Raises:
            ValueError: If ``tokens`` is non-positive or greater than
                ``capacity``.
        """
        amount = self._validate_tokens(tokens)
        with self._lock:
            self._refill()
            if self._tokens + self._tolerance < amount:
                return False
            self._tokens -= amount
            if self._tokens < 0.0:  # guard against float slack
                self._tokens = 0.0
            return True

    def wait_time(self, tokens: int = 1) -> float:
        """Seconds until ``try_acquire(tokens)`` would succeed, without consuming.

        Assumes no other consumer touches the bucket in the meantime, so the
        answer is advisory: the bucket may be drained by somebody else before
        the deadline arrives.  Returns ``0.0`` when the tokens are already
        available.

        Args:
            tokens: Number of tokens to consider (``0 < tokens <= capacity``).

        Returns:
            A non-negative number of seconds.

        Raises:
            ValueError: If ``tokens`` is non-positive or greater than
                ``capacity``.
        """
        amount = self._validate_tokens(tokens)
        with self._lock:
            self._refill()
            deficit = amount - self._tokens - self._tolerance
            if deficit <= 0.0:
                return 0.0
            return deficit / self._rate

    # -------------------------------------------------------------- internals

    def _refill(self) -> None:
        """Credit tokens for elapsed time.  The lock must be held."""
        now = self._clock()
        elapsed = now - self._last
        if elapsed > 0.0:
            refilled = self._tokens + elapsed * self._rate
            # Clamp to capacity and advance the watermark; a backwards clock
            # (elapsed <= 0) leaves both the balance and _last untouched.
            self._tokens = refilled if refilled < self._capacity else self._capacity
            self._last = now

    def _validate_tokens(self, tokens: float) -> float:
        """Validate a purchase size and return it as a float."""
        if not tokens > 0:
            raise ValueError(f"tokens must be positive, got {tokens!r}")
        if tokens > self._capacity:
            raise ValueError(
                f"tokens must not exceed capacity {self._capacity!r}, got {tokens!r}"
            )
        return float(tokens)

    def _tolerance(self) -> float:
        """Float slack appropriate for comparisons at this bucket's scale."""
        return _EPSILON * max(1.0, self._capacity)

    # ----------------------------------------------------------------- repr

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        with self._lock:
            self._refill()
            tokens = self._tokens
        return (
            f"{type(self).__name__}(rate={self._rate!r}, "
            f"capacity={self._capacity!r}, tokens={tokens!r})"
        )
