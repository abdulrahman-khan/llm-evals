"""SQLite repository for orders and their line items.

Only the standard library is used: the DB-API driver is :mod:`sqlite3`.

Notes
-----
Schema
    Both tables are created with ``CREATE TABLE IF NOT EXISTS`` so several
    ``OrderRepository`` instances may share one connection (or one database
    file).  ``order_items.order_id`` is a foreign key to ``orders.id`` and
    ``PRAGMA foreign_keys`` is enabled by the constructor.

Transactions
    Every write is a single unit of work.  Depending on how the caller
    configured the connection we either

    * join an already-open transaction using a ``SAVEPOINT`` (and never commit
      on the caller's behalf),
    * open ``BEGIN IMMEDIATE`` ourselves when the connection is in autocommit
      mode (``isolation_level=None`` / ``autocommit=True``), so that
      multi-statement writes are atomic, or
    * rely on ``sqlite3``'s implicit transaction (legacy isolation mode) and
      ``commit``/``rollback`` around it.

Reads
    ``list_orders`` retrieves the orders *and* all of their items in one
    joined statement, so it never degrades into one query per order.

Example
-------
>>> import sqlite3
>>> repo = OrderRepository(sqlite3.connect(":memory:"))
>>> order_id = repo.create_order("cust-1", [("WIDGET", 2, 990), ("GIZMO", 1, 500)])
>>> repo.mark_paid(order_id)
>>> order = repo.get_order(order_id)
>>> order["status"], order["total_cents"]
('paid', 2480)
>>> [item["sku"] for item in order["items"]]
['WIDGET', 'GIZMO']
>>> [found["id"] for found in repo.list_orders("cust-1")]
[1]
"""

import contextlib
import sqlite3
from collections.abc import Iterable, Iterator
from typing import Any

__all__ = [
    "STATUS_CANCELLED",
    "STATUS_PAID",
    "STATUS_PENDING",
    "STATUSES",
    "OrderError",
    "OrderRepository",
]


class OrderError(Exception):
    """Raised on invalid input or an illegal order state transition."""


STATUS_PENDING = "pending"
STATUS_PAID = "paid"
STATUS_CANCELLED = "cancelled"

#: Every status an order may be in.
STATUSES: frozenset[str] = frozenset(
    {STATUS_PENDING, STATUS_PAID, STATUS_CANCELLED}
)

# --------------------------------------------------------------------------
# Schema (statements are kept separate so we can execute them one by one;
# Connection.executescript() would implicitly commit the caller's tx).
# --------------------------------------------------------------------------
_SCHEMA: tuple[str, ...] = (
    """
    CREATE TABLE IF NOT EXISTS orders (
        id           INTEGER PRIMARY KEY,
        customer_id  TEXT    NOT NULL,
        status       TEXT    NOT NULL
                     CONSTRAINT orders_status_valid
                     CHECK (status IN ('pending', 'paid', 'cancelled')),
        total_cents  INTEGER NOT NULL CHECK (total_cents >= 0),
        created_at   TEXT    NOT NULL
                     DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS order_items (
        id               INTEGER PRIMARY KEY,
        order_id         INTEGER NOT NULL
                         REFERENCES orders (id) ON DELETE CASCADE,
        line_no          INTEGER NOT NULL CHECK (line_no >= 0),
        sku              TEXT    NOT NULL,
        quantity         INTEGER NOT NULL CHECK (quantity >= 1),
        unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
        CONSTRAINT order_items_unique_line UNIQUE (order_id, line_no)
    )
    """,
    # Serves "WHERE customer_id = ? [AND status = ?] ORDER BY id DESC".
    "CREATE INDEX IF NOT EXISTS orders_customer_id ON orders (customer_id, id)",
    "CREATE INDEX IF NOT EXISTS orders_customer_status"
    " ON orders (customer_id, status, id)",
)

# --------------------------------------------------------------------------
# Statements (all values are bound as parameters).
# --------------------------------------------------------------------------
_INSERT_ORDER = (
    "INSERT INTO orders (customer_id, status, total_cents)"
    " VALUES (?, ?, ?)"
)
_INSERT_ITEM = (
    "INSERT INTO order_items"
    " (order_id, line_no, sku, quantity, unit_price_cents)"
    " VALUES (?, ?, ?, ?, ?)"
)
_SELECT_ORDER = (
    "SELECT id, customer_id, status, total_cents FROM orders WHERE id = ?"
)
_SELECT_ITEMS = (
    "SELECT sku, quantity, unit_price_cents"
    " FROM order_items WHERE order_id = ? ORDER BY line_no"
)
_SELECT_STATUS = "SELECT status FROM orders WHERE id = ?"
_UPDATE_STATUS_IF_PENDING = (
    "UPDATE orders SET status = ? WHERE id = ? AND status = ?"
)
_SELECT_ORDERS_WITH_ITEMS = """
    SELECT o.id         AS order_id,
           o.customer_id AS customer_id,
           o.status      AS order_status,
           o.total_cents AS total_cents,
           i.sku         AS sku,
           i.quantity    AS quantity,
           i.unit_price_cents AS unit_price_cents
      FROM orders AS o
      LEFT JOIN order_items AS i ON i.order_id = o.id
     WHERE o.customer_id = ?
"""


