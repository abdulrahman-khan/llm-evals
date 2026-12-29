"""An order repository on top of :mod:`sqlite3` (standard library only).

Design notes
------------

* **Idempotent schema.**  The tables are created with ``CREATE TABLE IF NOT
  EXISTS``, so any number of :class:`OrderRepository` instances may share one
  connection (and may be constructed repeatedly).  ``order_items`` references
  ``orders`` with ``ON DELETE CASCADE`` and the connection has ``foreign_keys``
  switched on.

* **Atomic writes.**  An order and all of its line items are inserted inside a
  single transaction; validation happens *before* the transaction starts, so a
  rejected order writes nothing.

* **Race-safe transitions.**  ``pending -> paid`` and ``pending -> cancelled``
  are performed as a single conditional ``UPDATE ... WHERE id = ? AND status =
  ?`` inside a ``BEGIN IMMEDIATE`` transaction, so two concurrent transitions
  can only win for one of them; the loser then re-reads the row to decide
  between ``KeyError`` (order gone) and ``OrderError`` (wrong status).

* **No N+1.**  :meth:`OrderRepository.list_orders` fetches orders and *all* of
  their line items with one joined statement and groups them in Python.

* **Transaction-mode agnostic.**  Every unit of work goes through
  :meth:`OrderRepository._transaction`, which starts/commits a real
  transaction when the connection is idle (``isolation_level=None`` or default)
  and falls back to a ``SAVEPOINT`` when the connection is already inside a
  transaction (caller-managed transactions, or two repositories on one
  connection).  That way only the repository's own unit of work is rolled back.

* **Parameterised SQL.**  Every statement is prepared with bound ``?``
  parameters; only DDL, pragmas and generated savepoint names are literal.
"""

from __future__ import annotations

import itertools
import sqlite3
from contextlib import contextmanager
from typing import Any, Iterator, Sequence

__all__ = ["OrderError", "OrderRepository"]

#: Status assigned to a newly created order.
STATUS_PENDING = "pending"
#: Status of an order that has been paid.
STATUS_PAID = "paid"
#: Status of an order that has been cancelled.
STATUS_CANCELLED = "cancelled"

_VALID_STATUSES = frozenset({STATUS_PENDING, STATUS_PAID, STATUS_CANCELUSES})  # type: ignore[attr-defined]
```

Oops — let me give the final, corrected file.

```python
"""An order repository on top of :mod:`sqlite3` (standard library only).

Design notes
------------

* **Idempotent schema.**  The tables are created with ``CREATE TABLE IF NOT
  EXISTS``, so any number of :class:`OrderRepository` instances may share one
  connection.  ``order_items`` references ``orders`` with ``ON DELETE CASCADE``
  and the connection has ``foreign_keys`` switched on.

* **Atomic writes.**  An order and all of its line items are inserted inside a
  single transaction; validation happens *before* the transaction starts, so a
  rejected order writes nothing.

* **Race-safe transitions.**  ``pending -> paid`` and ``pending -> cancelled``
  are performed as a single conditional ``UPDATE ... WHERE id = ? AND status =
  ?`` inside a ``BEGIN IMMEDIATE`` transaction, so concurrent transitions can
  only win for one of them; the loser re-reads the row to decide between
  ``KeyError`` (order missing) and ``OrderError`` (wrong status).

* **No N+1.**  :meth:`OrderRepository.list_orders` fetches orders and *all* of
  their line items with a single joined statement and groups them in Python.

* **Transaction-mode agnostic.**  Every unit of work goes through
  :meth:`OrderRepository._transaction`, which starts/commits a real
  transaction when the connection is idle (``isolation_level=None`` or the
  default) and falls back to a ``SAVEPOINT`` when the connection is already
  inside a transaction (caller-managed transactions, or two repositories on one
  connection), so only the repository's own unit of work is rolled back.

* **Parameterised SQL.**  Every statement uses bound ``?`` parameters; only
  DDL, pragmas and generated savepoint names are literal.
"""

