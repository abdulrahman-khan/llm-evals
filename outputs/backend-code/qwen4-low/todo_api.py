"""In-memory todo REST API built with FastAPI and Pydantic v2.

:func:`create_app` builds a fully wired :class:`~fastapi.FastAPI` application
backed by a private :class:`TodoStore`. There is no database: the store is a
plain dictionary guarded by a lock, and every application created by the factory
gets its own, independent, empty store.

Run the API with::

    uvicorn todo_api:create_app --factory

Endpoints
---------
``POST   /todos``         201          create a todo
``GET    /todos``         200          list/filter/paginate todos
``GET    /todos/{id}``    200 | 404    fetch one todo
``PATCH  /todos/{id}``    200 | 404    partially update one todo
``DELETE /todos/{id}``    204 | 404    delete one todo

All errors use FastAPI's default ``{"detail": ...}`` shape.
"""

from __future__ import annotations

import threading
from collections.abc import Mapping, Sequence
from typing import Annotated, Any

from fastapi import FastAPI, HTTPException, Path, Query, Response, status
from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    ValidationInfo,
    field_validator,
)

__all__ = [
    "DEFAULT_LIMIT",
    "MAX_LIMIT",
    "MAX_TAGS",
    "MAX_TITLE_LENGTH",
    "Todo",
    "TodoCreate",
    "TodoNotFoundError",
    "TodoPage",
    "TodoPatch",
    "TodoStore",
    "create_app",
    "normalise_tag",
]

# --------------------------------------------------------------------------- #
# Limits
# --------------------------------------------------------------------------- #

MAX_TITLE_LENGTH = 200
"""Longest accepted title, measured *after* surrounding whitespace is stripped."""

MAX_TAGS = 10
"""Maximum number of distinct tags accepted per todo."""

DEFAULT_LIMIT = 20
"""Default page size used by ``GET /todos``."""

MAX_LIMIT = 100
"""Largest page size accepted by ``GET /todos``."""

# --------------------------------------------------------------------------- #
# Normalisation helpers (shared by every request model and by query params)
# --------------------------------------------------------------------------- #


def normalise_tag(value: str) -> str:
    """Return the canonical form used for tags and for the ``tag`` filter.

    Tags are stripped of surrounding whitespace and lowercased.
    """

    return value.strip().lower()


def _validate_title(value: str) -> str:
    """Strip surrounding whitespace, then require 1-``MAX_TITLE_LENGTH`` chars."""

    title = value.strip()
    if not title:
        raise ValueError("title must not be blank")
    if len(title) > MAX_TITLE_LENGTH:
        raise ValueError(f"title must be at most {MAX_TITLE_LENGTH} characters long")
    return title


def _validate_tag(value: str) -> str:
    """Normalise a single tag and reject entries that normalise to ``""``."""

    tag = normalise_tag(value)
    if not tag:
        raise ValueError("tags must not contain blank entries")
    return tag


def _validate_tags(values: list[str]) -> list[str]:
    """Drop duplicates (first occurrence wins) and enforce ``MAX_TAGS``."""

    unique = list(dict.fromkeys(values))  # dicts preserve insertion order
    if len(unique) > MAX_TAGS:
        raise ValueError(f"at most {MAX_TAGS} tags are allowed per todo")
    return unique


Title = Annotated[str, AfterValidator(_validate_title)]
"""A stripped, 1-``MAX_TITLE_LENGTH`` character string."""

Tag = Annotated[str, AfterValidator(_validate_tag)]
"""A single non-blank tag, stripped and lowercased."""

TagList = Annotated[list[Tag], AfterValidator(_validate_tags)]
"""A deduplicated tag list with at most ``MAX_TAGS`` entries."""


# --------------------------------------------------------------------------- #
# Models
# --------------------------------------------------------------------------- #


class Todo(BaseModel):
    """A todo item, both as stored by :class:`TodoStore` and as returned."""

    id: int = Field(ge=1, description="Unique, monotonically increasing identifier.")
    title: Title = Field(description="Todo title (stripped, 1-200 characters).")
    done: bool = Field(description="Whether the todo has been completed.")
    tags: TagList = Field(description="Tags (stripped, lowercased, unique).")


class TodoCreate(BaseModel):
    """Body accepted by ``POST /todos``."""

    model_config = ConfigDict(extra="forbid")

    title: Title = Field(description="Todo title (stripped, 1-200 characters).")
    done: bool = Field(default=False, description="Initial completion state.")
    tags: TagList = Field(
        default_factory=list, description="Initial tags (default: none)."
    )