def _validate_items(
    items: Iterable[tuple[str, int, int]],
) -> list[tuple[str, int, int]]:
    """Validate ``create_order`` input.

    Returns normalised ``(sku, quantity, unit_price_cents)`` triples, in the
    caller's order.  Raises :class:`OrderError` on the first bad value.
    """
    if items is None:
        raise OrderError("items is required")
    try:
        raw_items = list(items)
    except TypeError as exc:
        raise OrderError(
            "items must be an iterable of (sku, quantity, unit_price_cents) triples"
        ) from exc
    if not raw_items:
        raise OrderError("at least one item is required")

    validated: list[tuple[str, int, int]] = []
    for index, item in enumerate(raw_items):
        where = f"item {index}"
        try:
            sku, quantity, unit_price_cents = item
        except (TypeError, ValueError) as exc:
            raise OrderError(
                f"{where} must be a (sku, quantity, unit_price_cents) triple"
            ) from exc

        if not isinstance(sku, str):
            raise OrderError(f"{where}: sku must be a string")
        if not sku:
            raise OrderError(f"{where}: sku must not be empty")
        if not isinstance(quantity, int):
            raise OrderError(f"{where}: quantity must be an int")
        if quantity < 1:
            raise OrderError(f"{where}: quantity must be >= 1, got {quantity}")
        if not isinstance(unit_price_cents, int):
            raise OrderError(f"{where}: unit_price_cents must be an int")
        if unit_price_cents < 0:
            raise OrderError(
                f"{where}: unit_price_cents must be >= 0, got {unit_price_cents}"
            )

        validated.append((sku, quantity, unit_price_cents))
    return validated


