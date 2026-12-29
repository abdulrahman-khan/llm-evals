"""Import and validate a CSV export of users.

The module is self-contained (standard library only) and exposes two names:

* :class:`User` -- a frozen dataclass describing one valid record;
* :func:`import_users` -- the entry point, which turns the text of a CSV file
  into the valid users plus one error message per rejected record.
"""

from __future__ import annotations

import csv
import io
import re
from collections.abc import Sequence
from dataclasses import dataclass

__all__ = ["User", "import_users", "REQUIRED_COLUMNS", "MAX_AGE"]

_BOM = "\ufeff"

REQUIRED_COLUMNS: tuple[str, ...] = ("email", "name", "age")
"""Columns the header record must provide (matched case-insensitively)."""

MAX_AGE = 150
"""Largest accepted ``age``; the smallest accepted value is ``0``."""

_AGE_PATTERN = re.compile(r"[0-9]+")
"""Accepted spelling of an age: ASCII digits only, no sign, no decimals."""


@dataclass(frozen=True)
class User:
    """One valid record of an imported CSV file."""

    email: str
    """Lowercased email address."""

    name: str
    """Trimmed display name; never empty."""

    age: int | None
    """A value in ``0..MAX_AGE``, or ``None`` when the ``age`` field is empty."""


def _email_problem(email: str) -> str | None:
    """Return a short reason why *email* is invalid, or ``None`` when it is fine.

    An address is valid when it contains exactly one ``@``, its local part is
    not empty, and its domain part contains a ``.`` that is neither the first
    nor the last character of that part.
    """
    if email.count("@") != 1:
        return "must contain exactly one '@'"
    local, domain = email.split("@", 1)
    if not local:
        return "local part is empty"
    if not domain:
        return "domain is empty"
    if "." not in domain[1:-1]:
        return "domain has no '.' outside its first and last character"
    return None


def _column_indexes(header: Sequence[str]) -> dict[str, int]:
    """Map trimmed, lowercased header names to their column index.

    The first occurrence of a name wins and blank header cells are ignored, so
    required columns may appear in any order and extra columns may be present.
    """
    indexes: dict[str, int] = {}
    for position, raw_name in enumerate(header):
        name = raw_name.strip().lower()
        if name and name not in indexes:
            indexes[name] = position
    return indexes


def _validate(email: str, name: str, raw_age: str) -> tuple[User | None, list[str]]:
    """Validate one record whose values are already trimmed and lowercased.

    :return: ``(user, problems)`` where ``user`` is ``None`` exactly when
        ``problems`` is non-empty and holds one short human readable reason
        per problem detected in the record.
    """
    problems: list[str] = []

    if not email:
        problems.append("missing email")
    else:
        reason = _email_problem(email)
        if reason is not None:
            problems.append(f"invalid email {email!r}: {reason}")

    if not name:
        problems.append("missing name")

    age: int | None = None
    if raw_age:
        if _AGE_PATTERN.fullmatch(raw_age) is None:
            problems.append(
                f"invalid age {raw_age!r} (expected an integer 0-{MAX_AGE})"
            )
        else:
            age = int(raw_age)
            if age > MAX_AGE:
                problems.append(
                    f"age out of range: {raw_age!r} (expected 0-{MAX_AGE})"
                )

    if problems:
        return None, problems
    return User(email=email, name=name, age=age), problems


def import_users(text: str) -> tuple[list[User], list[tuple[int, str]]]:
    r"""Validate a CSV export of users.

    :param text: the full content of the CSV file.  A leading UTF-8 BOM is
        ignored and standard CSV quoting applies, so a quoted field may
        contain commas, doubled quotes and newlines.
    :return: a ``(users, errors)`` tuple.  ``users`` holds the valid records in
        input order; ``errors`` holds one ``(record_number, message)`` pair per
        rejected record, also in input order.  Record numbers count CSV
        records, the header being record 1, so the first data record is 2.
    :raises ValueError: if the text holds no record, or if the header record
        lacks one of :data:`REQUIRED_COLUMNS`.

    Every field value is trimmed of surrounding whitespace; the ``email`` value
    is additionally lowercased.  A record whose fields are all empty is skipped
    silently (it still consumes a record number), and a record with fewer
    fields than the header is rejected.  Fields beyond the header width are
    ignored.

    Examples::

        >>> users, errors = import_users(
        ...     " name , EMAIL ,Age\n"
        ...     "Ann Lee,ann@example.com,34\n"
        ...     "Bob Smith,bob@example.com,\n"
        ...     "Cy,cy@example.com,999\n"
        ...     "Ann Lee,ann@example.com,35\n"
        ... )
        >>> [user.email for user in users]
        ['ann@example.com', 'bob@example.com']
        >>> for number, message in errors:
        ...     print(number, message)
        4 age out of range: '999' (expected 0-150)
        5 duplicate email 'ann@example.com'

    A BOM, a blank record and quoted fields containing commas are fine::

        >>> text = '\ufeffemail,name,note\n\nx@y.z,"Lee, Ann","hi, Ann"\n'
        >>> import_users(text)
        ([User(email='x@y.z', name='Lee, Ann', age=None)], [])

    A short record is reported, and so is a header without all required
    columns::

        >>> _, errors = import_users("email,name,age\nx@y.z,Lee,3\noops\n")
        >>> errors
        [(4, 'incomplete record: expected 3 fields, got 1')]
        >>> import_users("email,age\nx@y.z,3\n")
        Traceback (most recent call last):
            ...
        ValueError: header is missing required column(s): name
    """
    if text.startswith(_BOM):
        text = text[1:]

    reader = csv.reader(io.StringIO(text, newline=""))

    header = next(reader, None)
    if header is None or not any(field.strip() for field in header):
        raise ValueError("import file has no header record")

    indexes = _column_indexes(header)
    missing = [name for name in REQUIRED_COLUMNS if name not in indexes]
    if missing:
        raise ValueError(
            "header is missing required column(s): " + ", ".join(missing)
        )

    email_column = indexes["email"]
    name_column = indexes["name"]
    age_column = indexes["age"]
    width = len(header)

    users: list[User] = []
    errors: list[tuple[int, str]] = []
    seen_emails: set[str] = set()

    for record_number, row in enumerate(reader, start=2):
        # A record with no content at all -- a blank line, or a line made only
        # of separators and whitespace -- is skipped silently.
        if all(not field.strip() for field in row):
            continue

        if len(row) < width:
            errors.append(
                (
                    record_number,
                    f"incomplete record: expected {width} fields, got {len(row)}",
                )
            )
            continue

        email = row[email_column].strip().lower()
        name = row[name_column].strip()
        raw_age = row[age_column].strip()

        user, problems = _validate(email, name, raw_age)
        if user is None:
            errors.append((record_number, "; ".join(problems)))
        elif email in seen_emails:
            # Only valid records "use up" an email address: the first one wins.
            errors.append((record_number, f"duplicate email {email!r}"))
        else:
            seen_emails.add(email)
            users.append(user)

    return users, errors
