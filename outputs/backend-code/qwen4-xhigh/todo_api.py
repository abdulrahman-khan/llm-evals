"""In-memory Todo REST API built with FastAPI and Pydantic v2.

The module exposes a single entry point, :func:`create_app`, which builds a
self-contained application:

* every call returns a fresh :class:`~fastapi.FastAPI` instance owning its own
  empty :class:`TodoStore`, so applications never share state;
* the store is guarded by a :class:`threading.Lock` and the route handlers are
  synchronous (FastAPI runs them in a thread pool), which keeps the API correct
  under concurrent requests;
* all validation rules live in the request models, so ``POST /todos`` and
  ``PATCH /todos/{id}`` normalise and reject input identically.

Example::

    from todo_api import create_app

    app = create_app()          # uvicorn --factory todo_api:create_app

``POST /todos`` with::

    {"title": "  Buy milk  ", "tags": ["Errands", "errands", " groceries"]}

yields ``201`` with::

    {"id": 1, "title": "Buy milk", "done": false,
     "tags": ["errands", "groceries"]}
"""

from __future__ import annotations

import threading
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, replace
from http import HTTPStatus
from typing import Annotated, Any, Final

from fastapi import (
    APIRouter,
    Depends,
    FastAPI,
    HTTPException,
    Path,
    Query,
    Request,
)
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

__all__ = [
    "DEFAULT_LIMIT",
    "ErrorResponse",
    "MAX_LIMIT",
    "MAX_TAGS",
    "NOT_FOUND_DETAIL",
    "TITLE_MAX_LENGTH",
    "TITLE_MIN_LENGTH",
    "Todo",
    "TodoCreate",
    "TodoOut",
    "TodoPage",
    "TodoPatch",
    "TodoStore",
    "create_app",
]

# --------------------------------------------------------------------------- #
# Validation constants
# --------------------------------------------------------------------------- #

TITLE_MIN_LENGTH: Final[int] = 1
"""Shortest accepted title, measured after trimming surrounding whitespace."""

TITLE_MAX_LENGTH: Final[int] = 200
"""Longest accepted title, measured after trimming surrounding whitespace."""

MAX_TAGS: Final[int] = 10
"""Maximum number of tags a todo may carry after de-duplication."""

DEFAULT_LIMIT: Final[int] = 20
"""Default page size for ``GET /todos``."""

MAX_LIMIT: Final[int] = 100
"""Largest accepted page size for ``GET /todos``."""

NOT_FOUND_DETAIL: Final[str] = "Todo not found"
"""``detail`` used by every 404 response."""


# --------------------------------------------------------------------------- #
# Value normalisation (shared by create, patch and the ``tag`` filter)
# --------------------------------------------------------------------------- #


def _normalize_title(value: str) -> str:
    """Trim *value* and enforce the 1-200 character rule.

    Called from Pydantic validators, hence the :class:`ValueError`.
    """
    title = value.strip()
    if not TITLE_MIN_LENGTH <= len(title) <= TITLE_MAX_LENGTH:
        raise ValueError(
            f"title must be {TITLE_MIN_LENGTH} to {TITLE_MAX_LENGTH} characters "
            f"long after trimming surrounding whitespace (got {len(title)})"
        )
    return title


def _normalize_tag(value: str) -> str:
    """Return the canonical form of a single tag: trimmed and lower-cased."""
    return value.strip().lower()


def _normalize_tags(values: Sequence[str]) -> list[str]:
    """Normalise *values*, drop blanks and duplicates, and cap the count.

    Duplicates are compared on the normalised tag and the first occurrence
    wins, so the caller's ordering is preserved.
    """
    tags: list[str] = []
    seen: set[str] = set()
    for value in values:
        tag = _normalize_tag(value)
        if not tag:
            raise ValueError("tags must not be empty once trimmed")
        if tag in seen:
            continue
        if len(tags) >= MAX_TAGS:
            raise ValueError(
                f"at most {MAX_TAGS} tags are allowed after de-duplication"
            )
        seen.add(tag)
        tags.append(tag)
    return tags


# --------------------------------------------------------------------------- #
# Internal record
# --------------------------------------------------------------------------- #


@dataclass(frozen=True, slots=True)
class Todo:
    """Immutable, internal representation of a stored todo."""

    id: int
    title: str
    done: bool
    tags: tuple[str, ...]


def _to_schema(todo: Todo) -> TodoOut:
    """Convert an internal record into its public (serialised) form."""
    return TodoOut(id=todo.id, title=todo.title, done=todo.done, tags=list(todo.tags))


# --------------------------------------------------------------------------- #
# Request / response models
# --------------------------------------------------------------------------- #


