"""Import and validate a CSV export of users.

The module exposes a single entry point, :func:`import_users`, which takes the
full text of a CSV file and returns the list of valid :class:`User` objects
(together with the errors found in the invalid records).

Example::

    >>> users, errors = import_users(
    ...     "name,EMAIL,age\\n"
    ...     'Doe, Jane,"Jane,J.",30\\n'
    ...     "Bob,,40\\n"
    ... )
    >>> [u.email for u in users]
    ['jane@example.net']  # doctest: +SKIP
    >>> errors  # doctest: +SKIP
    [(3, 'invalid email: expected exactly one \'@\'')]
"""

from __future__ import annotations

import csv
import io
from dataclasses import dataclass

__all__ = ["User", "import_users"]


# --------------------------------------------------------------------------- #
# Public types
# --------------------------------------------------------------------------- #
@dataclass(frozen=True)
class User:
    """A validated user record.

    Attributes:
        email: Lowercased e-mail address.
        name: Human readable name (never empty).
        age: Age in years, or ``None`` when the column was empty.
    """

    email: str
    name: str
    age: int | None


# --------------------------------------------------------------------------- #
# Configuration
# --------------------------------------------------------------------------- #
_BOM = "\ufeff"
_REQUIRED_COLUMNS = ("email", "name", "age")
_MIN_AGE = 0
_MAX_AGE = 150
_DIGITS = frozenset("0123456789")


# --------------------------------------------------------------------------- #
# Public API
# --------------------------------------------------------------------------- #
def import_users(text: str) -> tuple[list[User], list[tuple[int, str]]]:
    """Validate a CSV export of users.

    Args:
        text: The full CSV file content.  Standard CSV quoting rules apply
            (quoted fields may contain commas, doubled quotes and newlines).
            A leading UTF-8 BOM is ignored.  The first record is the header,
            which must contain the columns ``email``, ``name`` and ``age``
            (case-insensitive, surrounded whitespace ignored, any order);
            extra columns are ignored.

    Returns:
        A pair ``(users, errors)`` where ``users`` holds the valid records in
        input order and ``errors`` holds one ``(record_number, message)`` pair
        per invalid record, in input order.  Record numbers count CSV records
        (not physical lines) with the header as record 1, so the first data
        record is 2.  Records whose fields are all empty are skipped silently
        and produce neither a user nor an error.

    Raises:
        ValueError: If the text contains no header record, or if the header
            lacks one of the required columns.
    """

    rows = _read_records(text)
    if not rows:
        raise ValueError("no header record found in CSV export")

    index, width = _header_layout(rows[0])

    users: list[User] = []
    errors: list[tuple[int, str]] = []
    seen_emails: set[str] = set()

    for record_number, fields in enumerate(rows[1:], start=2):
        if all(not field.strip() for field in fields):
            continue

        user, message = _parse_record(fields, index, width, seen_emails)
        if message is None:
            assert user is not None
            users.append(user)
            seen_emails.add(user.email)
        else:
            errors.append((record_number, message))

    return users, errors


# --------------------------------------------------------------------------- #
# Parsing helpers
# --------------------------------------------------------------------------- #
def _read_records(text: str) -> list[list[str]]:
    """Split CSV text into records, ignoring a leading BOM."""

    if text.startswith(_BOM):
        text = text[len(_BOM) :]
    if not text.strip():
        return []
    return list(csv.reader(io.StringIO(text, newline="")))


def _header_layout(header: list[str]) -> tuple[dict[str, int], int]:
    """Map normalised column names to positions.

    Returns:
        The mapping and the number of columns in the header.

    Raises:
        ValueError: If a required column is absent from the header.
    """

    index: dict[str, int] = {}
    for position, raw in enumerate(header):
        key = raw.strip().lower()
        if key and key not in index:  # first occurrence wins
            index[key] = position

    missing = [name for name in _REQUIRED_COLUMNS if name not in index]
    if missing:
        raise ValueError(
            "header is missing required column(s): " + ", ".join(missing)
        )
    return index, len(header)


def _parse_record(
    fields: list[str],
    index: dict[str, int],
    width: int,
    seen_emails: set[str],
) -> tuple[User | None, str | None]:
    """Parse a single data record.

    Returns:
        ``(user, None)`` when the record is valid, otherwise ``(None, message)``
        describing the first problem found.
    """

    if len(fields) < width:
        return None, f"expected at least {width} fields, got {len(fields)}"

    email, message = _parse_email(fields[index["email"]])
    if message is None:
        name, message = _parse_name(fields[index["name"]])
    if message is None:
        age, message = _parse_age(fields[index["age"]])
    if message is None and email in seen_emails:
        message = f"duplicate email {email!r}"

    if message is not None:
        return None, message
    return User(email=email, name=name, age=age), None


def _parse_email(raw: str) -> tuple[str, str | None]:
    """Validate an e-mail address and return it lowercased."""

    email = raw.strip().lower()
    if email.count("@") != 1:
        return "", "invalid email: expected exactly one '@'"
    local, _, domain = email.partition("@")
    if not local:
        return "", "invalid email: empty local part"
    if "." not in domain[1:-1]:  # a '.' that is neither first nor last
        return "", "invalid email: invalid domain"
    return email, None


def _parse_name(raw: str) -> tuple[str, str | None]:
    """Validate a name (must be non-empty after trimming)."""

    name = raw.strip()
    if not name:
        return "", "empty name"
    return name, None


def _parse_age(raw: str) -> tuple[int | None, str | None]:
    """Validate an optional age (digits only, 0-150 inclusive)."""

    value = raw.strip()
    if not value:
        return None, None
    if not all(char in _DIGITS for char in value):
        return None, f"invalid age {value!r}: expected a whole number"
    age = int(value)
    if not _MIN_AGE <= age <= _MAX_AGE:
        return None, f"age {age} out of range {_MIN_AGE}-{_MAX_AGE}"
    return age, None