class OrderRepository:
    """Persistence for orders and their line items.

    The repository owns no connection: it is handed an existing
    :class:`sqlite3.Connection`, creates its tables if missing and commits each
    unit of work itself.
    """

    def __init__(self, conn: sqlite3.Connection) -> None:
        self._conn = conn
        self._savepoint_seq = 0
        # Foreign-key enforcement is per connection and OFF by default; the
        # pragma is a no-op inside an open transaction, hence "first thing".
        conn.execute("PRAGMA foreign_keys = ON")
        for statement in _SCHEMA:
            conn.execute(statement)

    # ------------------------------------------------------------------ API

    def create_order(self, customer_id: str, items: list[tuple[str, int, int]]) -> int:
        """Insert an order and all of its items; return the new order id.

        Items are ``(sku, quantity, unit_price_cents)`` and their relative
        order is preserved.  Nothing is written when validation fails.

        Raises:
            OrderError: empty/invalid ``customer_id``, empty ``items``, empty
                ``sku``, ``quantity < 1`` or ``unit_price_cents < 0``.
        """
        if not isinstance(customer_id, str):
            raise OrderError("customer_id must be a string")
        if not customer_id:
            raise OrderError("customer_id must not be empty")

        validated = _validate_items(items)
        total_cents = sum(
            quantity * unit_price_cents
            for _, quantity, unit_price_cents in validated
        )

        with self._transaction():
            cursor = self._cursor()
            cursor.execute(
                _INSERT_ORDER, (customer_id, STATUS_PENDING, total_cents)
            )
            order_id = cursor.lastrowid
            if order_id is None:  # pragma: no cover - defensive
                raise OrderError("INSERT INTO orders returned no row id")
            cursor.executemany(
                _INSERT_ITEM,
                (
                    (order_id, line_no, sku, quantity, unit_price_cents)
                    for line_no, (sku, quantity, unit_price_cents)
                    in enumerate(validated)
                ),
            )
        return int(order_id)

    def get_order(self, order_id: int) -> dict | None:
        """Return the order dict for ``order_id``, or ``None`` if unknown."""
        cursor = self._cursor()
        cursor.execute(_SELECT_ORDER, (order_id,))
        row = cursor.fetchone()
        if row is None:
            return None
        cursor.execute(_SELECT_ITEMS, (order_id,))
        return {
            "id": row["id"],
            "customer_id": row["customer_id"],
            "status": row["status"],
            "total_cents": row["total_cents"],
            "items": [
                {
                    "sku": item["sku"],
                    "quantity": item["quantity"],
                    "unit_price_cents": item["unit_price_cents"],
                }
                for item in cursor.fetchall()
            ],
        }

    def list_orders(self, customer_id: str, status: str | None = None) -> list[dict]:
        """Return ``customer_id``'s orders, newest first (highest id first).

        A single joined query loads the orders and all of their items (no
        N+1).  When ``status`` is given, only orders in that status are
        returned.

        Raises:
            OrderError: ``status`` is not one of :data:`STATUSES`.
        """
        if status is not None and status not in STATUSES:
            raise OrderError(
                f"unknown status {status!r}; expected one of {sorted(STATUSES)}"
            )

        sql = _SELECT_ORDERS_WITH_ITEMS
        params: list[Any] = [customer_id]
        if status is not None:
            sql += " AND o.status = ?"
            params.append(status)
        sql += " ORDER BY o.id DESC, i.sku ASC"

        cursor = self._cursor()
        cursor.execute(sql, params)

        orders: dict[int, dict] = {}
        for row in cursor:
            order = orders.get(row["order_id"])
            if order is None:
                order = orders[row["order_id"]] = {
                    "id": row["order_id"],
                    "customer_id": row["customer_id"],
                    "status": row["order_status"],
                    "total_cents": row["total_cents"],
                    "items": [],
                }
            if row["sku"] is not None:  # LEFT JOIN: order without items
                order["items"].append(
                    {
                        "sku": row["sku"],
                        "quantity": row["quantity"],
                        "unit_price_cents": row["unit_price_cents"],
                    }
                )
        return list(orders.values())

    def mark_paid(self, order_id: int) -> None:
        """Move an order from ``"pending"`` to ``"paid"``.

        Raises:
            KeyError: no such order.
            OrderError: the order is not ``"pending"``.
        """
        self._transition(order_id, STATUS_PAID)

    def cancel_order(self, order_id: int) -> None:
        """Move an order from ``"pending"`` to ``"cancelled"``.

        Raises:
            KeyError: no such order.
            OrderError: the order is not ``"pending"``.
        """
        self._transition(order_id, STATUS_CANCELLED)

    # ------------------------------------------------------------- internals

    def _transition(self, order_id: int, target: str) -> None:
        """Check-and-update the status inside one transaction."""
        with self._transaction():
            cursor = self._cursor()
            # Guarded UPDATE: the row only changes if it is still pending, so
            # the check and the write cannot interleave.
            cursor.execute(
                _UPDATE_STATUS_IF_PENDING, (target, order_id, STATUS_PENDING)
            )
            if cursor.rowcount == 1:
                return
            # Explain the failure while the transaction still holds it.
            cursor.execute(_SELECT_STATUS, (order_id,))
            row = cursor.fetchone()
            if row is None:
                raise KeyError(f"no order with id {order_id}")
            raise OrderError(
                f"order {order_id} cannot go from {row['status']!r}"
                f" to {target!r}"
            )

    def _cursor(self) -> sqlite3.Cursor:
        """Return a cursor that yields :class:`sqlite3.Row` rows.

        The row factory is set on the cursor so the caller's connection keeps
        whatever factory it was configured with.
        """
        cursor = self._conn.cursor()
        cursor.row_factory = sqlite3.Row
        return cursor

    @contextlib.contextmanager
    def _transaction(self) -> Iterator[sqlite3.Connection]:
        """Run the enclosed statements as one unit of work.

        Works with the default (deferred/legacy) isolation level as well as
        with autocommit connections, and nests with a ``SAVEPOINT`` when the
        caller already opened a transaction.
        """
        conn = self._conn

        if conn.in_transaction:
            # Join the caller's transaction without committing for them.
            self._savepoint_seq += 1
            savepoint = f"orders_repo_sp{self._savepoint_seq}"
            conn.execute(f"SAVEPOINT {savepoint}")
            try:
                yield conn
            except BaseException:
                conn.execute(f"ROLLBACK TO {savepoint}")
                conn.execute(f"RELEASE {savepoint}")
                raise
            conn.execute(f"RELEASE {savepoint}")
            return

        # Autocommit connections need an explicit transaction for atomicity.
        # In legacy mode sqlite3 opens the transaction on the first DML
        # statement, so BEGIN is neither needed nor allowed here.
        if conn.isolation_level is None:
            conn.execute("BEGIN IMMEDIATE")
        try:
            yield conn
        except BaseException:
            conn.rollback()
            raise
        conn.commit()