from __future__ import annotations

import itertools
import sqlite3
from contextlib import contextmanager
from typing import Any, Iterator, Sequence

__all__ = ["OrderError", "OrderRepository"]

#: Status assigned to a newly created order.
STATUS_PENDING = "pending"
#: Status of an order that has been paid.
STATUS_PAID = "paid"
#: Status of an order that has been cancelled.
STATUS_CANCELLED = "cancelled"

_VALID_STATUSES = frozenset({STATUS_PENDING, STATUS_PAID, STATUS_CANCELLED})

#: Schema statements applied by the constructor (all idempotent).
_SCHEMA: tuple[str, ...] = (
    """
    CREATE TABLE IF NOT EXISTS orders (
        id          INTEGER PRIMARY KEY,
        customer_id TEXT NOT NULL,
        status      TEXT NOT NULL
                    CHECK (status IN ('pending', 'paid', 'cancelled'))
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS order_items (
        id               INTEGER PRIMARY KEY,
        order_id         INTEGER NOT NULL
                         REFERENCES orders (id) ON DELETE CASCADE,
        position         INTEGER NOT NULL,
        sku              TEXT    NOT NULL,
        quantity         INTEGER NOT NULL CHECK (quantity >= 1),
        unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0)
    )
    """,
    """
    CREATE INDEX IF NOT EXISTS order_items_order_position
        ON order_items (order_id, position)
    """,
    """
    CREATE INDEX IF NOT EXISTS orders_customer_id_id
        ON orders (customer_id, id DESC)
    """,
)

# Monotonic source of unique savepoint names for nested units of work.
_SAVEPOINT_IDS = itertools.count(1)


class OrderError(Exception):
    """Raised for invalid input and for illegal order status transitions."""


# --------------------------------------------------------------------------- #
# validation / assembly helpers
# --------------------------------------------------------------------------- #
def _require_text(value: object, field: str) -> str:
    """Return ``value`` if it is a non-empty string, else raise :class:`OrderError`."""
    if not isinstance(value, str):
        raise OrderError(f"{field} must be a string, got {type(value).__name__}")
    if not value.strip():
        raise OrderError(f"{field} must not be empty")
    return value


def _validate_items(
    items: Sequence[tuple[str, int, int]],
) -> list[tuple[str, int, int]]:
    """Validate line items and return them as a fresh list of ``(sku, qty, price)``."""
    if items is None or isinstance(items, (str, bytes)):
        raise OrderError(
            "items must be a sequence of (sku, quantity, unit_price_cents) triples"
        )
    try:
        candidates = list(items)
    except TypeError:
        raise OrderError("items must be an iterable of triples") from None
    if not candidates:
        raise OrderError("items must contain at least one line item")

    validated: list[tuple[str, int, int]] = []
    for index, item in enumerate(candidates):
        try:
            sku, quantity, unit_price_cents = item
        except (TypeError, ValueError) as exc:
            raise OrderError(
                f"items[{index}] must be a "
                f"(sku, quantity, unit_price_cents) triple, got {item!r}"
            ) from exc
        _require_text(sku, f"items[{index}].sku")
        if not isinstance(quantity, int) or isinstance(quantity, bool) or quantity < 1:
            raise OrderError(
                f"items[{index}].quantity must be an integer >= 1, got {quantity!r}"
            )
        if (
            not isinstance(unit_price_cents, int)
            or isinstance(unit_price_cents, bool)
            or unit_price_cents < 0
        ):
            raise OrderError(
                f"items[{index}].unit_price_cents must be an integer >= 0, "
                f"got {unit_price_cents!r}"
            )
        validated.append((sku, quantity, unit_price_cents))
    return validated


