"""Validation and import of user records from CSV text.

The module uses only the Python standard library and is intended to
be imported as::

    from csv_import import User, import_users

    users, errors = import_users(text)
"""

import csv
import io
from dataclasses import dataclass

__all__ = ["User", "import_users"]


_REQUIRED_COLUMNS = ("email", "name", "age")
_BOM = "\ufeff"


@dataclass(frozen=True)
class User:
    """A validated user record."""

    email: str
    name: str
    age: int | None


def _is_valid_email(email: str) -> bool:
    """Return whether *email* satisfies the required format.

    The address must contain exactly one ``@``. The local part must
    be non-empty, and the domain part must contain a ``.`` that is
    neither its first nor its last character.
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


def _parse_age(raw_age: str) -> int | None:
    """Parse an age value, returning ``None`` for an empty value.

    Raise ``ValueError`` if the value is not composed solely of
    ASCII digits or is outside the inclusive range 0--150.
    """

    if raw_age == "":
        return None

    if not all("0" <= char <= "9" for char in raw_age):
        raise ValueError("invalid age")

    # Strip leading zeroes before converting. This makes the range
    # check robust for values with arbitrarily many digits, avoiding
    # Python's limit on the number of digits in an int conversion.
    normalized = raw_age.lstrip("0") or "0"

    if len(normalized) > 3:
        raise ValueError("invalid age")

    age = int(normalized)
    if age > 150:
        raise ValueError("invalid age")

    return age


def import_users(text: str) -> tuple[list[User], list[tuple[int, str]]]:
    """Import and validate users from CSV *text*.

    The first CSV record must be a header containing the columns
    ``email``, ``name``, and ``age``. Header names are matched
    case-insensitively after trimming whitespace, and may appear in
    any order. Extra columns are ignored.

    Return a tuple ``(users, errors)``. ``users`` contains the valid
    records in input order. ``errors`` contains one
    ``(record_number, message)`` entry for each invalid record, also
    in input order. Record numbers count CSV records, with the
    header as record 1.

    Raise ``ValueError`` if there is no header or if a required
    column is missing.
    """

    text = text.removeprefix(_BOM)

    reader = csv.reader(io.StringIO(text, newline=""))

    try:
        header_row = next(reader)
    except StopIteration:
        raise ValueError("missing header row") from None

    normalized_header = [field.strip().lower() for field in header_row]

    column_indexes: dict[str, int] = {}
    for index, column in enumerate(normalized_header):
        if column in _REQUIRED_COLUMNS and column not in column_indexes:
            column_indexes[column] = index

    missing_columns = [
        column for column in _REQUIRED_COLUMNS if column not in column_indexes
    ]
    if missing_columns:
        raise ValueError(
            f"missing required column(s): {', '.join(missing_columns)}"
        )

    email_index = column_indexes["email"]
    name_index = column_indexes["name"]
    age_index = column_indexes["age"]

    users: list[User] = []
    errors: list[tuple[int, str]] = []
    seen_emails: set[str] = set()

    for record_number, raw_row in enumerate(reader, start=2):
        row = [field.strip() for field in raw_row]

        # Skip records whose fields are all empty, including
        # records represented by the CSV reader as an empty list.
        if not row or all(not field for field in row):
            continue

        if len(row) < len(header_row):
            errors.append((record_number, "too few fields"))
            continue

        email = row[email_index].lower()
        name = row[name_index]

        if not _is_valid_email(email):
            errors.append((record_number, "invalid email"))
            continue

        if not name:
            errors.append((record_number, "missing name"))
            continue

        try:
            age = _parse_age(row[age_index])
        except ValueError:
            errors.append((record_number, "invalid age"))
            continue

        if email in seen_emails:
            errors.append((record_number, "duplicate email"))
            continue

        # Only fully valid records participate in duplicate detection.
        seen_emails.add(email)
        users.append(User(email=email, name=name, age=age))

    return users, errors
