"""Thread-safe token bucket rate limiter.

The bucket is refilled continuously at ``rate`` tokens per second,
up to ``capacity`` stored tokens.  It starts full.  All public
methods are safe to call concurrently from many threads, and time
is obtained from an injectable ``clock`` callable so tests can
control the passage of time deterministically.
"""

from __future__ import annotations

import math
import threading
import time
from collections.abc import Callable
from numbers import Real

__all__ = ["TokenBucket"]

# Tolerance for floating-point refill arithmetic.  This makes e.g.
# ``rate=3`` after ``1 / 3`` seconds reliably yield one token even
# though binary floating point may represent the result as
# ``0.9999999999999999``.  It is far smaller than any meaningful
# token deficit, so it never grants a token that is not (within
# rounding error) actually present.
_EPSILON = 1e-9


class TokenBucket:
    """A thread-safe token bucket.

    Parameters:
        rate: Number of tokens added per second.  Must be finite
            and greater than zero.  Refills are continuous and may
            result in fractional tokens.
        capacity: Maximum number of tokens that may be stored.
            Must be finite and greater than zero.
        clock: Zero-argument callable returning the current time
            in seconds.  Defaults to :func:`time.monotonic`.

    The bucket starts full.  If the clock ever moves backwards,
    refill only counts time past the latest clock value already
    seen; a backwards reading neither adds nor removes tokens.
    """

    __slots__ = ("_capacity", "_clock", "_last_refill", "_lock", "_rate", "_tokens")

    def __init__(
        self,
        rate: float,
        capacity: int,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if isinstance(rate, bool) or not isinstance(rate, Real):
            raise TypeError("rate must be a real number")
        if not math.isfinite(rate) or rate <= 0:
            raise ValueError("rate must be greater than zero")

        if isinstance(capacity, bool) or not isinstance(capacity, Real):
            raise TypeError("capacity must be a real number")
        if not math.isfinite(capacity) or capacity <= 0:
            raise ValueError("capacity must be greater than zero")

        if not callable(clock):
            raise TypeError("clock must be callable")

        self._rate = float(rate)
        self._capacity = float(capacity)
        self._tokens = self._capacity
        self._clock = clock
        self._lock = threading.Lock()
        # Baseline for refill calculations: the latest clock value
        # seen so far.  It only ever moves forwards.
        self._last_refill = float(clock())

    def try_acquire(self, tokens: int = 1) -> bool:
        """Attempt to consume ``tokens`` from the bucket.

        The bucket is first refilled based on elapsed clock time.
        If at least ``tokens`` are available they are removed and
        ``True`` is returned; otherwise nothing is removed and
        ``False`` is returned.

        Raises:
            ValueError: If ``tokens <= 0`` or ``tokens > capacity``.
        """
        amount = self._validate_tokens(tokens)
        with self._lock:
            self._refill_locked(float(self._clock()))
            if self._tokens + _EPSILON >= amount:
                self._tokens = max(0.0, self._tokens - amount)
                return True
            return False

    def wait_time(self, tokens: int = 1) -> float:
        """Return seconds until ``try_acquire(tokens)`` would succeed.

        The bucket is refilled based on elapsed clock time, but no
        tokens are consumed.  Returns ``0.0`` if ``tokens`` are
        already available, assuming no other consumers act in the
        meantime.

        Raises:
            ValueError: If ``tokens <= 0`` or ``tokens > capacity``.
        """
        amount = self._validate_tokens(tokens)
        with self._lock:
            self._refill_locked(float(self._clock()))
            if self._tokens + _EPSILON >= amount:
                return 0.0
            return (amount - self._tokens) / self._rate

    def _refill_locked(self, now: float) -> None:
        """Refill based on ``now``.  Caller must hold ``_lock``.

        Only time past the latest clock value already seen counts.
        A repeated or backwards clock reading adds no tokens and
        leaves ``_last_refill`` unchanged.
        """
        if now > self._last_refill:
            elapsed = now - self._last_refill
            self._tokens = min(
                self._capacity,
                self._tokens + elapsed * self._rate,
            )
            self._last_refill = now

    def _validate_tokens(self, tokens: int) -> float:
        """Validate ``tokens`` and return it as a float."""
        if isinstance(tokens, bool) or not isinstance(tokens, Real):
            raise TypeError("tokens must be a real number")
        if not math.isfinite(tokens):
            raise ValueError("tokens must be finite")
        if tokens <= 0 or tokens > self._capacity:
            raise ValueError(
                f"tokens must be greater than 0 and at most {self._capacity:g}"
            )
        return float(tokens)

    def __repr__(self) -> str:
        capacity = (
            int(self._capacity) if self._capacity.is_integer() else self._capacity
        )
        return f"{type(self).__name__}(rate={self._rate!r}, capacity={capacity!r})"
