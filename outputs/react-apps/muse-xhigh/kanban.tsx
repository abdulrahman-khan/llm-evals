import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  LayoutDashboard,
  ListTodo,
  Moon,
  Plus,
  Sun,
  Trash2,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import clsx from 'clsx';

type ColumnId = 'todo' | 'doing' | 'done';

interface Card {
  id: string;
  title: string;
  column: ColumnId;
}

interface ColumnConfig {
  id: ColumnId;
  title: string;
  description: string;
  icon: LucideIcon;
  iconClass: string;
  accentClass: string;
  emptyHint: string;
}

const STORAGE_KEY = 'kanban-v1';

const COLUMNS: ColumnConfig[] = [
  {
    id: 'todo',
    title: 'To do',
    description: 'Not started yet',
    icon: ListTodo,
    iconClass: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
    accentClass: 'border-l-sky-500',
    emptyHint: 'Add a card to get started.',
  },
  {
    id: 'doing',
    title: 'In progress',
    description: 'Currently being worked on',
    icon: Clock,
    iconClass: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
    accentClass: 'border-l-amber-500',
    emptyHint: 'Move a card here when work begins.',
  },
  {
    id: 'done',
    title: 'Done',
    description: 'Completed work',
    icon: CheckCircle2,
    iconClass: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
    accentClass: 'border-l-emerald-500',
    emptyHint: 'Finished cards will appear here.',
  },
];

function createId(): string {
  try {
    if (
      typeof globalThis.crypto !== 'undefined' &&
      typeof globalThis.crypto.randomUUID === 'function'
    ) {
      return globalThis.crypto.randomUUID();
    }
  } catch {
    // Fall through to the manual id below.
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function isColumnId(value: unknown): value is ColumnId {
  return value === 'todo' || value === 'doing' || value === 'done';
}

function normalizeCard(entry: unknown, fallbackColumn?: ColumnId): Card | null {
  if (typeof entry === 'string') {
    const title = entry.trim();
    if (!title || !fallbackColumn) return null;
    return { id: createId(), title, column: fallbackColumn };
  }

  if (!entry || typeof entry !== 'object') return null;

  const record = entry as Record<string, unknown>;
  if (typeof record.title !== 'string' || !record.title.trim()) return null;

  const columnCandidate = record.column ?? record.status ?? record.stage;
  const column = isColumnId(columnCandidate) ? columnCandidate : fallbackColumn;
  if (!column) return null;

  const id =
    typeof record.id === 'string' && record.id.trim() ? record.id : createId();

  return { id, title: record.title.trim(), column };
}

function loadCards(): Card[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);

    if (Array.isArray(parsed)) {
      return parsed
        .map((entry) => normalizeCard(entry))
        .filter((card): card is Card => card !== null);
    }

    if (parsed && typeof parsed === 'object') {
      const record = parsed as Record<string, unknown>;

      if (Array.isArray(record.cards)) {
        return record.cards
          .map((entry) => normalizeCard(entry))
          .filter((card): card is Card => card !== null);
      }

      const fromColumns: Card[] = [];
      for (const column of COLUMNS) {
        const list = record[column.id];
        if (Array.isArray(list)) {
          for (const entry of list) {
            const card = normalizeCard(entry, column.id);
            if (card) fromColumns.push(card);
          }
        }
      }
      if (COLUMNS.some((column) => Array.isArray(record[column.id]))) {
        return fromColumns;
      }
    }

    return [];
  } catch {
    return [];
  }
}

interface CardItemProps {
  card: Card;
  column: ColumnConfig;
  canMoveLeft: boolean;
  canMoveRight: boolean;
  onMove: (id: string, direction: -1 | 1) => void;
  onDelete: (id: string) => void;
}

