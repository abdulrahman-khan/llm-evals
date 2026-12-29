"""Utilities for working with sets of integer intervals.

Intervals are represented as ``(start, end)`` tuples denoting the
half-open range ``[start, end)``.  Empty intervals (``start == end``)
contain no points and are ignored; intervals with ``start > end`` are
invalid and raise :class:`ValueError`.

All public functions accept any iterable of intervals (including
generators), do not mutate their inputs, and return merged results
as sorted lists of disjoint, non-adjacent intervals.
"""

from collections.abc import Iterable

__all__ = ["merge", "subtract", "total_length"]


def merge(intervals: Iterable[tuple[int, int]]) -> list[tuple[int, int]]:
    """Return the union of *intervals* in merged form.

    The result is a sorted list of disjoint, non-adjacent intervals.
    Overlapping and touching intervals are combined, e.g.
    ``[(1, 3), (3, 5)]`` becomes ``[(1, 5)]``.

    Args:
        intervals: An iterable of ``(start, end)`` tuples.

    Returns:
        A new sorted list of merged intervals.

    Raises:
        ValueError: If any interval has ``start > end``.

    Examples:
        >>> merge([(3, 5), (1, 3), (10, 12)])
        [(1, 5), (10, 12)]
        >>> merge([(1, 2), (2, 2), (4, 4)])
        [(1, 2)]
    """
    cleaned: list[tuple[int, int]] = []
    append = cleaned.append

    for start, end in intervals:
        if start > end:
            raise ValueError(
                f"interval start {start!r} is greater than end {end!r}"
            )
        if start != end:
            append((start, end))

    if not cleaned:
        return []

    cleaned.sort()

    merged: list[tuple[int, int]] = []
    merged_append = merged.append

    iterator = iter(cleaned)
    cur_start, cur_end = next(iterator)

    for start, end in iterator:
        # ``start <= cur_end`` covers both overlap and adjacency:
        # touching half-open intervals form one contiguous range.
        if start <= cur_end:
            if end > cur_end:
                cur_end = end
        else:
            merged_append((cur_start, cur_end))
            cur_start, cur_end = start, end

    merged_append((cur_start, cur_end))
    return merged


def subtract(
    base: Iterable[tuple[int, int]],
    remove: Iterable[tuple[int, int]],
) -> list[tuple[int, int]]:
    """Return the points in *base* that are not in *remove*.

    Both arguments are first merged, then a linear two-pointer sweep
    removes every point covered by *remove* from *base*.

    Args:
        base: An iterable of ``(start, end)`` tuples.
        remove: An iterable of ``(start, end)`` tuples to remove.

    Returns:
        A new sorted list of disjoint, non-adjacent intervals.

    Raises:
        ValueError: If any interval in either argument has
            ``start > end``.

    Examples:
        >>> subtract([(1, 10)], [(3, 5), (8, 12)])
        [(1, 3), (5, 8)]
        >>> subtract([(1, 3), (3, 5)], [(2, 4)])
        [(1, 2), (4, 5)]
    """
    base_merged = merge(base)
    remove_merged = merge(remove)

    if not base_merged:
        return []
    if not remove_merged:
        return base_merged

    result: list[tuple[int, int]] = []
    result_append = result.append

    remove_len = len(remove_merged)
    remove_index = 0

    for base_start, base_end in base_merged:
        # Skip removal intervals ending at or before this base
        # interval; they cannot cover any of its points.
        while (
            remove_index < remove_len
            and remove_merged[remove_index][1] <= base_start
        ):
            remove_index += 1

        cursor = base_start
        index = remove_index

        while (
            index < remove_len
            and remove_merged[index][0] < base_end
            and cursor < base_end
        ):
            remove_start, remove_end = remove_merged[index]
            if remove_start > cursor:
                # ``remove_start < base_end`` is guaranteed by the
                # loop condition, so this piece lies inside base.
                result_append((cursor, remove_start))
            if remove_end > cursor:
                cursor = remove_end
            index += 1

        if cursor < base_end:
            result_append((cursor, base_end))

    return result


def total_length(intervals: Iterable[tuple[int, int]]) -> int:
    """Return the size of the union of *intervals*.

    Overlapping and duplicate intervals are counted only once.

    Args:
        intervals: An iterable of ``(start, end)`` tuples.

    Returns:
        The total number of integer points covered by the union.

    Raises:
        ValueError: If any interval has ``start > end``.

    Examples:
        >>> total_length([(1, 3), (2, 5), (10, 11)])
        5
        >>> total_length([])
        0
    """
    return sum(end - start for start, end in merge(intervals))
