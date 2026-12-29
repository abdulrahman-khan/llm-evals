import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Moon,
  Search,
  SearchX,
  Sun,
  Users,
  X,
} from "lucide-react";
import clsx from "clsx";
import { format, parseISO } from "date-fns";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type Column,
  type ColumnFiltersState,
  type PaginationState,
  type SortingState,
} from "@tanstack/react-table";

/* ------------------------------------------------------------------ */
/* Data                                                                */
/* ------------------------------------------------------------------ */

type Employee = {
  id: number;
  name: string;
  department: string;
  salary: number;
  startDate: string;
};

const employees: Employee[] = [
  { id: 1, name: "Lucas Patel", department: "Marketing", salary: 145000, startDate: "2022-07-03" },
  { id: 2, name: "Aisha Haddad", department: "Support", salary: 179500, startDate: "2016-07-17" },
  { id: 3, name: "Ivan Rossi", department: "Support", salary: 118000, startDate: "2021-10-16" },
  { id: 4, name: "Ava Haddad", department: "Sales", salary: 85000, startDate: "2015-12-17" },
  { id: 5, name: "Emma Brown", department: "Support", salary: 161500, startDate: "2022-03-16" },
  { id: 6, name: "Chen Nguyen", department: "Finance", salary: 172000, startDate: "2026-09-09" },
  { id: 7, name: "Aisha Novak", department: "Marketing", salary: 192000, startDate: "2025-09-23" },
  { id: 8, name: "Ivan Rossi", department: "Finance", salary: 103500, startDate: "2019-05-01" },
  { id: 9, name: "Liam Smith", department: "Support", salary: 169000, startDate: "2023-08-12" },
  { id: 10, name: "Priya Kim", department: "Finance", salary: 171000, startDate: "2023-08-26" },
  { id: 11, name: "Ethan Cohen", department: "Engineering", salary: 126000, startDate: "2020-08-26" },
  { id: 12, name: "Emma Silva", department: "Support", salary: 118000, startDate: "2022-03-14" },
  { id: 13, name: "Ivan Nguyen", department: "Marketing", salary: 179500, startDate: "2020-02-07" },
  { id: 14, name: "Ethan Smith", department: "Finance", salary: 55500, startDate: "2016-01-15" },
  { id: 15, name: "Noah Haddad", department: "Sales", salary: 115000, startDate: "2016-10-02" },
  { id: 16, name: "Sofia Novak", department: "Marketing", salary: 91500, startDate: "2015-06-22" },
  { id: 17, name: "Ivan Brown", department: "Sales", salary: 191500, startDate: "2018-08-19" },
  { id: 18, name: "Mia Haddad", department: "Support", salary: 126000, startDate: "2016-07-22" },
  { id: 19, name: "Omar Smith", department: "Support", salary: 130000, startDate: "2023-07-13" },
  { id: 20, name: "Mia Cohen", department: "Sales", salary: 148000, startDate: "2015-02-13" },
  { id: 21, name: "Noah Patel", department: "Marketing", salary: 142000, startDate: "2015-01-17" },
  { id: 22, name: "Ivan Okafor", department: "Marketing", salary: 167000, startDate: "2020-02-16" },
  { id: 23, name: "Yuki Haddad", department: "Support", salary: 95500, startDate: "2017-10-17" },
  { id: 24, name: "Priya Rossi", department: "Support", salary: 138000, startDate: "2022-10-08" },
  { id: 25, name: "Noah Cohen", department: "Finance", salary: 60500, startDate: "2018-11-06" },
  { id: 26, name: "Liam Novak", department: "Support", salary: 64000, startDate: "2022-11-07" },
  { id: 27, name: "Ivan Brown", department: "Engineering", salary: 85000, startDate: "2025-09-07" },
  { id: 28, name: "Mia Smith", department: "Sales", salary: 151500, startDate: "2019-07-18" },
  { id: 29, name: "Ethan Nguyen", department: "Finance", salary: 130000, startDate: "2017-06-06" },
  { id: 30, name: "Sofia Silva", department: "Finance", salary: 158000, startDate: "2019-08-06" },
  { id: 31, name: "Zara Cohen", department: "Finance", salary: 165500, startDate: "2016-09-26" },
  { id: 32, name: "Sofia Nguyen", department: "Sales", salary: 111000, startDate: "2015-02-15" },
  { id: 33, name: "Zara Rossi", department: "Support", salary: 98500, startDate: "2015-06-28" },
  { id: 34, name: "Omar Okafor", department: "Support", salary: 198500, startDate: "2023-04-04" },
  { id: 35, name: "Sofia Cohen", department: "Support", salary: 106500, startDate: "2024-05-19" },
  { id: 36, name: "Sofia Novak", department: "Support", salary: 85500, startDate: "2016-05-04" },
  { id: 37, name: "Ethan Smith", department: "Engineering", salary: 67000, startDate: "2020-12-26" },
  { id: 38, name: "Omar Novak", department: "Engineering", salary: 181500, startDate: "2020-05-19" },
  { id: 39, name: "Noah Kim", department: "Marketing", salary: 93000, startDate: "2019-05-03" },
  { id: 40, name: "Ava Rossi", department: "Marketing", salary: 158000, startDate: "2015-01-04" },
  { id: 41, name: "Chen Patel", department: "Marketing", salary: 83000, startDate: "2016-11-18" },
  { id: 42, name: "Mateo Okafor", department: "Finance", salary: 207000, startDate: "2025-11-23" },
  { id: 43, name: "Liam Rossi", department: "Marketing", salary: 207500, startDate: "2018-10-15" },
  { id: 44, name: "Ethan Novak", department: "Engineering", salary: 147500, startDate: "2023-11-09" },
  { id: 45, name: "Aisha Kim", department: "Marketing", salary: 66500, startDate: "2026-12-14" },
  { id: 46, name: "Ava Kim", department: "Marketing", salary: 126000, startDate: "2026-02-10" },
  { id: 47, name: "Ethan Okafor", department: "Support", salary: 57000, startDate: "2023-06-07" },
  { id: 48, name: "Liam Brown", department: "Engineering", salary: 93500, startDate: "2024-02-04" },
  { id: 49, name: "Liam Smith", department: "Support", salary: 142500, startDate: "2024-11-21" },
  { id: 50, name: "Lucas Patel", department: "Finance", salary: 200000, startDate: "2017-06-14" },
];