class TodoCreate(BaseModel):
    """Body of ``POST /todos``."""

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "examples": [
                {"title": "Buy milk", "done": False, "tags": ["errands", "groceries"]}
            ]
        },
    )

    title: str = Field(description="Todo title; trimmed to 1-200 characters.")
    done: bool = Field(default=False, description="Whether the todo is already done.")
    tags: list[str] = Field(
        default_factory=list,
        description="Tags; trimmed, lower-cased, de-duplicated (max 10).",
    )

    @field_validator("title")
    @classmethod
    def _validate_title(cls, value: str) -> str:
        return _normalize_title(value)

    @field_validator("tags")
    @classmethod
    def _validate_tags(cls, value: list[str]) -> list[str]:
        return _normalize_tags(value)


class TodoPatch(BaseModel):
    """Body of ``PATCH /todos/{id}``.

    Only the fields actually present in the body are updated; unknown fields
    and explicit ``null`` values are rejected with 422.
    """

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={"examples": [{"title": "Buy soy milk"}, {"done": True}]},
    )

    title: str | None = Field(default=None, description="New title.")
    done: bool | None = Field(default=None, description="New done flag.")
    tags: list[str] | None = Field(
        default=None, description="Replacement list of tags."
    )

    @field_validator("title")
    @classmethod
    def _validate_title(cls, value: str | None) -> str | None:
        return None if value is None else _normalize_title(value)

    @field_validator("tags")
    @classmethod
    def _validate_tags(cls, value: list[str] | None) -> list[str] | None:
        return None if value is None else _normalize_tags(value)

    @model_validator(mode="after")
    def _reject_explicit_nulls(self) -> TodoPatch:
        provided = self.model_fields_set
        for name in ("title", "done", "tags"):
            if name in provided and getattr(self, name) is None:
                raise ValueError(f"{name!r} must not be null")
        return self

    def changes(self) -> dict[str, Any]:
        """Return the field updates this patch describes (empty dict if none)."""
        updates: dict[str, Any] = {}
        if self.title is not None:
            updates["title"] = self.title
        if self.done is not None:
            updates["done"] = self.done
        if self.tags is not None:
            updates["tags"] = tuple(self.tags)
        return updates


class TodoOut(BaseModel):
    """A todo as returned by the API."""

    id: int = Field(description="Stable identifier; never reused.")
    title: str = Field(description="Trimmed title.")
    done: bool
    tags: list[str] = Field(description="Normalised (trimmed, lower-case) tags.")


class TodoPage(BaseModel):
    """A page of todos plus the total number of matches."""

    items: list[TodoOut] = Field(description="Todos ordered by ascending id.")
    total: int = Field(description="Matches after filtering, before limit/offset.")


class ErrorResponse(BaseModel):
    """FastAPI's default error envelope: ``{"detail": ...}``."""

    detail: str | list[dict[str, Any]]


# --------------------------------------------------------------------------- #
# Storage
# --------------------------------------------------------------------------- #


