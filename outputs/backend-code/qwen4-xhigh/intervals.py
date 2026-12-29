"""Integer interval sets over half-open ranges ``[start, end)``.

An *interval* is a pair ``(start, end)`` of integers denoting the half-open
range of integers ``x`` with ``start <= x < end``.  Empty intervals
(``start == end``) contain no integers and are ignored by every function;
an interval with ``start > end`` is malformed and raises :exc:`ValueError`.

All functions here accept any :class:`~collections.abc.Iterable` of intervals
-- generators included -- tolerate unsorted input and duplicates, never mutate
their arguments, and run in ``O(n log n)`` time, so 200,000 intervals are
handled in well under a second.

The canonical form of a result (and of the argument of every function) is a
sorted list of disjoint, non-adjacent intervals: for consecutive parts
``(s1, e1)`` and ``(s2, e2)`` it always holds that ``e1 < s2``.

Examples:
    >>> merge(iter([(3, 5), (1, 3)]))
    [(1, 5)]
    >>> merge([(1, 3), (1, 3), (3, 5)])
    [(1, 5)]
    >>> subtract([(0, 10)], (x, x + 1) for x in (2, 4, 6))
    [(0, 2), (3, 4), (5, 6), (7, 10)]
    >>> total_length([(0, 3), (2, 8), (20, 25)])
    13
    >>> merge([(3, 1)])
    Traceback (most recent call last):
        ...
    ValueError: interval (3, 1) has start > end
"""

from __future__ import annotations

from collections.abc import Iterable, Iterator

__all__ = ["Interval", "merge", "subtract", "total_length"]

Interval = tuple[int, int]
"""A half-open integer interval ``[start, end)`` with ``start <= end``."""


def _normalize(intervals: Iterable[Interval]) -> list[Interval]:
    """Return *intervals* validated, with empty intervals dropped and sorted.

    Args:
        intervals: An iterable of ``(start, end)`` pairs, in any order.

    Returns:
        A new list of non-empty intervals sorted ascending by ``start``.

    Raises:
        ValueError: If any interval has ``start > end``.
        TypeError: If an element is not a pair of items.

    Examples:
        >>> _normalize([(3, 5), (0, 2), (1, 1)])
        [(0, 2), (3, 5)]
        >>> _normalize([(2, 1)])
        Traceback (most recent call last):
            ...
        ValueError: interval (2, 1) has start > end
        >>> _normalize([42])
        Traceback (most recent call last):
            ...
        TypeError: interval must be a 2-element sequence, got 42
    """
    normalized: list[Interval] = []
    append = normalized.append
    for interval in intervals:
        try:
            start, end = interval
        except (TypeError, ValueError) as exc:
            raise TypeError(
                f"interval must be a 2-element sequence, got {interval!r}"
            ) from exc
        if start > end:
            raise ValueError(f"interval {interval!r} has start > end")
        if start < end:  # empty intervals carry no points
            append((start, end))
    normalized.sort()
    return normalized


def _runs(intervals: Iterable[Interval]) -> Iterator[Interval]:
    """Lazily yield the merged, disjoint, non-adjacent intervals of *intervals*.

    This is the shared engine behind :func:`merge` and :func:`total_length`.
    """
    current: Interval | None = None
    for start, end in _normalize(intervals):
        if current is None:
            current = (start, end)
            continue
        current_start, current_end = current
        if start > current_end:
            # ``start == current_end`` means touching, so it merges instead.
            yield current
            current = (start, end)
        elif end > current_end:
            current = (current_start, end)
        # Otherwise [start, end) is contained in the current run: ignore it.
    if current is not None:
        yield current


