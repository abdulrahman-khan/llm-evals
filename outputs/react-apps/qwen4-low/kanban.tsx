import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Trash2, KanbanSquare, CircleDashed, Loader2, CheckCircle2 } from "lucide-react";
import clsx from "clsx";

type ColumnId = "todo" | "doing" | "done";

type Card = {
  id: string;
  title: string;
  column: ColumnId;
};

type State = {
  cards: Card[];
};

const STORAGE_KEY = "kanban-v1";

const COLUMNS: { id: ColumnId; title: string; Icon: typeof CircleDashed; accent: string; dot: string }[] = [
  {
    id: "todo",
    title: "To do",
    Icon: CircleDashed,
    accent: "text-slate-600 dark:text-slate-300",
    dot: "bg-slate-400",
  },
  {
    id: "doing",
    title: "In progress",
    Icon: Loader2,
    accent: "text-blue-600 dark:text-blue-300",
    dot: "bg-blue-500",
  },
  {
    id: "done",
    title: "Done",
    Icon: CheckCircle2,
    accent: "text-emerald-600 dark:text-emerald-300",
    dot: "bg-emerald-500",
  },
];

const ORDER: ColumnId[] = ["todo", "doing", "done"];

function isColumnId(value: unknown): value is ColumnId {
  return value === "todo" || value === "doing" || value === "done";
}

function parseState(raw: string | null): State | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const cardsRaw = (parsed as Record<string, unknown>).cards;
    if (!Array.isArray(cardsRaw)) return null;
    const cards: Card[] = [];
    for (const item of cardsRaw) {
      if (typeof item !== "object" || item === null) return null;
      const rec = item as Record<string, unknown>;
      if (typeof rec.id !== "string") return null;
      if (typeof rec.title !== "string") return null;
      if (!isColumnId(rec.column)) return null;
      cards.push({ id: rec.id, title: rec.title, column: rec.column });
    }
    return { cards };
  } catch {
    return null;
  }
}

function makeId(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
      return crypto.randomUUID();
    }
  } catch {
    /* ignore */
  }
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

const SEED: Card[] = [
  { id: makeId(), title: "Draft onboarding email", column: "todo" },
  { id: makeId(), title: "Review open pull requests", column: "doing" },
  { id: makeId(), title: "Ship settings page", column: "done" },
];

