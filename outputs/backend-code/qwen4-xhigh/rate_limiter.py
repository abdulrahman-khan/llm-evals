"""A thread-safe token bucket rate limiter.

The bucket is the classic rate-limiting abstraction: it holds at most
``capacity`` tokens, is created full, and gains tokens continuously at
``rate`` tokens per second up to ``capacity``.  Callers spend tokens with
:meth:`TokenBucket.try_acquire` and can ask -- without spending anything -- how
long they would have to wait for enough tokens to have accumulated with
:meth:`TokenBucket.wait_time`.

There is no background thread.  The stored token count is a pure function of
the tokens left after the last spend plus ``rate * elapsed_clock_time``, so an
idle bucket costs nothing and the refill is applied lazily, on the next call.

    limiter = TokenBucket(rate=100.0, capacity=1_000)  # 100 req/s, burst 1000

    if limiter.try_acquire():
        handle_request()
    else:
        time.sleep(limiter.wait_time())

Threads: every public method holds an internal mutex, so one instance may be
shared by arbitrarily many threads.  The clock is injectable purely for
testability (default :func:`time.monotonic`); it is called while the lock is
held, so a custom clock should not call back into the bucket.
"""

from __future__ import annotations

import threading
import time
from typing import Callable

__all__ = ["TokenBucket"]

# Relative slop used when comparing token counts.  Continuous refill is done in
# binary floating point, so a refill that should land on exactly `tokens` may
# land a fraction of an ulp short (e.g. rate=7.0 over 1/7 s).  The tolerance
# keeps "exactly enough tokens have arrived" from being reported as a miss.
_TOLERANCE = 1e-9


class TokenBucket:
    """A continuously refilling token bucket.

    Parameters
    ----------
    rate:
        Tokens added per second.  Must be positive; fractional values are fine.
    capacity:
        Maximum number of tokens the bucket can store.  Must be positive.
    clock:
        Zero-argument callable returning a monotonically readable time in
        seconds (any clock whose differences are meaningful).  Defaults to
        :func:`time.monotonic`.  Injectable so tests can control time.

    Notes
    -----
    * The bucket starts full.
    * Token counts are floats internally; ``tokens`` arguments may be ints or
      floats, and refills accumulate fractionally.
    * Time is only ever counted forwards.  Every clock reading is compared
      against the newest reading already seen, so a clock that jumps backwards
      (or repeats a value) contributes zero elapsed time -- the bucket neither
      gains nor loses tokens.
    * All methods are ``O(1)`` and safe to call concurrently.
    """

    __slots__ = ("_capacity", "_clock", "_last", "_lock", "_rate", "_tokens")

    def __init__(
        self,
        rate: float,
        capacity: int,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if not rate > 0:  # also rejects NaN
            raise ValueError(f"rate must be > 0, got {rate!r}")
        if not capacity > 0:  # also rejects NaN
            raise ValueError(f"capacity must be > 0, got {capacity!r}")
        if not callable(clock):
            raise TypeError(f"clock must be callable, got {clock!r}")

        self._rate = float(rate)
        self._capacity = float(capacity)
        self._clock = clock
        self._tokens = self._capacity  # the bucket starts full
        self._last = float(clock())  # high-water mark of observed clock values
        self._lock = threading.Lock()

    # ------------------------------------------------------------------ public

    def try_acquire(self, tokens: int = 1) -> bool:
        """Spend ``tokens`` tokens, if enough are available right now.

        Refills the bucket for all time elapsed since the previous call, then
        removes ``tokens`` tokens and returns ``True``.  If fewer than
        ``tokens`` are available, nothing is removed and ``False`` is returned
        (all-or-nothing: a partial spend never happens).

        Raises
        ------
        ValueError
            If ``tokens <= 0`` or ``tokens > capacity``.
        """
        with self._lock:
            self._check_tokens(tokens)
            self._refill(self._now())
            if self._tokens + _TOLERANCE < tokens:
                return False
            # Clamp: floating point may leave a ~1e-17 residue behind.
            self._tokens = max(0.0, self._tokens - tokens)
            return True

    def wait_time(self, tokens: int = 1) -> float:
        """Seconds until :meth:`try_acquire` with the same ``tokens`` succeeds.

        Returns ``0.0`` when the tokens are available immediately.  Otherwise
        it is the time needed to accumulate the deficit at ``rate`` tokens per
        second, assuming no other consumers touch the bucket in the meantime
        and assuming this bucket is not otherwise disturbed -- a caller should
        therefore treat the result as an estimate and be prepared for
        :meth:`try_acquire` to return ``False`` after sleeping it.

        Does not consume tokens (it does apply the same lazy refill, which is
        unobservable: the stored count depends only on elapsed clock time).

        Raises
        ------
        ValueError
            If ``tokens <= 0`` or ``tokens > capacity``.
        """
        with self._lock:
            self._check_tokens(tokens)
            self._refill(self._now())
            deficit = tokens - self._tokens
            if deficit <= _TOLERANCE:
                return 0.0
            return deficit / self._rate

    # --------------------------------------------------------------- internals

    def _now(self) -> float:
        """Read the injected clock.  Caller must hold ``_lock``."""
        return float(self._clock())

    def _check_tokens(self, tokens: float) -> None:
        """Validate a token amount.  Caller must hold ``_lock``."""
        if not tokens > 0:  # also rejects NaN
            raise ValueError(f"tokens must be > 0, got {tokens!r}")
        if tokens > self._capacity:
            raise ValueError(
                f"tokens ({tokens!r}) must not exceed capacity ({self._capacity!r})"
            )

    def _tokens_at(self, now: float) -> float:
        """Token count as of clock reading ``now`` (pure).

        A ``now`` that is not newer than the recorded watermark yields the
        current count unchanged, which is what makes backwards clocks inert.
        """
        if now > self._last:
            refilled = self._tokens + (now - self._last) * self._rate
            return min(self._capacity, refilled)
        return self._tokens

    def _refill(self, now: float) -> None:
        """Apply the refill up to ``now`` and advance the watermark.

        Caller must hold ``_lock``.
        """
        self._tokens = self._tokens_at(now)
        if now > self._last:
            self._last = now

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        with self._lock:
            return (
                f"{type(self).__name__}(rate={self._rate!r}, "
                f"capacity={self._capacity!r}, tokens={self._tokens!r})"
            )