class TodoStore:
    """Thread-safe, in-memory collection of todos.

    * Ids start at ``1`` and increase by one; they are never reused, not even
      once the todo carrying them has been deleted.
    * Records are immutable, therefore snapshots taken under the lock stay
      consistent while the caller filters them outside of it.
    * Every public method is safe to call concurrently.
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._todos: dict[int, Todo] = {}
        self._next_id: int = 1

    # -- writes --------------------------------------------------------- #

    def add(
        self,
        *,
        title: str,
        done: bool = False,
        tags: Sequence[str] = (),
    ) -> Todo:
        """Store a new todo and return it. Values must already be normalised."""
        with self._lock:
            todo = Todo(id=self._next_id, title=title, done=done, tags=tuple(tags))
            self._next_id += 1
            self._todos[todo.id] = todo
            return todo

    def update(self, todo_id: int, changes: Mapping[str, Any]) -> Todo | None:
        """Apply *changes* atomically; ``None`` when the todo does not exist."""
        with self._lock:
            current = self._todos.get(todo_id)
            if current is None:
                return None
            updated = replace(current, **changes) if changes else current
            self._todos[todo_id] = updated
            return updated

    def delete(self, todo_id: int) -> bool:
        """Remove a todo; ``True`` when it existed."""
        with self._lock:
            return self._todos.pop(todo_id, None) is not None

    # -- reads ---------------------------------------------------------- #

    def get(self, todo_id: int) -> Todo | None:
        """Return the stored todo, or ``None``."""
        with self._lock:
            return self._todos.get(todo_id)

    def search(
        self,
        *,
        done: bool | None = None,
        tag: str | None = None,
        limit: int = DEFAULT_LIMIT,
        offset: int = 0,
    ) -> tuple[list[Todo], int]:
        """Return ``(page, total)`` for the given filters.

        ``limit``/``offset`` are expected to be validated by the caller.
        ``total`` counts the matches *before* pagination.
        """
        with self._lock:
            todos = sorted(self._todos.values(), key=lambda todo: todo.id)
        if done is not None:
            todos = [todo for todo in todos if todo.done == done]
        if tag is not None:
            needle = _normalize_tag(tag)
            todos = [todo for todo in todos if needle in todo.tags]
        total = len(todos)
        return todos[offset : offset + limit], total

    def __len__(self) -> int:
        with self._lock:
            return len(self._todos)


def get_todo_store(request: Request) -> TodoStore:
    """FastAPI dependency returning the store of the running application."""
    return request.app.state.todo_store


StoreDependency = Annotated[TodoStore, Depends(get_todo_store)]


# --------------------------------------------------------------------------- #
# Routes
# --------------------------------------------------------------------------- #


_NOT_FOUND_RESPONSE: Final[dict[str, Any]] = {
    "model": ErrorResponse,
    "description": "No todo with that id.",
}


def _build_router() -> APIRouter:
    """Build the router; the concrete store is injected per application."""
    router = APIRouter(prefix="/todos", tags=["todos"])

    @router.post(
        "",
        response_model=TodoOut,
        status_code=HTTPStatus.CREATED,
        summary="Create a todo",
    )
    def create_todo(payload: TodoCreate, store: StoreDependency) -> TodoOut:
        """Create a todo; ids start at 1 and are never reused."""
        todo = store.add(title=payload.title, done=payload.done, tags=payload.tags)
        return _to_schema(todo)

    @router.get(
        "",
        response_model=TodoPage,
        summary="List todos",
    )
    def list_todos(
        store: StoreDependency,
        done: Annotated[
            bool | None,
            Query(description="Keep only done (true) or only undone (false) todos."),
        ] = None,
        tag: Annotated[
            str | None,
            Query(
                description="Keep only todos carrying this tag; it is trimmed and "
                "lower-cased before matching."
            ),
        ] = None,
        limit: Annotated[
            int,
            Query(ge=1, le=MAX_LIMIT, description="Maximum number of items."),
        ] = DEFAULT_LIMIT,
        offset: Annotated[
            int,
            Query(ge=0, description="Number of matching items to skip."),
        ] = 0,
    ) -> TodoPage:
        """Return todos ordered by ascending id, plus the total match count."""
        items, total = store.search(done=done, tag=tag, limit=limit, offset=offset)
        return TodoPage(items=[_to_schema(todo) for todo in items], total=total)

    @router.get(
        "/{todo_id}",
        response_model=TodoOut,
        summary="Fetch a todo",
        responses={HTTPStatus.NOT_FOUND: _NOT_FOUND_RESPONSE},
    )
    def get_todo(
        todo_id: Annotated[int, Path(description="Identifier of the todo.")],
        store: StoreDependency,
    ) -> TodoOut:
        """Return a single todo, or 404 (unknown ids, including non-positive)."""
        todo = store.get(todo_id)
        if todo is None:
            raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail=NOT_FOUND_DETAIL)
        return _to_schema(todo)

    @router.patch(
        "/{todo_id}",
        response_model=TodoOut,
        summary="Update a todo",
        responses={HTTPStatus.NOT_FOUND: _NOT_FOUND_RESPONSE},
    )
    def update_todo(
        todo_id: Annotated[int, Path(description="Identifier of the todo.")],
        payload: TodoPatch,
        store: StoreDependency,
    ) -> TodoOut:
        """Update only the fields present in the body."""
        todo = store.update(todo_id, payload.changes())
        if todo is None:
            raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail=NOT_FOUND_DETAIL)
        return _to_schema(todo)

    @router.delete(
        "/{todo_id}",
        status_code=HTTPStatus.NO_CONTENT,
        response_model=None,
        summary="Delete a todo",
        responses={HTTPStatus.NOT_FOUND: _NOT_FOUND_RESPONSE},
    )
    def delete_todo(
        todo_id: Annotated[int, Path(description="Identifier of the todo.")],
        store: StoreDependency,
    ) -> Response:
        """Delete a todo, leaving its id unused forever."""
        if not store.delete(todo_id):
            raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail=NOT_FOUND_DETAIL)
        return Response(status_code=HTTPStatus.NO_CONTENT)

    return router


# --------------------------------------------------------------------------- #
# Application factory
# --------------------------------------------------------------------------- #


def create_app() -> FastAPI:
    """Build a Todo API application with its own independent, empty store."""
    app = FastAPI(
        title="Todo API",
        version="1.0.0",
        summary="A small in-memory todo REST API.",
        description=(
            "Todos are kept in memory only. Each application created by "
            "`create_app()` owns an independent, thread-safe store whose ids "
            "start at 1 and are never reused."
        ),
    )
    app.state.todo_store = TodoStore()
    app.include_router(_build_router())
    return app


def main() -> None:
    """Run the API locally with Uvicorn (``python -m todo_api``)."""
    import uvicorn

    uvicorn.run(create_app(), host="127.0.0.1", port=8000)


if __name__ == "__main__":
    main()
