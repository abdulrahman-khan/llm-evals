"""Order repository backed by SQLite (standard library only)."""

from __future__ import annotations

import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager


class OrderError(Exception):
    """Raised for validation errors and invalid status transitions."""


class OrderRepository:
    """Repository for orders and their line items.

    Works with both the default ``sqlite3`` isolation level and
    autocommit mode (``isolation_level=None``) by managing transactions
    explicitly with ``BEGIN IMMEDIATE`` / ``SAVEPOINT``.
    """

    def __init__(self, conn: sqlite3.Connection) -> None:
        self._conn = conn
        # Per-connection pragma; safe to execute repeatedly.
        self._conn.execute("PRAGMA foreign_keys = ON")
        self._conn.execute(
            """
            CREATE TABLE IF NOT EXISTS orders (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                customer_id TEXT NOT NULL,
                status TEXT NOT NULL,
                total_cents INTEGER NOT NULL
            )
            """
        )
        self._conn.execute(
            """
            CREATE TABLE IF NOT EXISTS order_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
                sku TEXT NOT NULL,
                quantity INTEGER NOT NULL,
                unit_price_cents INTEGER NOT NULL
            )
            """
        )
        # Ensure schema is durable under the default isolation level too.
        # In autocommit mode this is a no-op.
        if self._conn.in_transaction:
            self._conn.commit()

    @contextmanager
    def _atomic(self) -> Iterator[None]:
        """Run the wrapped block atomically.

        If a transaction is already open, nest with a SAVEPOINT so we do
        not commit/roll back a caller's outer transaction. Otherwise
        start an explicit ``BEGIN IMMEDIATE`` transaction, which also
        works when ``isolation_level=None`` (autocommit), where the
        driver's implicit transaction handling would otherwise be absent.
        """
        if self._conn.in_transaction:
            self._conn.execute("SAVEPOINT orders_repo_sp")
            try:
                yield
            except BaseException:
                self._conn.execute("ROLLBACK TO orders_repo_sp")
                self._conn.execute("RELEASE orders_repo_sp")
                raise
            else:
                self._conn.execute("RELEASE orders_repo_sp")
        else:
            self._conn.execute("BEGIN IMMEDIATE")
            try:
                yield
            except BaseException:
                self._conn.execute("ROLLBACK")
                raise
            else:
                self._conn.execute("COMMIT")

    def create_order(
        self, customer_id: str, items: list[tuple[str, int, int]]
    ) -> int:
        # Validate everything before writing anything.
        if not customer_id:
            raise OrderError("customer_id must not be empty")
        if not items:
            raise OrderError("items must not be empty")

        total_cents = 0
        for sku, quantity, unit_price_cents in items:
            if not sku:
                raise OrderError("sku must not be empty")
            if quantity < 1:
                raise OrderError("quantity must be at least 1")
            if unit_price_cents < 0:
                raise OrderError("unit_price_cents must not be negative")
            total_cents += quantity * unit_price_cents

        with self._atomic():
            cursor = self._conn.execute(
                "INSERT INTO orders (customer_id, status, total_cents) "
                "VALUES (?, ?, ?)",
                (customer_id, "pending", total_cents),
            )
            order_id = int(cursor.lastrowid)
            self._conn.executemany(
                "INSERT INTO order_items "
                "(order_id, sku, quantity, unit_price_cents) "
                "VALUES (?, ?, ?, ?)",
                [
                    (order_id, sku, quantity, unit_price_cents)
                    for sku, quantity, unit_price_cents in items
                ],
            )
        return order_id

    def get_order(self, order_id: int) -> dict | None:
        row = self._conn.execute(
            "SELECT id, customer_id, status, total_cents FROM orders "
            "WHERE id = ?",
            (order_id,),
        ).fetchone()
        if row is None:
            return None

        item_rows = self._conn.execute(
            "SELECT sku, quantity, unit_price_cents FROM order_items "
            "WHERE order_id = ? ORDER BY id ASC",
            (order_id,),
        ).fetchall()

        return {
            "id": int(row[0]),
            "customer_id": row[1],
            "status": row[2],
            "total_cents": int(row[3]),
            "items": [
                {
                    "sku": sku,
                    "quantity": int(quantity),
                    "unit_price_cents": int(unit_price_cents),
                }
                for sku, quantity, unit_price_cents in item_rows
            ],
        }

    def list_orders(
        self, customer_id: str, status: str | None = None
    ) -> list[dict]:
        # Single query for orders + items (no N+1). Items are grouped
        # in Python, preserving insertion order via order_items.id.
        sql = (
            "SELECT o.id, o.customer_id, o.status, o.total_cents, "
            "oi.sku, oi.quantity, oi.unit_price_cents "
            "FROM orders o "
            "LEFT JOIN order_items oi ON oi.order_id = o.id "
            "WHERE o.customer_id = ?"
        )
        params: list[object] = [customer_id]
        if status is not None:
            sql += " AND o.status = ?"
            params.append(status)
        sql += " ORDER BY o.id DESC, oi.id ASC"

        orders: dict[int, dict] = {}
        ordered: list[dict] = []
        for (
            order_id,
            order_customer_id,
            order_status,
            total_cents,
            sku,
            quantity,
            unit_price_cents,
        ) in self._conn.execute(sql, params):
            order = orders.get(order_id)
            if order is None:
                order = {
                    "id": int(order_id),
                    "customer_id": order_customer_id,
                    "status": order_status,
                    "total_cents": int(total_cents),
                    "items": [],
                }
                orders[order_id] = order
                ordered.append(order)
            if sku is not None:
                order["items"].append(
                    {
                        "sku": sku,
                        "quantity": int(quantity),
                        "unit_price_cents": int(unit_price_cents),
                    }
                )
        return ordered

    def _transition(self, order_id: int, new_status: str) -> None:
        # One guarded UPDATE makes the check-and-update atomic, so
        # concurrent transitions cannot both succeed from "pending".
        with self._atomic():
            cursor = self._conn.execute(
                "UPDATE orders SET status = ? WHERE id = ? AND status = ?",
                (new_status, order_id, "pending"),
            )
            if cursor.rowcount == 1:
                return
            exists = self._conn.execute(
                "SELECT 1 FROM orders WHERE id = ?", (order_id,)
            ).fetchone()
            if exists is None:
                raise KeyError(order_id)
            raise OrderError(
                f"cannot transition order {order_id} to {new_status!r} "
                "from its current status"
            )

    def mark_paid(self, order_id: int) -> None:
        self._transition(order_id, "paid")

    def cancel_order(self, order_id: int) -> None:
        self._transition(order_id, "cancelled")