/* ------------------------------------------------------------------ */
/* Presentation helpers                                                 */
/* ------------------------------------------------------------------ */

const PAGE_SIZE = 10;

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

/** parseISO keeps the date at local midnight, so no timezone drift. */
const formatDate = (iso: string): string => format(parseISO(iso), "MMM d, yyyy");

const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

const DEPARTMENT_STYLES: Record<string, string> = {
  Engineering:
    "bg-violet-50 text-violet-700 ring-violet-600/20 dark:bg-violet-500/10 dark:text-violet-300 dark:ring-violet-400/25",
  Finance:
    "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-400/25",
  Marketing:
    "bg-pink-50 text-pink-700 ring-pink-600/20 dark:bg-pink-500/10 dark:text-pink-300 dark:ring-pink-400/25",
  Sales:
    "bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-400/25",
  Support:
    "bg-sky-50 text-sky-700 ring-sky-600/20 dark:bg-sky-500/10 dark:text-sky-300 dark:ring-sky-400/25",
};

const FALLBACK_DEPARTMENT_STYLE =
  "bg-slate-100 text-slate-700 ring-slate-500/20 dark:bg-slate-500/10 dark:text-slate-300 dark:ring-slate-400/25";

const AVATAR_STYLES = [
  "bg-indigo-100 text-indigo-700 ring-indigo-400/40 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-400/30",
  "bg-rose-100 text-rose-700 ring-rose-400/40 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/30",
  "bg-teal-100 text-teal-700 ring-teal-400/40 dark:bg-teal-500/15 dark:text-teal-300 dark:ring-teal-400/30",
  "bg-amber-100 text-amber-700 ring-amber-400/40 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/30",
];

const avatarStyle = (id: number): string => AVATAR_STYLES[id % AVATAR_STYLES.length];

/* ------------------------------------------------------------------ */
/* Columns                                                              */
/* ------------------------------------------------------------------ */

const columnHelper = createColumnHelper<Employee>();

const columns = [
  columnHelper.accessor("name", {
    header: ({ column }) => <SortButton column={column} label="Name" testId="sort-name" />,
    cell: ({ row }) => {
      const { id, name } = row.original;
      return (
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className={clsx(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold ring-1 ring-inset",
              avatarStyle(id),
            )}
          >
            {initials(name)}
          </span>
          <span className="font-medium text-slate-900 dark:text-slate-100">{name}</span>
        </div>
      );
    },
  }),

  columnHelper.accessor("department", {
    header: ({ column }) => <SortButton column={column} label="Department" testId="sort-department" />,
    cell: ({ getValue }) => (
      <span
        className={clsx(
          "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset",
          DEPARTMENT_STYLES[getValue()] ?? FALLBACK_DEPARTMENT_STYLE,
        )}
      >
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
        {getValue()}
      </span>
    ),
    filterFn: (row, _columnId, filterValue) =>
      row.original.department === String(filterValue ?? ""),
  }),

  columnHelper.accessor("salary", {
    header: ({ column }) => <SortButton column={column} label="Salary" testId="sort-salary" />,
    cell: ({ getValue }) => (
      <span className="font-medium tabular-nums text-slate-900 dark:text-slate-100">
        {usd.format(getValue())}
      </span>
    ),
  }),

  columnHelper.accessor("startDate", {
    header: ({ column }) => <SortButton column={column} label="Start date" testId="sort-start-date" />,
    cell: ({ row }) => (
      <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
        <CalendarDays aria-hidden="true" className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
        <time dateTime={row.original.startDate}>{formatDate(row.original.startDate)}</time>
      </span>
    ),
  }),
];

