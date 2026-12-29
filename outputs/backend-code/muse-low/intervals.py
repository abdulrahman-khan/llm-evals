"""Integer interval sets using half-open intervals ``[start, end)``.

This module provides three operations on collections of integer intervals:

* :func:`merge` -- compute the union as sorted, disjoint, non-adjacent
  intervals.
* :func:`subtract` -- compute the set difference of two interval sets.
* :func:`total_length` -- compute the cardinality (total covered length)
  of the union of an interval set.

All functions accept any iterable of ``(start, end)`` pairs (including
generators), do not mutate their inputs, ignore empty intervals
(``start == end``), and raise :class:`ValueError` for any interval with
``start > end``.  All operations run in ``O(n log n)`` time, dominated by
sorting.
"""

from __future__ import annotations

from collections.abc import Iterable

__all__ = ["merge", "subtract", "total_length"]


def _normalize(intervals: Iterable[tuple[int, int]]) -> list[tuple[int, int]]:
    """Validate, filter empty intervals, and sort ``intervals``.

    Returns a new list of ``(start, end)`` tuples with ``start < end``,
    sorted by ``(start, end)``.  The input iterable is consumed exactly
    once and is never mutated.
    """
    normalized: list[tuple[int, int]] = []
    for interval in intervals:
        start, end = interval
        if start > end:
            raise ValueError(
                f"invalid interval ({start!r}, {end!r}): start must be <= end"
            )
        if start != end:
            normalized.append((start, end))
    normalized.sort()
    return normalized


def _merge_sorted(
    sorted_intervals: list[tuple[int, int]],
) -> list[tuple[int, int]]:
    """Merge an already validated, sorted list of non-empty intervals.

    Overlapping or touching intervals (``next.start <= current.end``)
    are combined, so the result contains only disjoint, non-adjacent
    intervals in sorted order.
    """
    merged: list[tuple[int, int]] = []
    for start, end in sorted_intervals:
        if merged and start <= merged[-1][1]:
            # Overlaps or touches the current interval: extend it if needed.
            if end > merged[-1][1]:
                merged[-1] = (merged[-1][0], end)
        else:
            merged.append((start, end))
    return merged


def merge(intervals: Iterable[tuple[int, int]]) -> list[tuple[int, int]]:
    """Return the union of ``intervals`` as merged intervals.

    The result is a sorted list of disjoint, non-adjacent half-open
    intervals covering exactly the same points as the input.  Overlapping
    and touching intervals are combined, e.g.
    ``[(1, 3), (3, 5)] -> [(1, 5)]``.

    Empty intervals (``start == end``) are ignored.  Raises
    :class:`ValueError` if any interval has ``start > end``.
    """
    return _merge_sorted(_normalize(intervals))


def subtract(
    base: Iterable[tuple[int, int]],
    remove: Iterable[tuple[int, int]],
) -> list[tuple[int, int]]:
    """Return the points in ``base`` that are not in ``remove``.

    Both arguments are treated as sets of points (their unions), and the
    result is returned in merged form: sorted, disjoint, and
    non-adjacent.  Raises :class:`ValueError` if any interval in either
    argument has ``start > end``.
    """
    base_merged = merge(base)
    remove_merged = merge(remove)

    result: list[tuple[int, int]] = []
    j = 0  # Index into remove_merged.
    num_remove = len(remove_merged)

    for start, end in base_merged:
        cursor = start  # Start of the not-yet-processed remainder.
        # Skip removal intervals that end at or before the cursor.
        while j < num_remove and remove_merged[j][1] <= cursor:
            j += 1

        k = j
        while k < num_remove and remove_merged[k][0] < end:
            rem_start, rem_end = remove_merged[k]
            if rem_start > cursor:
                # Uncovered segment before this removal interval.
                result.append((cursor, min(rem_start, end)))
            if rem_end > cursor:
                cursor = rem_end
            if cursor >= end:
                break
            k += 1

        if cursor < end:
            result.append((cursor, end))

    return result


def total_length(intervals: Iterable[tuple[int, int]]) -> int:
    """Return the size of the union of ``intervals``.

    Overlapping and duplicate intervals are counted only once.  Empty
    intervals contribute nothing.  Raises :class:`ValueError` if any
    interval has ``start > end``.
    """
    return sum(end - start for start, end in merge(intervals))
