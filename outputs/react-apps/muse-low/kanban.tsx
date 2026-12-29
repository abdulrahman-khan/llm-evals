import { useEffect, useState, type KeyboardEvent } from "react";
import {
  Plus,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Circle,
  LoaderCircle,
  CheckCircle2,
  ListTodo,
  AlertCircle,
  KanbanSquare,
} from "lucide-react";
import { clsx } from "clsx";

type ColumnId = "todo" | "doing" | "done";

interface CardItem {
  id: string;
  title: string;
  column: ColumnId;
}

const COLUMNS: Array<{
  id: ColumnId;
  title: string;
  description: string;
  icon: typeof Circle;
  accent: string;
  dot: string;
  headerBg: string;
}> = [
  {
    id: "todo",
    title: "To do",
    description: "Up next",
    icon: Circle,
    accent: "text-slate-600",
    dot: "bg-slate-400",
    headerBg: "bg-slate-100",
  },
  {
    id: "doing",
    title: "In progress",
    description: "Being worked on",
    icon: LoaderCircle,
    accent: "text-amber-600",
    dot: "bg-amber-500",
    headerBg: "bg-amber-50",
  },
  {
    id: "done",
    title: "Done",
    description: "Finished",
    icon: CheckCircle2,
    accent: "text-emerald-600",
    dot: "bg-emerald-500",
    headerBg: "bg-emerald-50",
  },
];

const STORAGE_KEY = "kanban-v1";

function isValidCards(value: unknown): value is CardItem[] {
  if (!Array.isArray(value)) return false;
  return value.every(
    (item) =>
      typeof item === "object" &&
      item !== null &&
      typeof (item as CardItem).id === "string" &&
      typeof (item as CardItem).title === "string" &&
      ((item as CardItem).column === "todo" ||
        (item as CardItem).column === "doing" ||
        (item as CardItem).column === "done")
  );
}