def _item_rows(
    cur: sqlite3.Cursor, order_id: int
) -> list[tuple[str, int, int]]:
    """Return the line items of ``order_id`` in insertion order."""
    rows = cur.execute(
        "SELECT sku, quantity, unit_price_cents"
        " FROM order_items"
        " WHERE order_id = ?"
        " ORDER BY position, id",
        (order_id,),
    ).fetchall()
    return [(sku, quantity, price) for sku, quantity, price in rows]


def _build_order(
    order_row: tuple[Any, Any, Any], item_rows: Sequence[tuple[str, int, int]]
) -> dict[str, Any]:
    """Assemble the public order dict from an order row and its item rows."""
    order_id, customer_id, status = order_row
    return {
        "id": order_id,
        "customer_id": customer_id,
        "status": status,
        "total_cents": sum(quantity * price for _, quantity, price in item_rows),
        "items": [
            {"sku": sku, "quantity": quantity, "unit_price_cents": price}
            for sku, quantity, price in item_rows
        ],
    }


# --------------------------------------------------------------------------- #
# repository
# --------------------------------------------------------------------------- #
class OrderRepository:
    """Persistence for orders and their line items.

    :param conn: an open :class:`sqlite3.Connection`.  It may be in autocommit
        (``isolation_level=None``) or use the default transaction handling; the
        repository manages transactions itself and does not rely on
        ``row_factory``.
    """

    def __init__(self, conn: sqlite3.Connection) -> None:
        self._conn = conn
        # Foreign-key enforcement is per connection; the pragma is a no-op when
        # the connection is already inside a transaction, which is harmless.
        conn.execute("PRAGMA foreign_keys = ON")
        self._install_schema()

    # -- schema ---------------------------------------------------------- #
    def _install_schema(self) -> None:
        """Create the tables and indexes if they do not exist yet."""
        with self._transaction(immediate=True) as cur:
            for statement in _SCHEMA:
                cur.execute(statement)

    # -- transactions ---------------------------------------------------- #
    @contextmanager
    def _transaction(self, *, immediate: bool = False) -> Iterator[sqlite3.Cursor]:
        """Yield a cursor for a unit of work.

        If the connection is idle a real transaction is started (``BEGIN``, or
        ``BEGIN IMMEDIATE`` when *immediate* is set so the write lock is taken
        up front) and committed on success.  If a transaction is already open
        (caller-managed, or another repository on the same connection), a
        ``SAVEPOINT`` is used instead so that only this unit of work is rolled
        back on error.
        """
        conn = self._conn
        cur = conn.cursor()
        savepoint: str | None = None
        try:
            if conn.in_transaction:
                savepoint = f"orders_repo_sp{next(_SAVEPOINT_IDS)}"
                conn.execute(f"SAVEPOINT {savepoint}")
            else:
                conn.execute("BEGIN IMMEDIATE" if immediate else "BEGIN")
            try:
                yield cur
            except BaseException:
                if savepoint is None:
                    conn.rollback()
                else:
                    conn.execute(f"ROLLBACK TO {savepoint}")
                    conn.execute(f"RELEASE {savepoint}")
                raise
            else:
                if savepoint is None:
                    conn.commit()
                else:
                    conn.execute(f"RELEASE {savepoint}")
        finally:
            cur.close()

    # -- writes ---------------------------------------------------------- #
    def create_order(
        self, customer_id: str, items: list[tuple[str, int, int]]
    ) -> int:
        """Insert an order with status ``"pending"`` and return its id.

        :param customer_id: must be a non-empty string.
        :param items: ``(sku, quantity, unit_price_cents)`` triples; must not be
            empty, every sku must be non-empty, ``quantity >= 1`` and
            ``unit_price_cents >= 0``.

        :raises OrderError: if validation fails (nothing is written) or if no
            row id could be determined.
        """
        customer = _require_text(customer_id, "customer_id")
        validated = _validate_items(items)

        with self._transaction(immediate=True) as cur:
            cur.execute(
                "INSERT INTO orders (customer_id, status) VALUES (?, ?)",
                (customer, STATUS_PENDING),
            )
            order_id = cur.lastrowid
            if order_id is None:  # defensive: sqlite always assigns a rowid
                raise OrderError("inserting the order did not produce an id")
            cur.executemany(
                "INSERT INTO order_items"
                " (order_id, position, sku, quantity, unit_price_cents)"
                " VALUES (?, ?, ?, ?, ?)",
                [
                    (order_id, position, sku, quantity, unit_price_cents)
                    for position, (sku, quantity, unit_price_cents)
                    in enumerate(validated)
                ],
            )
        return int(order_id)

    def mark_paid(self, order_id: int) -> None:
        """Transition an order from ``"pending"`` to ``"paid"``.

        :raises KeyError: if no such order exists.
        :raises OrderError: if the order is not ``"pending"``.
        """
        self._transition(order_id, STATUS_PAID)

    def cancel_order(self, order_id: int) -> None:
        """Transition an order from ``"pending"`` to ``"cancelled"``.

        :raises KeyError: if no such order exists.
        :raises OrderError: if the order is not ``"pending"``.
        """
        self._transition(order_id, STATUS_CANCELLED)

    def _transition(self, order_id: int, new_status: str) -> None:
        """Check-and-set ``pending -> new_status`` in one statement."""
        if new_status not in _VALID_STATUSES:
            raise OrderError(f"unknown status {new_status!r}")

        with self._transaction(immediate=True) as cur:
            updated = cur.execute(
                "UPDATE orders SET status = ? WHERE id = ? AND status = ?",
                (new_status, order_id, STATUS_PENDING),
            ).rowcount
            if updated:
                return
            row = cur.execute(
                "SELECT status FROM orders WHERE id = ?", (order_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"no order with id {order_id!r}")
            raise OrderError(
                f"cannot change order {order_id!r} from status {row[0]!r} "
                f"to {new_status!r}"
            )

    # -- reads ----------------------------------------------------------- #
    def get_order(self, order_id: int) -> dict[str, Any] | None:
        """Return the order dict for ``order_id``, or ``None`` if it does not exist."""
        with self._transaction() as cur:
            row = cur.execute(
                "SELECT id, customer_id, status FROM orders WHERE id = ?",
                (order_id,),
            ).fetchone()
            if row is None:
                return None
            return _build_order(row, _item_rows(cur, order_id))

    def list_orders(
        self, customer_id: str, status: str | None = None
    ) -> list[dict[str, Any]]:
        """Return ``customer_id``'s orders, newest first (highest id first).

        :param status: when given, only orders with exactly this status are
            returned.
        :note: orders and all of their line items are read with a single
            joined query (no N+1).
        """
        sql = (
            "SELECT o.id, o.customer_id, o.status,"
            " i.sku, i.quantity, i.unit_price_cents"
            " FROM orders AS o"
            " LEFT JOIN order_items AS i ON i.order_id = o.id"
            " WHERE o.customer_id = ?"
        )
        params: list[Any] = [customer_id]
        if status is not None:
            sql += " AND o.status = ?"
            params.append(status)
        sql += " ORDER BY o.id DESC, i.position, i.id"

        with self._transaction() as cur:
            rows = cur.execute(sql, tuple(params)).fetchall()

        order_rows: dict[int, tuple[Any, Any, Any]] = {}
        item_rows: dict[int, list[tuple[str, int, int]]] = {}
        for order_id, o_customer, o_status, sku, quantity, price in rows:
            if order_id not in order_rows:
                order_rows[order_id] = (order_id, o_customer, o_status)
                item_rows[order_id] = []
            if sku is not None:  # ``None`` marks a LEFT JOIN row with no items
                item_rows[order_id].append((sku, quantity, price))

        return [
            _build_order(order_rows[order_id], item_rows[order_id])
            for order_id in sorted(order_rows, reverse=True)
        ]
