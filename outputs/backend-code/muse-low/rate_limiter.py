"""Thread-safe token bucket rate limiter.

Standard library only. Tokens are refilled continuously based on an
injectable monotonic clock, with fractional accumulation.
"""

from __future__ import annotations

import threading
import time
from typing import Callable

__all__ = ["TokenBucket"]


class TokenBucket:
    """A thread-safe token bucket.

    Args:
        rate: Tokens added per second (continuous refill).
            Must be greater than zero.
        capacity: Maximum number of tokens that can be stored.
            Must be greater than zero. The bucket starts full.
        clock: Zero-argument callable returning the current time in
            seconds. Injectable for testing. Defaults to
            :func:`time.monotonic`.
    """

    def __init__(
        self,
        rate: float,
        capacity: int,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if rate <= 0:
            raise ValueError("rate must be greater than 0")
        if capacity <= 0:
            raise ValueError("capacity must be greater than 0")

        self._rate = float(rate)
        self._capacity = float(capacity)
        self._clock = clock
        self._lock = threading.Lock()
        # Bucket starts full.
        self._tokens = float(capacity)
        # Latest clock value seen. Only forward movement refills.
        self._last_seen = float(clock())

    def _validate_tokens(self, tokens: int) -> None:
        if tokens <= 0:
            raise ValueError("tokens must be greater than 0")
        if tokens > self._capacity:
            raise ValueError("tokens must not exceed capacity")

    def _refill_locked(self) -> None:
        """Refill based on elapsed time. Caller must hold ``self._lock``.

        A backwards clock adds/removes nothing and does not move the
        reference point backwards; only time past the latest value
        already seen counts.
        """
        now = float(self._clock())
        if now > self._last_seen:
            elapsed = now - self._last_seen
            self._last_seen = now
            self._tokens = min(
                self._capacity,
                self._tokens + elapsed * self._rate,
            )
        # now <= self._last_seen: ignore; keep _last_seen unchanged.

    def try_acquire(self, tokens: int = 1) -> bool:
        """Attempt to remove ``tokens`` from the bucket.

        Refills based on elapsed clock time first. Returns ``True``
        and removes the tokens if enough are available; otherwise
        removes nothing and returns ``False``.
        """
        self._validate_tokens(tokens)
        with self._lock:
            self._refill_locked()
            if self._tokens >= tokens:
                self._tokens -= tokens
                return True
            return False

    def wait_time(self, tokens: int = 1) -> float:
        """Seconds until ``try_acquire(tokens)`` would succeed.

        Assumes no other consumers. Returns ``0.0`` if it would
        succeed now. Does not consume tokens.
        """
        self._validate_tokens(tokens)
        with self._lock:
            self._refill_locked()
            if self._tokens >= tokens:
                return 0.0
            deficit = tokens - self._tokens
            return deficit / self._rate