export default function App() {
  const [cards, setCards] = useState<Card[]>(() => {
    if (typeof window === "undefined") return SEED;
    const restored = parseState(window.localStorage.getItem(STORAGE_KEY));
    return restored ? restored.cards : SEED;
  });
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ cards } satisfies State));
    } catch {
      /* storage unavailable — ignore */
    }
  }, [cards]);

  const addCard = useCallback(() => {
    const title = draft.trim();
    if (!title) {
      setError("Give the card a title first.");
      inputRef.current?.focus();
      return;
    }
    setCards((prev) => [{ id: makeId(), title, column: "todo" }, ...prev]);
    setDraft("");
    setError(null);
    inputRef.current?.focus();
  }, [draft]);

  const moveCard = useCallback((id: string, direction: -1 | 1) => {
    setCards((prev) =>
      prev.map((card) => {
        if (card.id !== id) return card;
        const index = ORDER.indexOf(card.column);
        const next = index + direction;
        if (next < 0 || next >= ORDER.length) return card;
        return { ...card, column: ORDER[next] };
      }),
    );
  }, []);

  const deleteCard = useCallback((id: string) => {
    setCards((prev) => prev.filter((card) => card.id !== id));
  }, []);

  const grouped = useMemo(() => {
    const map: Record<ColumnId, Card[]> = { todo: [], doing: [], done: [] };
    for (const card of cards) map[card.column].push(card);
    return map;
  }, [cards]);

  const total = cards.length;
  const doneCount = grouped.done.length;
  const progress = total === 0 ? 0 : Math.round((doneCount / total) * 100);

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <header className="mb-8">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <KanbanSquare className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Product Board
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {total} {total === 1 ? "card" : "cards"} · {progress}% complete
              </p>
            </div>
          </div>

          <div
            className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5"
            role="form"
            aria-label="Add a new card"
          >
            <label
              htmlFor="new-card-input"
              className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              New card
            </label>
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="flex-1">
                <input
                  id="new-card-input"
                  ref={inputRef}
                  data-testid="new-card"
                  type="text"
                  value={draft}
                  placeholder="e.g. Write release notes"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? "new-card-error" : "new-card-hint"}
                  onChange={(event) => {
                    setDraft(event.target.value);
                    if (error) setError(null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addCard();
                    }
                  }}
                  className={clsx(
                    "w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none transition",
                    "placeholder:text-slate-400 dark:bg-slate-950",
                    "focus:ring-2 focus:ring-indigo-500/40",
                    error
                      ? "border-rose-400 dark:border-rose-500"
                      : "border-slate-300 dark:border-slate-700",
                  )}
                />
              </div>
              <button
                type="button"
                data-testid="add-card"
                onClick={addCard}
                className={clsx(
                  "inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white",
                  "shadow-sm transition hover:bg-indigo-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600",
                )}
              >
                <Plus className="size-4" aria-hidden="true" />
                Add card
              </button>
            </div>
            {error ? (
              <p
                id="new-card-error"
                className="mt-2 text-sm text-rose-600 dark:text-rose-400"
              >
                {error}
              </p>
            ) : (
              <p
                id="new-card-hint"
                className="mt-2 text-sm text-slate-500 dark:text-slate-400"
              >
                New cards land in <span className="font-medium">To do</span>. Press
                Enter to add.
              </p>
            )}
          </div>
        </header>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-5">
          {COLUMNS.map(({ id, title, Icon, accent, dot }) => {
            const items = grouped[id];
            const colIndex = ORDER.indexOf(id);
            return (
              <section
                key={id}
                data-testid={`column-${id}`}
                aria-labelledby={`heading-${id}`}
                className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-slate-50/70 p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900/60 sm:p-4"
              >
                <div className="mb-3 flex items-center justify-between gap-2 px-1">
                  <h2
                    id={`heading-${id}`}
                    className={clsx(
                      "flex min-w-0 items-center gap-2 text-sm font-semibold",
                      accent,
                    )}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{title}</span>
                  </h2>
                  <span
                    data-testid={`count-${id}`}
                    className="shrink-0 rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-600 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700"
                  >
                    {items.length}
                  </span>
                </div>

                <ul className="flex flex-1 flex-col gap-2.5">
                  {items.map((card) => (
                    <li
                      key={card.id}
                      data-testid="card"
                      className="group rounded-xl border border-slate-200 bg-white p-3 shadow-sm transition hover:border-indigo-300 hover:shadow dark:border-slate-700 dark:bg-slate-900 dark:hover:border-indigo-500"
                    >
                      <div className="flex items-start gap-2">
                        <span
                          className={clsx(
                            "mt-1.5 size-2 shrink-0 rounded-full",
                            dot,
                          )}
                          aria-hidden="true"
                        />
                        <p className="min-w-0 flex-1 break-words text-sm font-medium leading-snug">
                          {card.title}
                        </p>
                      </div>

                      <div className="mt-3 flex items-center gap-1 border-t border-slate-100 pt-2 dark:border-slate-800">
                        <button
                          type="button"
                          data-testid="move-left"
                          onClick={() => moveCard(card.id, -1)}
                          disabled={colIndex === 0}
                          aria-label={`Move “${card.title}” left`}
                          title={colIndex === 0 ? "Already leftmost" : "Move left"}
                          className={clsx(
                            "rounded-md p-1.5 text-slate-500 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-500",
                            "hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100",
                            colIndex === 0 &&
                              "invisible pointer-events-none opacity-0",
                          )}
                        >
                          <ChevronLeft className="size-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          data-testid="move-right"
                          onClick={() => moveCard(card.id, 1)}
                          disabled={colIndex === ORDER.length - 1}
                          aria-label={`Move “${card.title}” right`}
                          title={
                            colIndex === ORDER.length - 1
                              ? "Already rightmost"
                              : "Move right"
                          }
                          className={clsx(
                            "rounded-md p-1.5 text-slate-500 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-500",
                            "hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100",
                            colIndex === ORDER.length - 1 &&
                              "invisible pointer-events-none opacity-0",
                          )}
                        >
                          <ChevronRight className="size-4" aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          data-testid="delete-card"
                          onClick={() => deleteCard(card.id)}
                          aria-label={`Delete “${card.title}”`}
                          title="Delete card"
                          className="ml-auto rounded-md p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-rose-500 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}

                  {items.length === 0 && (
                    <li className="rounded-xl border border-dashed border-slate-300 px-3 py-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                      Nothing here yet.
                    </li>
                  )}
                </ul>
              </section>
            );
          })}
        </div>

        <footer className="mt-8 text-center text-xs text-slate-400 dark:text-slate-500">
          Saved locally under <code className="font-mono">{STORAGE_KEY}</code>
        </footer>
      </div>
    </div>
  );
}