function CardItem({
  card,
  column,
  canMoveLeft,
  canMoveRight,
  onMove,
  onDelete,
}: CardItemProps) {
  const actionButtonClass =
    'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-700/60 dark:hover:text-white dark:disabled:hover:bg-slate-900';

  return (
    <article
      data-testid="card"
      className={clsx(
        'rounded-xl border border-slate-200 border-l-4 bg-white p-3.5 shadow-sm transition hover:shadow-md dark:border-slate-700 dark:bg-slate-800',
        column.accentClass,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 flex-1 break-words text-sm font-medium leading-5 text-slate-900 dark:text-slate-50">
          {card.title}
        </p>
        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-700/60 dark:text-slate-300">
          {column.title}
        </span>
      </div>

      <div className="mt-3 flex items-center gap-1 border-t border-slate-100 pt-3 dark:border-slate-700/70">
        <button
          type="button"
          data-testid="move-left"
          aria-label={`Move "${card.title}" left`}
          title="Move left"
          disabled={!canMoveLeft}
          onClick={() => onMove(card.id, -1)}
          className={actionButtonClass}
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </button>

        <button
          type="button"
          data-testid="move-right"
          aria-label={`Move "${card.title}" right`}
          title="Move right"
          disabled={!canMoveRight}
          onClick={() => onMove(card.id, 1)}
          className={actionButtonClass}
        >
          <ChevronRight size={16} aria-hidden="true" />
        </button>

        <span className="flex-1" />

        <button
          type="button"
          data-testid="delete-card"
          aria-label={`Delete "${card.title}"`}
          title="Delete card"
          onClick={() => onDelete(card.id)}
          className={clsx(
            actionButtonClass,
            'hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 dark:hover:border-rose-500/30 dark:hover:bg-rose-500/10 dark:hover:text-rose-300',
          )}
        >
          <Trash2 size={16} aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}

export default function App() {
  const [cards, setCards] = useState<Card[]>(loadCards);
  const [title, setTitle] = useState('');
  const [hasError, setHasError] = useState(false);
  const [isDark, setIsDark] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cards));
    } catch {
      // Storage may be unavailable; the board still works in memory.
    }
  }, [cards]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  const countByColumn = COLUMNS.reduce<Record<ColumnId, number>>(
    (acc, column) => {
      acc[column.id] = cards.filter((card) => card.column === column.id).length;
      return acc;
    },
    { todo: 0, doing: 0, done: 0 },
  );

  const total = cards.length;
  const progress = total === 0 ? 0 : Math.round((countByColumn.done / total) * 100);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = title.trim();

    if (!trimmed) {
      setHasError(true);
      inputRef.current?.focus();
      return;
    }

    setCards((prev) => [
      ...prev,
      { id: createId(), title: trimmed, column: 'todo' },
    ]);
    setTitle('');
    setHasError(false);
    inputRef.current?.focus();
  };

  const moveCard = (id: string, direction: -1 | 1) => {
    setCards((prev) =>
      prev.map((card) => {
        if (card.id !== id) return card;
        const currentIndex = COLUMNS.findIndex((column) => column.id === card.column);
        const nextIndex = currentIndex + direction;
        if (nextIndex < 0 || nextIndex >= COLUMNS.length) return card;
        return { ...card, column: COLUMNS[nextIndex].id };
      }),
    );
  };

  const deleteCard = (id: string) => {
    setCards((prev) => prev.filter((card) => card.id !== id));
  };

  return (
    <div className="min-h-screen bg-slate-100 font-sans text-slate-900 antialiased dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-sky-500 text-white shadow-sm">
              <LayoutDashboard size={20} aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-lg font-bold tracking-tight sm:text-xl">
                Kanban Board
              </h1>
              <p className="text-xs text-slate-500 sm:text-sm dark:text-slate-400">
                Plan, track, and ship work in one place.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {total > 0 && (
              <button
                type="button"
                aria-label="Clear all cards"
                onClick={() => setCards([])}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Trash2 size={16} aria-hidden="true" />
                <span className="hidden sm:inline">Clear all</span>
              </button>
            )}

            <button
              type="button"
              aria-label="Toggle dark mode"
              aria-pressed={isDark}
              onClick={() => setIsDark((prev) => !prev)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {isDark ? (
                <Sun size={18} aria-hidden="true" />
              ) : (
                <Moon size={18} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <div className="grid gap-5 lg:grid-cols-3">
          <section
            aria-labelledby="add-card-heading"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6 lg:col-span-2"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2
                  id="add-card-heading"
                  className="text-base font-semibold tracking-tight"
                >
                  Add a new card
                </h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  New cards start in <span className="font-medium text-slate-700 dark:text-slate-200">To do</span> and
                  are saved automatically.
                </p>
              </div>
              <span className="hidden shrink-0 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300 sm:inline-flex">
                {total} {total === 1 ? 'card' : 'cards'} on board
              </span>
            </div>

            <form onSubmit={handleSubmit} className="mt-5">
              <label
                htmlFor="new-card-input"
                className="mb-2 block text-sm font-medium"
              >
                Card title
              </label>
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  ref={inputRef}
                  id="new-card-input"
                  data-testid="new-card"
                  type="text"
                  value={title}
                  onChange={(event) => {
                    setTitle(event.target.value);
                    if (hasError && event.target.value.trim().length > 0) {
                      setHasError(false);
                    }
                  }}
                  placeholder="e.g. Review the design mockups"
                  aria-invalid={hasError}
                  aria-describedby={hasError ? 'new-card-error' : undefined}
                  className={clsx(
                    'h-11 min-w-0 flex-1 rounded-xl border bg-white px-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:ring-4 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500',
                    hasError
                      ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15'
                      : 'border-slate-300 focus:border-indigo-500 focus:ring-indigo-500/15 dark:border-slate-700',
                  )}
                />
                <button
                  type="submit"
                  data-testid="add-card"
                  aria-label="Add card"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/30 active:bg-indigo-700"
                >
                  <Plus size={18} aria-hidden="true" />
                  Add card
                </button>
              </div>

              {hasError ? (
                <p
                  id="new-card-error"
                  role="alert"
                  className="mt-2 text-sm font-medium text-rose-600 dark:text-rose-400"
                >
                  Please enter a card title — empty titles can&apos;t be added.
                </p>
              ) : (
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  Press Enter to add a card.
                </p>
              )}
            </form>
          </section>

          <aside
            aria-label="Board progress"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6"
          >
            <h2 className="text-base font-semibold tracking-tight">
              Board progress
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {total === 0
                ? 'Add your first card to get started.'
                : `${countByColumn.done} of ${total} cards are done.`}
            </p>

            <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="mt-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              {progress}% complete
            </p>

            <div className="mt-5 grid grid-cols-3 gap-3">
              {[
                { label: 'To do', value: countByColumn.todo },
                { label: 'In progress', value: countByColumn.doing },
                { label: 'Done', value: countByColumn.done },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl bg-slate-50 px-2 py-3 text-center dark:bg-slate-800/70"
                >
                  <p className="text-lg font-bold leading-6">{stat.value}</p>
                  <p className="mt-1 text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    {stat.label}
                  </p>
                </div>
              ))}
            </div>

            <p className="mt-4 text-xs leading-5 text-slate-500 dark:text-slate-400">
              Your board is saved automatically in this browser and restored
              when you reload.
            </p>
          </aside>
        </div>

        <section aria-label="Kanban board" className="mt-6 sm:mt-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold tracking-tight sm:text-lg">
              Your board
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {total === 1 ? '1 card' : `${total} cards`}
            </p>
          </div>

          <div className="grid items-start gap-4 sm:gap-5 lg:grid-cols-3">
            {COLUMNS.map((column, columnIndex) => {
              const columnCards = cards.filter(
                (card) => card.column === column.id,
              );
              const Icon = column.icon;

              return (
                <section
                  key={column.id}
                  data-testid={`column-${column.id}`}
                  aria-label={`${column.title} column`}
                  className="rounded-2xl border border-slate-200 bg-slate-50/80 shadow-sm dark:border-slate-800 dark:bg-slate-900/60"
                >
                  <header className="flex items-center gap-3 border-b border-slate-200/80 px-4 py-4 dark:border-slate-800">
                    <span
                      className={clsx(
                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                        column.iconClass,
                      )}
                    >
                      <Icon size={18} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-semibold">{column.title}</h3>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {column.description}
                      </p>
                    </div>
                    <span className="inline-flex min-w-[1.75rem] shrink-0 items-center justify-center rounded-full bg-slate-200 px-2 py-0.5 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      <span data-testid={`count-${column.id}`}>
                        {columnCards.length}
                      </span>
                    </span>
                  </header>

                  <div className="min-h-[9rem] space-y-3 p-3 sm:p-4">
                    {columnCards.length === 0 ? (
                      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center dark:border-slate-700">
                        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-200/70 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                          <Icon size={18} aria-hidden="true" />
                        </span>
                        <p className="mt-3 text-sm font-medium text-slate-600 dark:text-slate-300">
                          No cards yet
                        </p>
                        <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">
                          {column.emptyHint}
                        </p>
                      </div>
                    ) : (
                      columnCards.map((card) => (
                        <CardItem
                          key={card.id}
                          card={card}
                          column={column}
                          canMoveLeft={columnIndex > 0}
                          canMoveRight={columnIndex < COLUMNS.length - 1}
                          onMove={moveCard}
                          onDelete={deleteCard}
                        />
                      ))
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </section>

        <p className="mt-6 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Info size={14} aria-hidden="true" className="shrink-0" />
          Use the arrow buttons on a card to move it between columns. Your
          board is saved automatically.
        </p>
      </main>
    </div>
  );
}
