"""In-memory Todo REST API using FastAPI and Pydantic v2.

Each call to :func:`create_app` returns a new application with its own
independent, empty, thread-safe store.
"""

from __future__ import annotations

import threading
from typing import Any

from fastapi import FastAPI, HTTPException, Query, Request, Response, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, field_validator


# ---------------------------------------------------------------------------
# Validation helpers
# ---------------------------------------------------------------------------

def _normalize_title(value: Any) -> str:
    if not isinstance(value, str):
        raise TypeError("title must be a string")
    stripped = value.strip()
    if not 1 <= len(stripped) <= 200:
        raise ValueError("title must be 1-200 characters after stripping")
    return stripped


def _normalize_tags(value: Any) -> list[str]:
    if not isinstance(value, list):
        raise TypeError("tags must be a list")
    normalized: list[str] = []
    seen: set[str] = set()
    for item in value:
        if not isinstance(item, str):
            raise TypeError("each tag must be a string")
        tag = item.strip().lower()
        if not tag:
            raise ValueError("tags must not be empty after stripping")
        if tag not in seen:
            seen.add(tag)
            normalized.append(tag)
    if len(normalized) > 10:
        raise ValueError("at most 10 tags are allowed after deduplication")
    return normalized


def _normalize_tag_query(value: str) -> str:
    return value.strip().lower()


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class TodoCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str
    done: bool = False
    tags: list[str] = Field(default_factory=list)

    @field_validator("title")
    @classmethod
    def _validate_title(cls, value: str) -> str:
        return _normalize_title(value)

    @field_validator("tags")
    @classmethod
    def _validate_tags(cls, value: list[str]) -> list[str]:
        return _normalize_tags(value)


class TodoPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # ``None`` is the sentinel for "field not supplied".  An explicit JSON
    # ``null`` is rejected by the ``mode="before"`` validator below, so
    # ``model_dump(exclude_unset=True)`` correctly distinguishes the cases.
    title: str | None = Field(default=None)
    done: bool | None = Field(default=None)
    tags: list[str] | None = Field(default=None)

    @field_validator("title", "done", "tags", mode="before")
    @classmethod
    def _reject_null(cls, value: Any) -> Any:
        if value is None:
            raise ValueError("field must not be null")
        return value

    @field_validator("title")
    @classmethod
    def _validate_title(cls, value: str) -> str:
        return _normalize_title(value)

    @field_validator("tags")
    @classmethod
    def _validate_tags(cls, value: list[str]) -> list[str]:
        return _normalize_tags(value)


class Todo(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: int
    title: str
    done: bool
    tags: list[str]


class TodoListResponse(BaseModel):
    items: list[Todo]
    total: int


# ---------------------------------------------------------------------------
# Application factory
# ---------------------------------------------------------------------------

def create_app() -> FastAPI:
    app = FastAPI(title="Todo API")

    # Independent store per application instance.
    lock = threading.Lock()
    store: dict[int, dict[str, Any]] = {}
    next_id = 1  # Monotonically increasing; never reused.

    def _public(todo: dict[str, Any]) -> dict[str, Any]:
        # Return a defensive copy so callers cannot mutate stored state.
        return {
            "id": todo["id"],
            "title": todo["title"],
            "done": todo["done"],
            "tags": list(todo["tags"]),
        }

    def _not_found(todo_id: int) -> HTTPException:
        return HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Todo {todo_id} not found",
        )

    @app.post("/todos", status_code=status.HTTP_201_CREATED, response_model=Todo)
    def create_todo(payload: TodoCreate) -> JSONResponse:
        nonlocal next_id
        with lock:
            todo_id = next_id
            next_id += 1
            todo = {
                "id": todo_id,
                "title": payload.title,
                "done": payload.done,
                "tags": list(payload.tags),
            }
            store[todo_id] = todo
            return JSONResponse(status_code=status.HTTP_201_CREATED, content=_public(todo))

    @app.get("/todos", response_model=TodoListResponse)
    def list_todos(
        done: bool | None = Query(default=None),
        tag: str | None = Query(default=None),
        limit: int = Query(default=20, ge=1, le=100),
        offset: int = Query(default=0, ge=0),
    ) -> dict[str, Any]:
        normalized_tag = _normalize_tag_query(tag) if tag is not None else None
        with lock:
            todos = [_public(store[todo_id]) for todo_id in sorted(store)]
        if done is not None:
            todos = [t for t in todos if t["done"] is done]
        if normalized_tag is not None:
            todos = [t for t in todos if normalized_tag in t["tags"]]
        total = len(todos)
        return {"items": todos[offset : offset + limit], "total": total}

    @app.get("/todos/{todo_id}", response_model=Todo)
    def get_todo(todo_id: int) -> dict[str, Any]:
        with lock:
            todo = store.get(todo_id)
            if todo is None:
                raise _not_found(todo_id)
            return _public(todo)

    @app.patch("/todos/{todo_id}", response_model=Todo)
    def patch_todo(todo_id: int, payload: TodoPatch) -> dict[str, Any]:
        updates = payload.model_dump(exclude_unset=True)
        with lock:
            todo = store.get(todo_id)
            if todo is None:
                raise _not_found(todo_id)
            if "title" in updates:
                todo["title"] = updates["title"]
            if "done" in updates:
                todo["done"] = updates["done"]
            if "tags" in updates:
                todo["tags"] = list(updates["tags"])
            return _public(todo)

    @app.delete("/todos/{todo_id}", status_code=status.HTTP_204_NO_CONTENT)
    def delete_todo(todo_id: int) -> Response:
        with lock:
            if todo_id not in store:
                raise _not_found(todo_id)
            del store[todo_id]
        return Response(status_code=status.HTTP_204_NO_CONTENT)

    # Keep a reference for potential introspection / testing.
    app.state.lock = lock
    app.state.store = store

    return app


__all__ = ["create_app", "TodoCreate", "TodoPatch", "Todo", "TodoListResponse"]
