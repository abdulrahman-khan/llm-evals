"""SQLite-backed order repository.

The repository uses only the Python standard library (``sqlite3``) and
is safe to use with connections configured either with the default
isolation level or with autocommit (``isolation_level=None``).
"""

from __future__ import annotations

import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager

__all__ = ["OrderError", "OrderRepository"]


_PENDING = "pending"
_PAID = "paid"
_CANCELLED = "cancelled"


class OrderError(Exception):
    """Raised when an order is invalid or a status transition is not allowed."""


class OrderRepository:
    """Repository for orders and their line items.

    Parameters
    ----------
    conn:
        An open :class:`sqlite3.Connection`.  The repository creates its
        tables (if necessary) and enables foreign-key enforcement on
        that connection.  Multiple repositories may share one connection.
    """

    def __init__(self, conn: sqlite3.Connection) -> None:
        self._conn = conn
        self._savepoint_counter = 0
        self._create_schema()

    # ------------------------------------------------------------------
    # Schema / transaction helpers
    # ------------------------------------------------------------------

    def _create_schema(self) -> None:
        # ``PRAGMA foreign_keys`` is per-connection and is a no-op inside
        # a transaction, so enable it before opening one.
        self._conn.execute("PRAGMA foreign_keys = ON")
        with self._transaction():
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS orders (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    customer_id TEXT NOT NULL,
                    status TEXT NOT NULL
                        CHECK (status IN ('pending', 'paid', 'cancelled')),
                    total_cents INTEGER NOT NULL CHECK (total_cents >= 0)
                )
                """
            )
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS order_items (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    order_id INTEGER NOT NULL,
                    sku TEXT NOT NULL,
                    quantity INTEGER NOT NULL CHECK (quantity >= 1),
                    unit_price_cents INTEGER NOT NULL
                        CHECK (unit_price_cents >= 0),
                    seq INTEGER NOT NULL CHECK (seq >= 0),
                    FOREIGN KEY (order_id)
                        REFERENCES orders (id) ON DELETE CASCADE,
                    UNIQUE (order_id, seq)
                )
                """
            )
            self._conn.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_orders_customer_id_id_desc
                    ON orders (customer_id, id DESC)
                """
            )
            self._conn.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_order_items_order_id_seq
                    ON order_items (order_id, seq, id)
                """
            )

    @contextmanager
    def _transaction(self) -> Iterator[None]:
        """Run the enclosed block as a single transaction.

        This works both when the connection uses the default isolation
        level and when it uses autocommit (``isolation_level=None``):
        an explicit ``BEGIN IMMEDIATE`` is issued when no transaction is
        already active, and a savepoint is used when joining a
        transaction started by the caller.
        """
        conn = self._conn
        if conn.in_transaction:
            self._savepoint_counter += 1
            savepoint = f"order_repo_sp_{self._savepoint_counter}"
            conn.execute(f"SAVEPOINT {savepoint}")
            try:
                yield
            except BaseException:
                conn.execute(f"ROLLBACK TO SAVEPOINT {savepoint}")
                conn.execute(f"RELEASE SAVEPOINT {savepoint}")
                raise
            else:
                conn.execute(f"RELEASE SAVEPOINT {savepoint}")
        else:
            conn.execute("BEGIN IMMEDIATE")
            try:
                yield
            except BaseException:
                conn.rollback()
                raise
            else:
                conn.commit()

    @staticmethod
    def _validate_create(
        customer_id: str,
        items: list[tuple[str, int, int]],
    ) -> tuple[list[tuple[str, int, int]], int]:
        """Validate a new order and return ``(items, total_cents)``.

        Validation happens entirely before any SQL is executed, so a
        failed validation cannot leave a partially-written order.
        """
        if not isinstance(customer_id, str) or not customer_id:
            raise OrderError("customer_id must be a non-empty string")
        if not items:
            raise OrderError("items must be a non-empty list")

        validated: list[tuple[str, int, int]] = []
        total_cents = 0
        for item in items:
            try:
                sku, quantity, unit_price_cents = item
            except (TypeError, ValueError) as exc:
                raise OrderError(
                    "each item must be a (sku, quantity, unit_price_cents) tuple"
                ) from exc
            if not isinstance(sku, str) or not sku:
                raise OrderError("each item sku must be a non-empty string")
            if (
                isinstance(quantity, bool)
                or not isinstance(quantity, int)
                or quantity < 1
            ):
                raise OrderError("each item quantity must be an integer >= 1")
            if (
                isinstance(unit_price_cents, bool)
                or not isinstance(unit_price_cents, int)
                or unit_price_cents < 0
            ):
                raise OrderError(
                    "each item unit_price_cents must be an integer >= 0"
                )
            validated.append((sku, quantity, unit_price_cents))
            total_cents += quantity * unit_price_cents
        return validated, total_cents

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def create_order(
        self,
        customer_id: str,
        items: list[tuple[str, int, int]],
    ) -> int:
        """Create a ``pending`` order and return its new id.

        Raises :class:`OrderError` (writing nothing) if ``customer_id``
        or any ``sku`` is empty, ``items`` is empty, any ``quantity``
        is less than 1, or any ``unit_price_cents`` is negative.  The
        order row and all item rows are written atomically.
        """
        validated, total_cents = self._validate_create(customer_id, items)

        with self._transaction():
            cursor = self._conn.execute(
                "INSERT INTO orders (customer_id, status, total_cents) "
                "VALUES (?, ?, ?)",
                (customer_id, _PENDING, total_cents),
            )
            order_id = cursor.lastrowid
            if order_id is None:
                raise OrderError("failed to create order")
            self._conn.executemany(
                "INSERT INTO order_items "
                "(order_id, sku, quantity, unit_price_cents, seq) "
                "VALUES (?, ?, ?, ?, ?)",
                (
                    (order_id, sku, quantity, unit_price_cents, seq)
                    for seq, (sku, quantity, unit_price_cents) in enumerate(
                        validated
                    )
                ),
            )
        return int(order_id)

    def get_order(self, order_id: int) -> dict | None:
        """Return the order dict for ``order_id``, or ``None`` if missing."""
        row = self._conn.execute(
            "SELECT id, customer_id, status, total_cents "
            "FROM orders WHERE id = ?",
            (order_id,),
        ).fetchone()
        if row is None:
            return None

        item_rows = self._conn.execute(
            "SELECT sku, quantity, unit_price_cents FROM order_items "
            "WHERE order_id = ? ORDER BY seq ASC, id ASC",
            (row[0],),
        ).fetchall()

        return {
            "id": row[0],
            "customer_id": row[1],
            "status": row[2],
            "total_cents": row[3],
            "items": [
                {
                    "sku": item_row[0],
                    "quantity": item_row[1],
                    "unit_price_cents": item_row[2],
                }
                for item_row in item_rows
            ],
        }

    def list_orders(
        self,
        customer_id: str,
        status: str | None = None,
    ) -> list[dict]:
        """Return ``customer_id``'s orders, newest (highest id) first.

        When ``status`` is given, only orders with that status are
        returned.  A single query fetches orders and their items, so
        there is no per-order (N+1) querying.
        """
        if status is None:
            rows = self._conn.execute(
                """
                SELECT o.id, o.customer_id, o.status, o.total_cents,
                       oi.sku, oi.quantity, oi.unit_price_cents
                FROM orders AS o
                LEFT JOIN order_items AS oi ON oi.order_id = o.id
                WHERE o.customer_id = ?
                ORDER BY o.id DESC, oi.seq ASC, oi.id ASC
                """,
                (customer_id,),
            ).fetchall()
        else:
            rows = self._conn.execute(
                """
                SELECT o.id, o.customer_id, o.status, o.total_cents,
                       oi.sku, oi.quantity, oi.unit_price_cents
                FROM orders AS o
                LEFT JOIN order_items AS oi ON oi.order_id = o.id
                WHERE o.customer_id = ? AND o.status = ?
                ORDER BY o.id DESC, oi.seq ASC, oi.id ASC
                """,
                (customer_id, status),
            ).fetchall()

        orders_by_id: dict[int, dict] = {}
        result: list[dict] = []
        for row in rows:
            order = orders_by_id.get(row[0])
            if order is None:
                order = {
                    "id": row[0],
                    "customer_id": row[1],
                    "status": row[2],
                    "total_cents": row[3],
                    "items": [],
                }
                orders_by_id[row[0]] = order
                result.append(order)
            if row[4] is not None:
                order["items"].append(
                    {
                        "sku": row[4],
                        "quantity": row[5],
                        "unit_price_cents": row[6],
                    }
                )
        return result

    def mark_paid(self, order_id: int) -> None:
        """Transition a ``pending`` order to ``paid``.

        Raises :class:`KeyError` if the order does not exist and
        :class:`OrderError` if it is not ``pending``.
        """
        self._transition(order_id, _PAID)

    def cancel_order(self, order_id: int) -> None:
        """Transition a ``pending`` order to ``cancelled``.

        Raises :class:`KeyError` if the order does not exist and
        :class:`OrderError` if it is not ``pending``.
        """
        self._transition(order_id, _CANCELLED)

    def _transition(self, order_id: int, new_status: str) -> None:
        """Atomically move ``order_id`` from ``pending`` to ``new_status``.

        The status check and the update are performed by a single
        ``UPDATE`` guarded by ``status = 'pending'``, inside an
        immediate transaction, so concurrent transitions cannot both
        succeed.
        """
        with self._transaction():
            cursor = self._conn.execute(
                "UPDATE orders SET status = ? WHERE id = ? AND status = ?",
                (new_status, order_id, _PENDING),
            )
            if cursor.rowcount == 1:
                return
            row = self._conn.execute(
                "SELECT status FROM orders WHERE id = ?",
                (order_id,),
            ).fetchone()
            if row is None:
                raise KeyError(order_id)
            raise OrderError(
                f"cannot change order {order_id} from {row[0]!r} "
                f"to {new_status!r}: only pending orders can be transitioned"
            )
