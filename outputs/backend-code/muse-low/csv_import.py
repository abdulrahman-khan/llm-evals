"""Validate and import a CSV export of users.

The module uses only the Python standard library.  It is intentionally
small and dependency-free so it can be dropped into any Python 3.12
project.

Example:
    >>> users, errors = import_users("email,name,age\\na@example.com,Ana,30\\n")
    >>> users
    [User(email='a@example.com', name='Ana', age=30)]
    >>> errors
    []
"""

from __future__ import annotations

import csv
import io
import re
from dataclasses import dataclass

__all__ = ["User", "import_users"]


@dataclass(frozen=True)
class User:
    """A single validated user."""

    email: str
    name: str
    age: int | None


_REQUIRED_COLUMNS = ("email", "name", "age")
_AGE_PATTERN = re.compile(r"[0-9]+")


def _is_valid_email(email: str) -> bool:
    """Return ``True`` if *email* satisfies the import rules.

    The address must contain exactly one ``@``.  The local part must be
    non-empty, and the domain must contain at least one dot that is
    neither the first nor the last character of the domain.
    """
    if email.count("@") != 1:
        return False

    local, domain = email.split("@")
    if not local or not domain:
        return False

    return any(
        char == "." and 0 < index < len(domain) - 1
        for index, char in enumerate(domain)
    )


def import_users(text: str) -> tuple[list[User], list[tuple[int, str]]]:
    """Parse and validate CSV *text* containing user records.

    Args:
        text: The complete CSV file content.  A leading UTF-8 BOM is
            ignored.  The first record must be a header containing
            ``email``, ``name`` and ``age`` (matched case-insensitively
            after trimming whitespace, in any order).

    Returns:
        A tuple ``(users, errors)``.  ``users`` contains valid records
        in input order.  ``errors`` contains one ``(record_number,
        message)`` entry per invalid record, also in input order.
        Record numbers count CSV records, not physical lines, with the
        header as record 1.

    Raises:
        ValueError: If there is no header or a required column is
            missing.
    """
    if text.startswith("\ufeff"):
        text = text[1:]

    reader = csv.reader(io.StringIO(text))

    try:
        header = next(reader)
    except StopIteration:
        raise ValueError("missing header") from None

    # Map normalized required column names to their positions.  The
    # first occurrence wins if a column is repeated.
    column_indexes: dict[str, int] = {}
    for index, raw_name in enumerate(header):
        normalized = raw_name.strip().lower()
        if normalized in _REQUIRED_COLUMNS and normalized not in column_indexes:
            column_indexes[normalized] = index

    missing = [name for name in _REQUIRED_COLUMNS if name not in column_indexes]
    if missing:
        raise ValueError(f"missing required column(s): {', '.join(missing)}")

    email_index = column_indexes["email"]
    name_index = column_indexes["name"]
    age_index = column_indexes["age"]
    header_length = len(header)

    users: list[User] = []
    errors: list[tuple[int, str]] = []
    seen_emails: set[str] = set()

    for record_number, row in enumerate(reader, start=2):
        # csv.reader yields [] for a blank physical line; treat that
        # (and any all-whitespace row) as an all-empty record.
        trimmed_row = [field.strip() for field in row]
        if not trimmed_row or all(not field for field in trimmed_row):
            continue

        if len(row) < header_length:
            errors.append((record_number, "too few fields"))
            continue

        email = trimmed_row[email_index].lower()
        name = trimmed_row[name_index]
        age_text = trimmed_row[age_index]

        if not _is_valid_email(email):
            errors.append((record_number, "invalid email"))
            continue

        if not name:
            errors.append((record_number, "missing name"))
            continue

        age: int | None
        if not age_text:
            age = None
        elif _AGE_PATTERN.fullmatch(age_text) is None:
            errors.append((record_number, "invalid age"))
            continue
        else:
            age = int(age_text)
            if not 0 <= age <= 150:
                errors.append((record_number, "age out of range"))
                continue

        if email in seen_emails:
            errors.append((record_number, "duplicate email"))
            continue

        seen_emails.add(email)
        users.append(User(email=email, name=name, age=age))

    return users, errors