def merge(intervals: Iterable[Interval]) -> list[Interval]:
    """Merge overlapping and touching intervals into disjoint, non-adjacent parts.

    The result covers exactly the union of the input and is the canonical
    form used as the return value of every function in this module.

    Args:
        intervals: Any iterable of ``(start, end)`` pairs.  It may be
            unsorted, may contain duplicates or empty intervals, may be a
            one-shot iterator, and is never mutated.

    Returns:
        A sorted list of disjoint, non-adjacent intervals.

    Raises:
        ValueError: If any interval has ``start > end``.

    Examples:
        >>> merge([(1, 3), (3, 5)])          # touching intervals combine
        [(1, 5)]
        >>> merge([(5, 7), (1, 3), (3, 4)])  # order and duplicates are fine
        [(1, 7)]
        >>> merge([(1, 3), (4, 6)])          # a hole keeps them apart
        [(1, 3), (4, 6)]
        >>> merge([(2, 2), (0, 0)])          # empties vanish
        []
        >>> merge([(3, 1)])
        Traceback (most recent call last):
            ...
        ValueError: interval (3, 1) has start > end
    """
    return list(_runs(intervals))


def subtract(
    base: Iterable[Interval], remove: Iterable[Interval]
) -> list[Interval]:
    """Return the merged form of the points in *base* that are not in *remove*.

    Both arguments are read as the union of their intervals; the result is
    the canonical form of ``base \\ remove``.  A single two-pointer sweep over
    the merged sides keeps this linear in the input size, on top of the
    ``O(n log n)`` normalization.

    Args:
        base: The interval set to remove from.
        remove: The interval set to subtract from it.

    Returns:
        A sorted list of disjoint, non-adjacent intervals.

    Raises:
        ValueError: If any interval of *base* or *remove* has ``start > end``.

    Examples:
        >>> subtract([(0, 10)], [(2, 4), (6, 7)])
        [(0, 2), (4, 6), (7, 10)]
        >>> subtract([(0, 5), (7, 9)], [(1, 8)])
        [(0, 1), (8, 9)]
        >>> subtract([(0, 5)], [(0, 5)])
        []
        >>> subtract([(0, 5), (9, 9)], [(10, 11)])
        [(0, 5)]
        >>> subtract([], [(0, 1)])
        []
        >>> subtract([(0, 2)], [(1, 0)])
        Traceback (most recent call last):
            ...
        ValueError: interval (1, 0) has start > end
    """
    base_parts = merge(base)
    remove_parts = merge(remove)
    if not remove_parts:
        return base_parts

    result: list[Interval] = []
    n_remove = len(remove_parts)
    remove_index = 0

    for b_start, b_end in base_parts:
        # Every point in [b_start, cursor) is settled: it is either already
        # emitted into `result` or covered by `remove`.  Removals are consumed
        # as the cursor advances, so the sweep stays linear overall.
        cursor = b_start
        while remove_index < n_remove:
            r_start, r_end = remove_parts[remove_index]
            if r_start >= b_end:
                break  # no later removal can reach into this base part
            if r_end <= cursor:
                # Entirely behind the cursor.  Note cursor < b_end here, so
                # the removal is spent -- including stragglers left pointing
                # mid-base-part by an earlier iteration's early exit.
                remove_index += 1
                continue
            if r_start > cursor:
                result.append((cursor, r_start))  # gap between removals
            cursor = r_end  # r_end > cursor, so the cursor moves forward
            if cursor >= b_end:
                # The rest of this base part is covered; leave the pointer on
                # the straddling removal for the next base part to handle.
                break
        if cursor < b_end:
            result.append((cursor, b_end))

    return result


def total_length(intervals: Iterable[Interval]) -> int:
    """Return the number of integers covered by the union of *intervals*.

    Overlapping and duplicate intervals are counted once; empty intervals
    contribute nothing.

    Args:
        intervals: Any iterable of ``(start, end)`` pairs; it is not mutated.

    Returns:
        The cardinality of ``merge(intervals)``, i.e. its total length.

    Raises:
        ValueError: If any interval has ``start > end``.

    Examples:
        >>> total_length([(0, 3), (2, 8), (20, 25)])
        13
        >>> total_length(iter([(0, 3), (2, 8)]))
        8
        >>> total_length([(4, 4), (-3, -3)])
        0
        >>> total_length([])
        0
        >>> total_length([(-5, 0)])
        5
    """
    return sum(end - start for start, end in _runs(intervals))


if __name__ == "__main__":
    import doctest

    _failed, _attempted = doctest.testmod()
    raise SystemExit(1 if _failed else 0)