function loadInitialCards(): CardItem[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return isValidCards(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function App() {
  const [cards, setCards] = useState<CardItem[]>(loadInitialCards);
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cards));
    } catch {
      // storage unavailable — board still works in memory
    }
  }, [cards]);

  const addCard = () => {
    const trimmed = title.trim();
    if (!trimmed) {
      setError("Please enter a title for the card.");
      return;
    }
    setCards((prev) => [...prev, { id: createId(), title: trimmed, column: "todo" }]);
    setTitle("");
    setError("");
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      addCard();
    }
  };

  const moveCard = (id: string, direction: -1 | 1) => {
    setCards((prev) =>
      prev.map((card) => {
        if (card.id !== id) return card;
        const index = COLUMNS.findIndex((c) => c.id === card.column);
        const nextIndex = index + direction;
        if (nextIndex < 0 || nextIndex >= COLUMNS.length) return card;
        return { ...card, column: COLUMNS[nextIndex].id };
      })
    );
  };

  const deleteCard = (id: string) => {
    setCards((prev) => prev.filter((card) => card.id !== id));
  };

  const total = cards.length;
  const doneCount = cards.filter((c) => c.column === "done").length;
  const progress = total === 0 ? 0 : Math.round((doneCount / total) * 100);

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        {/* Header */}
        <header className="mb-6 flex flex-col gap-5 sm:mb-8 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              <KanbanSquare className="h-3.5 w-3.5" aria-hidden="true" />
              Project board
            </div>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Kanban Board</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-slate-600 dark:text-slate-400">
              Capture tasks, move them across the board, and keep your work in sync.
              Your board is saved automatically in this browser.
            </p>
          </div>

          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">Overall progress</span>
              <span className="font-semibold tabular-nums">{progress}% done</span>
            </div>
            <div
              className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
              role="progressbar"
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Overall progress"
            >
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              {total === 0
                ? "No cards yet — add your first task below."
                : `${doneCount} of ${total} card${total === 1 ? "" : "s"} completed.`}
            </p>
          </div>
        </header>

        {/* Add card */}
        <section
          aria-label="Add a card"
          className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <label htmlFor="new-card-input" className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <ListTodo className="h-4 w-4 text-slate-500" aria-hidden="true" />
            New card
          </label>
          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              id="new-card-input"
              data-testid="new-card"
              type="text"
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                if (error) setError("");
              }}
              onKeyDown={handleKeyDown}
              placeholder="What needs to be done? e.g. Review design mockups"
              aria-label="New card title"
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "new-card-error" : undefined}
              className={clsx(
                "min-w-0 flex-1 rounded-xl border bg-white px-4 py-2.5 text-sm shadow-sm outline-none transition placeholder:text-slate-400 focus:ring-2 dark:bg-slate-950 dark:placeholder:text-slate-500",
                error
                  ? "border-red-400 focus:border-red-500 focus:ring-red-100 dark:border-red-500 dark:focus:ring-red-950"
                  : "border-slate-300 focus:border-blue-500 focus:ring-blue-100 dark:border-slate-700 dark:focus:border-blue-400 dark:focus:ring-blue-950"
              )}
            />
            <button
              type="button"
              data-testid="add-card"
              onClick={addCard}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 active:scale-[0.99] dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200 dark:focus-visible:ring-offset-slate-900"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add card
            </button>
          </div>
          {error ? (
            <p
              id="new-card-error"
              role="alert"
              className="mt-3 flex items-center gap-1.5 text-sm font-medium text-red-600 dark:text-red-400"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {error}
            </p>
          ) : (
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              Press <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-sans text-[11px] font-semibold dark:border-slate-700 dark:bg-slate-800">Enter</kbd> to add. New cards go to <span className="font-medium text-slate-700 dark:text-slate-300">To do</span>.
            </p>
          )}
        </section>

        {/* Board */}
        <main
          aria-label="Kanban columns"
          className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-5"
        >
          {COLUMNS.map((column) => {
            const columnCards = cards.filter((card) => card.column === column.id);
            const Icon = column.icon;
            return (
              <section
                key={column.id}
                data-testid={`column-${column.id}`}
                aria-label={`${column.title} column`}
                className="flex min-h-[280px] flex-col rounded-2xl border border-slate-200 bg-slate-50/80 p-3 shadow-sm sm:p-4 dark:border-slate-800 dark:bg-slate-900/60"
              >
                <div className="mb-3 flex items-center justify-between gap-3 px-1">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className={clsx("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", column.headerBg, column.accent)}>
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="truncate text-sm font-bold leading-tight">{column.title}</h2>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">{column.description}</p>
                    </div>
                  </div>
                  <span
                    data-testid={`count-${column.id}`}
                    aria-label={`${columnCards.length} cards in ${column.title}`}
                    className="flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full bg-slate-200 px-2 text-xs font-bold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {columnCards.length}
                  </span>
                </div>

                <div className="flex flex-1 flex-col gap-3">
                  {columnCards.length === 0 ? (
                    <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 px-4 py-10 text-center dark:border-slate-700">
                      <span className={clsx("mb-2 h-2 w-2 rounded-full", column.dot)} aria-hidden="true" />
                      <p className="text-sm font-medium text-slate-500 dark:text-slate-400">No cards here yet</p>
                      <p className="mt-1 text-xs leading-5 text-slate-400 dark:text-slate-500">
                        {column.id === "todo"
                          ? "Add a card above to get started."
                          : "Move a card here when it is ready."}
                      </p>
                    </div>
                  ) : (
                    columnCards.map((card) => {
                      const columnIndex = COLUMNS.findIndex((c) => c.id === card.column);
                      const isFirst = columnIndex === 0;
                      const isLast = columnIndex === COLUMNS.length - 1;
                      return (
                        <article
                          key={card.id}
                          data-testid="card"
                          className="group rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm transition hover:border-slate-300 hover:shadow dark:border-slate-700 dark:bg-slate-900 dark:hover:border-slate-600"
                        >
                          <p className="break-words text-sm font-medium leading-6 text-slate-900 dark:text-slate-100">
                            {card.title}
                          </p>
                          <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                data-testid="move-left"
                                onClick={() => moveCard(card.id, -1)}
                                disabled={isFirst}
                                aria-label={`Move "${card.title}" left`}
                                title={isFirst ? "Already in first column" : `Move to ${COLUMNS[columnIndex - 1]?.title}`}
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition enabled:hover:bg-slate-50 enabled:hover:text-slate-900 enabled:active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:cursor-not-allowed disabled:opacity-35 dark:border-slate-700 dark:text-slate-300 dark:enabled:hover:bg-slate-800 dark:enabled:hover:text-white"
                              >
                                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                data-testid="move-right"
                                onClick={() => moveCard(card.id, 1)}
                                disabled={isLast}
                                aria-label={`Move "${card.title}" right`}
                                title={isLast ? "Already in last column" : `Move to ${COLUMNS[columnIndex + 1]?.title}`}
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition enabled:hover:bg-slate-50 enabled:hover:text-slate-900 enabled:active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:cursor-not-allowed disabled:opacity-35 dark:border-slate-700 dark:text-slate-300 dark:enabled:hover:bg-slate-800 dark:enabled:hover:text-white"
                              >
                                <ChevronRight className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
                            <button
                              type="button"
                              data-testid="delete-card"
                              onClick={() => deleteCard(card.id)}
                              aria-label={`Delete "${card.title}"`}
                              title="Delete card"
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-slate-400 transition hover:border-red-100 hover:bg-red-50 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400 active:scale-95 dark:text-slate-500 dark:hover:border-red-950 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </main>

        <footer className="mt-6 text-center text-xs text-slate-500 dark:text-slate-500">
          Use the arrows on each card to move it between columns. Changes are saved automatically.
        </footer>
      </div>
    </div>
  );
}
