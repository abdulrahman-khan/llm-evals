"""Integer interval sets represented as half-open ranges.

An *interval* is a tuple ``(start, end)`` and denotes the half-open range
``[start, end)`` — that is, the set of integers ``{start, ..., end - 1}``.
Intervals with ``start == end`` are empty and are ignored everywhere;
intervals with ``start > end`` are invalid and raise :exc:`ValueError`.

Every public function accepts an arbitrary iterable of intervals (lists,
tuples, generators, ...) in any order, with arbitrary duplicates, and never
mutates its arguments.  Each function runs in ``O(n log n)`` time and
``O(n)`` space, dominated by sorting the input.

Examples
--------
>>> merge([(1, 3), (3, 5), (2, 2), (0, 1)])
[(0, 5)]
>>> subtract([(0, 10)], [(2, 3), (5, 7)])
[(0, 2), (3, 5), (7, 10)]
>>> total_length([(0, 2), (2, 4), (-5, -1)])
6
"""

from __future__ import annotations

from collections.abc import Iterable

__all__ = ["merge", "subtract", "total_length"]

#: A single interval: the half-open range ``[start, end)``.
Interval = tuple[int, int]


def _normalize(intervals: Iterable[Interval], *, argument: str) -> list[Interval]:
    """Validate, drop empties and sort ``intervals`` into a fresh list.

    Each element must unpack into exactly two values with ``start <= end``.
    Empty intervals (``start == end``) are discarded.  The returned list is
    freshly built, so the caller's data is never mutated.
    """
    normalized: list[Interval] = []
    append = normalized.append
    for index, interval in enumerate(intervals):
        try:
            start, end = interval
        except (TypeError, ValueError) as exc:
            raise ValueError(
                f"{argument}[{index}] must be a (start, end) pair, got {interval!r}"
            ) from exc
        if start > end:
            raise ValueError(
                f"{argument}[{index}] has start > end: {interval!r}"
            )
        if start < end:
            append((start, end))
    normalized.sort()
    return normalized


def _merge_sorted(sorted_intervals: list[Interval]) -> list[Interval]:
    """Merge an already sorted list into disjoint, non-adjacent intervals."""
    merged: list[Interval] = []
    for start, end in sorted_intervals:
        if merged and start <= merged[-1][1]:
            last_start, last_end = merged[-1]
            if end > last_end:
                merged[-1] = (last_start, end)
        else:
            merged.append((start, end))
    return merged


def _merge(intervals: Iterable[Interval]) -> list[Interval]:
    """Shared implementation of :func:`merge`."""
    return _merge_sorted(_normalize(intervals, argument="intervals"))


def merge(intervals: Iterable[Interval]) -> list[Interval]:
    """Merge intervals into their canonical disjoint form.

    The result is sorted by start, contains no overlaps and no touching
    intervals, and covers exactly the union of the input (empty intervals of
    the input are irrelevant to the union).

    >>> merge([(1, 3), (3, 5)])
    [(1, 5)]
    >>> merge([(5, 8), (0, 2), (2, 5), (4, 4)])
    [(0, 8)]
    >>> merge([])
    []
    >>> merge([(3, 1)])
    Traceback (most recent call last):
        ...
    ValueError: intervals[0] has start > end: (3, 1)
    """
    return _merge(intervals)


def subtract(base: Iterable[Interval], remove: Iterable[Interval]) -> list[Interval]:
    """Return the merged form of ``base`` with the points of ``remove`` taken out.

    >>> subtract([(0, 10)], [(2, 3), (5, 7)])
    [(0, 2), (3, 5), (7, 10)]
    >>> subtract([(0, 5)], [(9, 12)])
    [(0, 5)]
    >>> subtract([(0, 5), (7, 9)], [(0, 5)])
    [(7, 9)]
    >>> subtract([(0, 5)], [(0, 5)])
    []
    """
    base_sorted = _normalize(base, argument="base")
    remove_sorted = _normalize(remove, argument="remove")

    result: list[Interval] = []
    append = result.append

    j = 0
    n_remove = len(remove_sorted)
    for base_start, base_end in base_sorted:
        # Both sides are sorted and internally disjoint, so the split pointer
        # only ever moves forward: total work is linear.
        while j < n_remove and remove_sorted[j][1] <= base_start:
            j += 1
        k = j
        cursor = base_start
        while k < n_remove and remove_sorted[k][0] < base_end:
            remove_start, remove_end = remove_sorted[k]
            if remove_start > cursor:
                append((cursor, remove_start))
            cursor = remove_end
            k += 1
        if cursor < base_end:
            append((cursor, base_end))

    return result


def total_length(intervals: Iterable[Interval]) -> int:
    """Return the number of distinct integers covered by ``intervals``.

    Empty and overlapping intervals count once; touching intervals contribute
    additively, since ``total_length([(0, 2), (2, 4)]) == 4``.

    >>> total_length([(0, 2), (2, 4)])
    4
    >>> total_length([(0, 10), (3, 5), (7, 20)])
    20
    >>> total_length(iter([]))
    0
    """
    return sum(end - start for start, end in _merge_sorted(
        _normalize(intervals, argument="intervals")
    ))


if __name__ == "__main__":  # pragma: no cover
    import doctest

    doctest.testmod()