class TodoPatch(BaseModel):
    """Body accepted by ``PATCH /todos/{id}``.

    Only the fields present in the body are changed. Unknown fields and
    explicit ``null`` values are rejected rather than ignored.
    """

    model_config = ConfigDict(extra="forbid")

    title: Title | None = None
    done: bool | None = None
    tags: TagList | None = None

    @field_validator("title", "done", "tags", mode="before")
    @classmethod
    def _reject_explicit_null(cls, value: Any, info: ValidationInfo) -> Any:
        # Absent keys never reach this validator (their defaults are not
        # validated), so a ``None`` here means the client sent an explicit null.
        if value is None:
            raise ValueError(f"`{info.field_name}` must not be null")
        return value


class TodoPage(BaseModel):
    """Response body of ``GET /todos``."""

    items: list[Todo] = Field(description="Todos matching the filters, by id ascending.")
    total: int = Field(
        ge=0,
        description="Number of todos matching the filters, before limit/offset.",
    )


class TodoNotFoundError(HTTPException):
    """404 raised when a todo id does not exist."""

    def __init__(self, todo_id: int) -> None:
        super().__init__(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"todo {todo_id} not found",
        )


# --------------------------------------------------------------------------- #
# Storage
# --------------------------------------------------------------------------- #


class TodoStore:
    """Thread-safe, in-memory collection of todos.

    Every read and every mutation happens under a :class:`threading.Lock`, and
    the store hands out deep copies of the models it owns, so concurrent
    requests can neither interleave half-applied updates nor mutate stored
    state by accident. The lock is never held across an ``await``, which keeps
    the store correct for ``async def`` endpoints (one event loop) as well as
    for sync endpoints (worker threads).

    Ids are allocated monotonically and are never reused, even after deletes.
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._todos: dict[int, Todo] = {}
        self._next_id: int = 1

    # -- internals --------------------------------------------------------- #

    @staticmethod
    def _clone(todo: Todo) -> Todo:
        """Return a copy the store does not share with its caller."""

        return todo.model_copy(deep=True)

    # -- reads ------------------------------------------------------------- #

    def get(self, todo_id: int) -> Todo | None:
        """Return a copy of the todo, or ``None`` if it does not exist."""

        with self._lock:
            todo = self._todos.get(todo_id)
            return None if todo is None else self._clone(todo)

    def list(
        self,
        *,
        done: bool | None = None,
        tag: str | None = None,
        limit: int = DEFAULT_LIMIT,
        offset: int = 0,
    ) -> tuple[list[Todo], int]:
        """Return ``(page, total)`` for filtered todos ordered by id ascending.

        ``total`` is the number of todos matching the filters, before
        ``limit``/``offset`` are applied.
        """

        with self._lock:
            matches = [
                todo
                for todo in sorted(self._todos.values(), key=lambda todo: todo.id)
                if (done is None or todo.done == done)
                and (tag is None or tag in todo.tags)
            ]
            total = len(matches)
            page = [self._clone(todo) for todo in matches[offset : offset + limit]]
            return page, total

    # -- writes ------------------------------------------------------------ #

    def create(
        self,
        *,
        title: str,
        done: bool = False,
        tags: Sequence[str] = (),
    ) -> Todo:
        """Store a new todo and return a copy of it."""

        with self._lock:
            todo = Todo(id=self._next_id, title=title, done=done, tags=list(tags))
            self._next_id += 1  # ids are never reused, deletes included
            self._todos[todo.id] = todo
            return self._clone(todo)

    def update(self, todo_id: int, changes: Mapping[str, Any]) -> Todo | None:
        """Apply ``changes`` (a subset of the todo fields) and return the result.

        Returns ``None`` when the todo does not exist.
        """

        with self._lock:
            current = self._todos.get(todo_id)
            if current is None:
                return None
            updated = Todo(
                id=todo_id,
                title=changes.get("title", current.title),
                done=changes.get("done", current.done),
                tags=list(changes.get("tags", current.tags)),
            )
            self._todos[todo_id] = updated
            return self._clone(updated)

    def delete(self, todo_id: int) -> bool:
        """Remove a todo, returning whether it existed."""

        with self._lock:
            return self._todos.pop(todo_id, None) is not None


# --------------------------------------------------------------------------- #
# Query / path parameters
# --------------------------------------------------------------------------- #

TodoIdPath = Annotated[
    int,
    Path(description="Identifier of the todo."),
]
DoneFilter = Annotated[
    bool | None,
    Query(description="Keep only completed (``true``) or incomplete (``false``) todos."),
]
TagFilter = Annotated[
    str | None,
    Query(description="Keep only todos carrying this tag; matched case-insensitively."),
]
LimitParam = Annotated[
    int,
    Query(ge=1, le=MAX_LIMIT, description=f"Page size, 1-{MAX_LIMIT}."),
]
OffsetParam = Annotated[
    int,
    Query(ge=0, description="Number of matching todos to skip."),
]

_ROUTE_TAGS: list[str] = ["todos"]
_DESCRIPTIONS: dict[str, str] = {
    "create_todo": "Create a todo and return it with its freshly allocated id.",
    "list_todos": "List todos ordered by id, optionally filtered by completion or tag.",
    "get_todo": "Fetch a single todo by id.",
    "update_todo": "Update the fields supplied in the body; omit the others.",
    "delete_todo": "Delete a todo; its id is never reused.",
}


# --------------------------------------------------------------------------- #
# Application factory
# --------------------------------------------------------------------------- #


def create_app() -> FastAPI:
    """Build a todo API application with its own independent, empty store.

    Successive calls never share state: each application owns a fresh
    :class:`TodoStore`, starting at id ``1``.
    """

    store = TodoStore()
    app = FastAPI(
        title="Todo API",
        summary="Minimal in-memory todo REST API.",
        version="1.0.0",
        openapi_tags=[
            {"name": "todos", "description": "Create, list, update and delete todos."},
        ],
    )
    app.state.store = store

    @app.post(
        "/todos",
        response_model=Todo,
        status_code=status.HTTP_201_CREATED,
        tags=_ROUTE_TAGS,
        summary="Create a todo",
        description=_DESCRIPTIONS["create_todo"],
    )
    async def create_todo(payload: TodoCreate) -> Todo:
        return store.create(title=payload.title, done=payload.done, tags=payload.tags)

    @app.get(
        "/todos",
        response_model=TodoPage,
        tags=_ROUTE_TAGS,
        summary="List todos",
        description=_DESCRIPTIONS["list_todos"],
    )
    async def list_todos(
        done: DoneFilter = None,
        tag: TagFilter = None,
        limit: LimitParam = DEFAULT_LIMIT,
        offset: OffsetParam = 0,
    ) -> TodoPage:
        # The filter is normalised exactly like the stored tags, so `?tag=Foo`
        # matches a todo tagged `foo`. An empty filter matches nothing.
        items, total = store.list(
            done=done,
            tag=None if tag is None else normalise_tag(tag),
            limit=limit,
            offset=offset,
        )
        return TodoPage(items=items, total=total)

    @app.get(
        "/todos/{todo_id}",
        response_model=Todo,
        tags=_ROUTE_TAGS,
        summary="Fetch a todo",
        description=_DESCRIPTIONS["get_todo"],
    )
    async def get_todo(todo_id: TodoIdPath) -> Todo:
        todo = store.get(todo_id)
        if todo is None:
            raise TodoNotFoundError(todo_id)
        return todo

    @app.patch(
        "/todos/{todo_id}",
        response_model=Todo,
        status_code=status.HTTP_200_OK,
        tags=_ROUTE_TAGS,
        summary="Update a todo",
        description=_DESCRIPTIONS["update_todo"],
    )
    async def update_todo(todo_id: TodoIdPath, payload: TodoPatch) -> Todo:
        updated = store.update(todo_id, payload.model_dump(exclude_unset=True))
        if updated is None:
            raise TodoNotFoundError(todo_id)
        return updated

    @app.delete(
        "/todos/{todo_id}",
        status_code=status.HTTP_204_NO_CONTENT,
        response_model=None,  # nothing is returned: 204 carries an empty body
        tags=_ROUTE_TAGS,
        summary="Delete a todo",
        description=_DESCRIPTIONS["delete_todo"],
    )
    async def delete_todo(todo_id: TodoIdPath) -> Response:
        if not store.delete(todo_id):
            raise TodoNotFoundError(todo_id)
        return Response(status_code=status.HTTP_204_NO_CONTENT)

    return app


if __name__ == "__main__":  # pragma: no cover
    import uvicorn

    uvicorn.run(create_app, factory=True)
