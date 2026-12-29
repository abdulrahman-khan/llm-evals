import { useEffect, useMemo, useState, type FormEvent } from "react";
import clsx from "clsx";
import {
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleCheckBig,
  CircleDashed,
  ClipboardList,
  LoaderCircle,
  Plus,
  Trash2,
  type LucideIcon,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Types & constants                                                   */
/* ------------------------------------------------------------------ */

type ColumnId = "todo" | "doing" | "done";

interface Card {
  id: string;
  title: string;
  column: ColumnId;
}

const STORAGE_KEY = "kanban-v1";

const COLUMN_IDS: readonly ColumnId[] = ["todo", "doing", "done"];

interface ColumnConfig {
  id: ColumnId;
  title: string;
  icon: LucideIcon;
  iconClass: string;
  badgeClass: string;
  barClass: string;
}

const COLUMNS: readonly ColumnConfig[] = [
  {
    id: "todo",
    title: "To do",
    icon: Circle,
    iconClass: "text-sky-500 dark:text-sky-400",
    badgeClass:
      "bg-sky-500/10 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300",
    barClass: "bg-sky-500",
  },
  {
    id: "doing",
    title: "In progress",
    icon: LoaderCircle,
    iconClass: "text-amber-500 dark:text-amber-400",
    badgeClass:
      "bg-amber-500/10 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300",
    barClass: "bg-amber-500",
  },
  {
    id: "done",
    title: "Done",
    icon: CircleCheckBig,
    iconClass: "text-emerald-500 dark:text-emerald-400",
    badgeClass:
      "bg-emerald-500/10 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300",
    barClass: "bg-emerald-500",
  },
];

const COLUMNS_BY_ID: Record<ColumnId, ColumnConfig> = Object.fromEntries(
  COLUMNS.map((column) => [column.id, column])
) as Record<ColumnId, ColumnConfig>;

const iconButtonClass = clsx(
  "inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition",
  "hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500",
  "dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200",
  "disabled:pointer-events-none disabled:opacity-30"
);

/* ------------------------------------------------------------------ */
/* Persistence helpers                                                 */
/* ------------------------------------------------------------------ */

function makeId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `card-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 10)}`;
}

function parseStoredCards(raw: string): Card[] | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(data)) return null;

  const cards: Card[] = [];
  for (const item of data) {
    if (
      typeof item !== "object" ||
      item === null ||
      typeof (item as Card).id !== "string" ||
      typeof (item as Card).title !== "string" ||
      typeof (item as Card).column !== "string" ||
      !COLUMN_IDS.includes((item as Card).column as ColumnId)
    ) {
      return null;
    }
    cards.push({
      id: (item as Card).id,
      title: (item as Card).title,
      column: (item as Card).column as ColumnId,
    });
  }
  return cards;
}

function loadCards(): Card[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return [];
    return parseStoredCards(raw) ?? [];
  } catch {
    return [];
  }
}

/* ------------------------------------------------------------------ */
/* Card                                                                */
/* ------------------------------------------------------------------ */

interface KanbanCardProps {
  card: Card;
  onMove: (id: string, direction: -1 | 1) => void;
  onDelete: (id: string) => void;
}