/* ------------------------------------------------------------------ */
/* Sortable header button                                               */
/* ------------------------------------------------------------------ */

function SortButton<TData extends object, TValue>({
  column,
  label,
  testId,
}: {
  column: Column<TData, TValue>;
  label: string;
  testId?: string;
}) {
  const sorted = column.getIsSorted();
  const nextDirection: "asc" | "desc" = sorted === "asc" ? "desc" : "asc";

  return (
    <button
      type="button"
      data-testid={testId}
      onClick={() => column.setSorting([{ id: column.id, desc: nextDirection === "desc" }])}
      aria-label={`Sort by ${label}${
        sorted === "asc" ? " (ascending)" : sorted === "desc" ? " (descending)" : ""
      }`}
      className="group -mx-1.5 inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs font-semibold uppercase tracking-wider text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
    >
      <span>{label}</span>
      {sorted === "asc" ? (
        <ArrowUp
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0 text-indigo-500 dark:text-indigo-400"
        />
      ) : sorted === "desc" ? (
        <ArrowDown
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0 text-indigo-500 dark:text-indigo-400"
        />
      ) : (
        <ArrowUpDown
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0 text-slate-400 opacity-40 transition-opacity group-hover:opacity-90 dark:text-slate-500"
        />
      )}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* App                                                                  */
/* ------------------------------------------------------------------ */

export default function App() {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: PAGE_SIZE,
  });
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
  }, [isDark]);

  const departmentOptions = useMemo(
    () => Array.from(new Set(employees.map((e) => e.department))).sort((a, b) => a.localeCompare(b)),
    [],
  );

  const averageSalary = useMemo(
    () => Math.round(employees.reduce((sum, e) => sum + e.salary, 0) / employees.length),
    [],
  );

  const table = useReactTable({
    data: employees,
    columns,
    state: { sorting, globalFilter, columnFilters, pagination },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    onColumnFiltersChange: setColumnFilters,
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    filterFn: (row, _columnId, filterValue) => {
      const query = String(filterValue ?? "").trim().toLowerCase();
      if (!query) return true;
      const { name, department } = row.original;
      return name.toLowerCase().includes(query) || department.toLowerCase().includes(query);
    },
  });

  const { pageIndex, pageSize } = pagination;
  const filteredRows = table.getFilteredRowModel().rows;
  const visibleRows = table.getRowModel().rows;
  const resultCount = filteredRows.length;
  const pageCount = Math.max(1, table.getPageCount());
  const currentPage = Math.min(pageIndex + 1, pageCount);
  const rangeStart = resultCount === 0 ? 0 : pageIndex * pageSize + 1;
  const rangeEnd = Math.min((pageIndex + 1) * pageSize, resultCount);
  const departmentFilter = String(columnFilters[0]?.value ?? "all");

  const handleSearch = (value: string) => {
    setGlobalFilter(value);
    table.setPageIndex(0);
  };

  const handleDepartmentChange = (value: string) => {
    setColumnFilters(value === "all" ? [] : [{ id: "department", value }]);
    table.setPageIndex(0);
  };

  const resetFilters = () => {
    setGlobalFilter("");
    setColumnFilters([]);
    table.setPageIndex(0);
  };

  const ariaSortFor = (columnId: string): "ascending" | "descending" | undefined => {
    const state = sorting.find((s) => s.id === columnId);
    if (!state) return undefined;
    return state.desc ? "descending" : "ascending";
  };

  const stats = [
    {
      label: "Headcount",
      value: String(employees.length),
      hint: "Employees on payroll",
    },
    {
      label: "Departments",
      value: String(departmentOptions.length),
      hint: departmentOptions.join(" · "),
    },
    {
      label: "Average salary",
      value: usd.format(averageSalary),
      hint: "Annual base, rounded",
    },
  ];

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 antialiased dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        {/* Page header */}
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
                <Users aria-hidden="true" className="h-4 w-4" />
              </span>
              <span className="text-xs font-semibold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
                People Ops
              </span>
            </div>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
              Employee directory
            </h1>
            <p className="mt-1.5 max-w-xl text-sm text-slate-500 dark:text-slate-400">
              Search, sort and page through everyone in the company. Click a column header to sort.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsDark((value) => !value)}
            aria-pressed={isDark}
            aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 shadow-sm transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {isDark ? (
              <Sun aria-hidden="true" className="h-4 w-4" />
            ) : (
              <Moon aria-hidden="true" className="h-4 w-4" />
            )}
          </button>
        </header>

        {/* Summary stats */}
        <dl className="mt-8 grid gap-3 sm:grid-cols-3">
          {stats.map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {stat.label}
              </dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {stat.value}
              </dd>
              <p className="mt-0.5 truncate text-xs text-slate-400 dark:text-slate-500" title={stat.hint}>
                {stat.hint}
              </p>
            </div>
          ))}
        </dl>

        {/* Table card */}
        <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          {/* Toolbar */}
          <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5 dark:border-slate-800">
            <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative sm:w-72">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                />
                <input
                  data-testid="search"
                  type="text"
                  inputMode="search"
                  value={globalFilter}
                  onChange={(event) => handleSearch(event.target.value)}
                  placeholder="Search name or department"
                  aria-label="Search employees by name or department"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-9 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
                {globalFilter ? (
                  <button
                    type="button"
                    onClick={() => handleSearch("")}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  >
                    <X aria-hidden="true" className="h-4 w-4" />
                  </button>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="department-filter"
                  className="sr-only"
                >
                  Filter by department
                </label>
                <select
                  id="department-filter"
                  value={departmentFilter}
                  onChange={(event) => handleDepartmentChange(event.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-3 pr-8 text-sm text-slate-900 shadow-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:w-auto"
                >
                  <option value="all">All departments</option>
                  {departmentOptions.map((department) => (
                    <option key={department} value={department}>
                      {department}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <span
              data-testid="result-count"
              className="inline-flex w-fit items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold tabular-nums text-indigo-700 ring-1 ring-inset ring-indigo-600/20 dark:bg-indigo-500/10 dark:text-indigo-300 dark:ring-indigo-400/25"
            >
              {`${resultCount} ${resultCount === 1 ? "result" : "results"}`}
            </span>
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <caption className="sr-only">
                Employee directory with salary and start date, sortable and paginated
              </caption>
              <thead>
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr
                    key={headerGroup.id}
                    className="border-b border-slate-200 bg-slate-50/90 dark:border-slate-800 dark:bg-slate-950/40"
                  >
                    {headerGroup.headers.map((header) => (
                      <th
                        key={header.id}
                        scope="col"
                        aria-sort={ariaSortFor(header.column.id)}
                        className={clsx(
                          "px-4 py-3 font-semibold text-slate-500 sm:px-5 dark:text-slate-400",
                          header.column.id === "salary" && "text-right",
                        )}
                      >
                        {header.isPlaceholder
                          ? null
                          : flexRender(header.column.columnDef.header, header.getContext())}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>

              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {visibleRows.length === 0 ? (
                  <tr data-testid="empty-state">
                    <td colSpan={columns.length} className="px-4 py-16 text-center sm:px-5">
                      <div className="mx-auto flex max-w-sm flex-col items-center gap-3">
                        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
                          <SearchX aria-hidden="true" className="h-6 w-6" />
                        </span>
                        <div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            No employees match your filters
                          </p>
                          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                            Try a different name or department spelling.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={resetFilters}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          Clear filters
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((row) => (
                    <tr
                      key={row.id}
                      data-testid="row"
                      className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      {row.getVisibleCells().map((cell) => (
                        <td
                          key={cell.id}
                          className={clsx(
                            "px-4 py-3 align-middle sm:px-5",
                            cell.column.id === "salary" && "text-right",
                          )}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex flex-col gap-3 border-t border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {resultCount === 0 ? (
                "Nothing to show"
              ) : (
                <>
                  Showing{" "}
                  <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                    {rangeStart}–{rangeEnd}
                  </span>{" "}
                  of{" "}
                  <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                    {resultCount}
                  </span>{" "}
                  employees
                </>
              )}
            </p>

            <nav aria-label="Directory pagination" className="flex items-center gap-2">
              <button
                type="button"
                data-testid="prev-page"
                onClick={() => table.previousPage()}
                disabled={!table.getCanPreviousPage()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                Previous
              </button>

              <span
                data-testid="page-info"
                className="min-w-[6.5rem] text-center text-xs font-medium tabular-nums text-slate-600 dark:text-slate-300"
              >
                {`Page ${currentPage} of ${pageCount}`}
              </span>

              <button
                type="button"
                data-testid="next-page"
                onClick={() => table.nextPage()}
                disabled={!table.getCanNextPage()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Next
                <ChevronRight aria-hidden="true" className="h-4 w-4" />
              </button>
            </nav>
          </div>
        </section>

        <p className="mt-6 text-center text-xs text-slate-400 dark:text-slate-600">
          Salaries shown in USD, rounded to the nearest dollar.
        </p>
      </div>
    </div>
  );
}
