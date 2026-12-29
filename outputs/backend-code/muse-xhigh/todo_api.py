"""In-memory Todo REST API built with FastAPI and Pydantic v2.

Each call to :func:`create_app` creates an independent application with
its own thread-safe, empty store.
"""

import threading
from typing import Annotated

from fastapi import FastAPI, HTTPException, Query, Response, status
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


__all__ = ["Todo", "TodoCreate", "TodoListResponse", "TodoPatch", "create_app"]


def _normalize_title(value: str) -> str:
    """Strip ``value`` and enforce the 1-200 character limit."""
    stripped = value.strip()
    if not 1 <= len(stripped) <= 200:
        raise ValueError(
            "title must be between 1 and 200 characters "
            "after stripping surrounding whitespace"
        )
    return stripped


def _normalize_tags(value: list[str]) -> list[str]:
    """Normalize tags: strip, lowercase, validate, and deduplicate."""
    normalized: list[str] = []
    seen: set[str] = set()

    for raw_tag in value:
        tag = raw_tag.strip().lower()
        if not tag:
            raise ValueError("tags must not be empty after stripping whitespace")
        if tag not in seen:
            seen.add(tag)
            normalized.append(tag)

    if len(normalized) > 10:
        raise ValueError("at most 10 tags are allowed after deduplication")

    return normalized


class Todo(BaseModel):
    """A todo item as exposed by the API."""

    model_config = ConfigDict(extra="forbid")

    id: int
    title: str
    done: bool
    tags: list[str] = Field(default_factory=list)


class TodoCreate(BaseModel):
    """Payload for creating a todo."""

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
    """Payload for partially updating a todo.

    Only fields explicitly present in the request are applied. Explicit
    ``null`` values are rejected.
    """

    model_config = ConfigDict(extra="forbid")

    title: str | None = None
    done: bool | None = None
    tags: list[str] | None = None

    @model_validator(mode="before")
    @classmethod
    def _reject_explicit_nulls(cls, data: object) -> object:
        if isinstance(data, dict):
            for field_name, field_value in data.items():
                if field_value is None:
                    raise ValueError(f"{field_name} may not be null")
        return data

    @field_validator("title")
    @classmethod
    def _validate_title(cls, value: str | None) -> str | None:
        if value is None:
            return value
        return _normalize_title(value)

    @field_validator("tags")
    @classmethod
    def _validate_tags(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return value
        return _normalize_tags(value)


class TodoListResponse(BaseModel):
    """Paginated list response for ``GET /todos``."""

    items: list[Todo]
    total: int


class _TodoStore:
    """Thread-safe in-memory storage for todos."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._todos: dict[int, Todo] = {}
        self._next_id = 1

    def create(self, payload: TodoCreate) -> Todo:
        with self._lock:
            todo = Todo(
                id=self._next_id,
                title=payload.title,
                done=payload.done,
                tags=list(payload.tags),
            )
            self._todos[todo.id] = todo
            self._next_id += 1
            return todo.model_copy(deep=True)

    def get(self, todo_id: int) -> Todo | None:
        with self._lock:
            todo = self._todos.get(todo_id)
            return todo.model_copy(deep=True) if todo is not None else None

    def snapshot(self) -> list[Todo]:
        """Return deep copies of all todos, ordered by id ascending."""
        with self._lock:
            return [
                todo.model_copy(deep=True)
                for todo in sorted(
                    self._todos.values(), key=lambda item: item.id
                )
            ]

    def update(self, todo_id: int, payload: TodoPatch) -> Todo | None:
        with self._lock:
            existing = self._todos.get(todo_id)
            if existing is None:
                return None

            updated = existing.model_copy(deep=True)
            for field_name, field_value in payload.model_dump(
                exclude_unset=True
            ).items():
                if field_name == "tags":
                    setattr(updated, field_name, list(field_value))
                else:
                    setattr(updated, field_name, field_value)

            self._todos[todo_id] = updated
            return updated.model_copy(deep=True)

    def delete(self, todo_id: int) -> bool:
        with self._lock:
            return self._todos.pop(todo_id, None) is not None


def create_app() -> FastAPI:
    """Create a new FastAPI application with an independent empty store."""
    app = FastAPI(title="Todo API", version="1.0.0")
    store = _TodoStore()

    @app.post(
        "/todos",
        response_model=Todo,
        status_code=status.HTTP_201_CREATED,
    )
    def create_todo(payload: TodoCreate) -> Todo:
        return store.create(payload)

    @app.get("/todos", response_model=TodoListResponse)
    def list_todos(
        done: bool | None = None,
        tag: str | None = None,
        limit: Annotated[int, Query(ge=1, le=100)] = 20,
        offset: Annotated[int, Query(ge=0)] = 0,
    ) -> TodoListResponse:
        todos = store.snapshot()

        if done is not None:
            todos = [todo for todo in todos if todo.done == done]

        if tag is not None:
            normalized_tag = tag.strip().lower()
            todos = [todo for todo in todos if normalized_tag in todo.tags]

        total = len(todos)
        return TodoListResponse(
            items=todos[offset : offset + limit],
            total=total,
        )

    @app.get("/todos/{todo_id}", response_model=Todo)
    def get_todo(todo_id: int) -> Todo:
        todo = store.get(todo_id)
        if todo is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Todo not found",
            )
        return todo

    @app.patch("/todos/{todo_id}", response_model=Todo)
    def patch_todo(todo_id: int, payload: TodoPatch) -> Todo:
        updated = store.update(todo_id, payload)
        if updated is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Todo not found",
            )
        return updated

    @app.delete("/todos/{todo_id}", status_code=status.HTTP_204_NO_CONTENT)
    def delete_todo(todo_id: int) -> Response:
        if not store.delete(todo_id):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Todo not found",
            )
        return Response(status_code=status.HTTP_204_NO_CONTENT)

    return app