function KanbanCard({ card, onMove, onDelete }: KanbanCardProps) {
  const index = COLUMN_IDS.indexOf(card.column);
  const prevColumn =
    index > 0 ? COLUMNS_BY_ID[COLUMN_IDS[index - 1]] : null;
  const nextColumn =
    index < COLUMN_IDS.length - 1
      ? COLUMNS_BY_ID[COLUMN_IDS[index + 1]]
      : null;

  return (
    <article
      data-testid="card"
      className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm transition-shadow hover:shadow-md dark:border-slate-700/80 dark:bg-slate-900"
    >
      <p className="break-words text-sm font-medium leading-snug text-slate-800 dark:text-slate-100">
        {card.title}
      </p>
      <div className="mt-3 flex items-center gap-0.5">
        <button
          type="button"
          data-testid="move-left"
          disabled={prevColumn === null}
          onClick={() => onMove(card.id, -1)}
          aria-label={
            prevColumn !== null
              ? `Move “${card.title}” to ${prevColumn.title}`
              : "Move left"
          }
          className={iconButtonClass}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          data-testid="move-right"
          disabled={nextColumn === null}
          onClick={() => onMove(card.id, 1)}
          aria-label={
            nextColumn !== null
              ? `Move “${card.title}” to ${nextColumn.title}`
              : "Move right"
          }
          className={iconButtonClass}
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </button>
        <span className="flex-1" aria-hidden="true" />
        <button
          type="button"
          data-testid="delete-card"
          onClick={() => onDelete(card.id)}
          aria-label={`Delete “${card.title}”`}
          className={clsx(
            iconButtonClass,
            "hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
          )}
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Column                                                              */
/* ------------------------------------------------------------------ */

interface BoardColumnProps {
  column: ColumnConfig;
  cards: Card[];
  onMove: (id: string, direction: -1 | 1) => void;
  onDelete: (id: string) => void;
}

function BoardColumn({ column, cards, onMove, onDelete }: BoardColumnProps) {
  const Icon = column.icon;

  return (
    <section
      data-testid={`column-${column.id}`}
      aria-labelledby={`column-heading-${column.id}`}
      className="flex min-h-72 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/70"
    >
      <div
        className={clsx("h-1.5 w-full", column.barClass)}
        aria-hidden="true"
      />
      <header className="flex items-center justify-between gap-3 px-4 pb-3 pt-3.5">
        <div className="flex min-w-0 items-center gap-2">
          <Icon
            className={clsx("size-4 shrink-0", column.iconClass)}
            aria-hidden="true"
          />
          <h2
            id={`column-heading-${column.id}`}
            className="truncate text-sm font-semibold tracking-tight"
          >
            {column.title}
          </h2>
        </div>
        <span
          data-testid={`count-${column.id}`}
          className={clsx(
            "inline-flex h-6 min-w-6 items-center justify-center rounded-full px-2 text-xs font-semibold tabular-nums",
            column.badgeClass
          )}
        >
          {cards.length}
        </span>
      </header>

      <div className="flex flex-1 flex-col gap-2.5 px-3 pb-3">
        {cards.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300/80 px-4 py-10 text-center dark:border-slate-700">
            <CircleDashed
              className="size-5 text-slate-300 dark:text-slate-600"
              aria-hidden="true"
            />
            <p className="text-xs text-slate-400 dark:text-slate-500">
              No cards here yet
            </p>
          </div>
        ) : (
          cards.map((card) => (
            <KanbanCard
              key={card.id}
              card={card}
              onMove={onMove}
              onDelete={onDelete}
            />
          ))
        )}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* App                                                                 */
/* ------------------------------------------------------------------ */

export default function App() {
  const [cards, setCards] = useState<Card[]>(loadCards);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cards));
    } catch {
      // localStorage unavailable (e.g. private browsing) — persistence is
      // best-effort only.
    }
  }, [cards]);

  const cardsByColumn = useMemo(() => {
    const grouped: Record<ColumnId, Card[]> = { todo: [], doing: [], done: [] };
    for (const card of cards) grouped[card.column].push(card);
    return grouped;
  }, [cards]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (trimmed === "") {
      setError("Enter a title before adding a card.");
      return;
    }
    setCards((prev) => [
      ...prev,
      { id: makeId(), title: trimmed, column: "todo" },
    ]);
    setTitle("");
    setError(null);
  };

  const moveCard = (id: string, direction: -1 | 1) => {
    setCards((prev) =>
      prev.map((card) => {
        if (card.id !== id) return card;
        const index = COLUMN_IDS.indexOf(card.column);
        const nextIndex = index + direction;
        if (nextIndex < 0 || nextIndex >= COLUMN_IDS.length) return card;
        return { ...card, column: COLUMN_IDS[nextIndex] };
      })
    );
  };

  const deleteCard = (id: string) => {
    setCards((prev) => prev.filter((card) => card.id !== id));
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 antialiased dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex size-11 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-md shadow-indigo-600/20">
              <ClipboardList className="size-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight sm:text-xl">
                Kanban board
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Plan it, move it, ship it.
              </p>
            </div>
          </div>
          <p className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            {cards.length} {cards.length === 1 ? "card" : "cards"} total
          </p>
        </header>

        {/* Add card */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="mt-8 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5"
        >
          <label
            htmlFor="new-card"
            className="mb-2 block text-sm font-semibold tracking-tight"
          >
            Add a card
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="new-card"
              data-testid="new-card"
              type="text"
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                if (error !== null && event.target.value.trim() !== "") {
                  setError(null);
                }
              }}
              placeholder="e.g. Draft the release notes"
              autoComplete="off"
              maxLength={120}
              aria-invalid={error !== null}
              aria-describedby={error !== null ? "new-card-error" : undefined}
              className={clsx(
                "min-w-0 flex-1 rounded-lg border bg-white px-3.5 py-2 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500",
                error !== null
                  ? "border-rose-400 focus:border-rose-500 focus:ring-4 focus:ring-rose-500/10 dark:border-rose-500/70"
                  : "border-slate-300 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 dark:border-slate-700 dark:focus:border-indigo-400"
              )}
            />
            <button
              type="submit"
              data-testid="add-card"
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-indigo-600/20 transition hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 active:scale-[0.98]"
            >
              <Plus className="size-4" aria-hidden="true" />
              Add card
            </button>
          </div>
          {error !== null && (
            <p
              id="new-card-error"
              role="alert"
              className="mt-2 text-sm text-rose-600 dark:text-rose-400"
            >
              {error}
            </p>
          )}
        </form>

        {/* Board */}
        <main className="mt-6 grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-3">
          {COLUMNS.map((column) => (
            <BoardColumn
              key={column.id}
              column={column}
              cards={cardsByColumn[column.id]}
              onMove={moveCard}
              onDelete={deleteCard}
            />
          ))}
        </main>

        <footer className="mt-8 text-center text-xs text-slate-400 dark:text-slate-500">
          Your board is saved locally in this browser and restored on reload.
        </footer>
      </div>
    </div>
  );
}
