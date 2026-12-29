import { useMemo, useState } from "react";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { format, parseISO } from "date-fns";
import { clsx } from "clsx";
import {
  ArrowDown,
  ArrowUp,
  ChevronsUpDown,
  ChevronLeft,
  ChevronRight,
  Users,
  Search,
} from "lucide-react";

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

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const formatDate = (iso: string): string => format(parseISO(iso), "MMM d, yyyy");

const initials = (name: string): string =>
  name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

const departmentStyles: Record<string, string> = {
  Marketing:
    "bg-pink-50 text-pink-700 ring-pink-200 dark:bg-pink-500/10 dark:text-pink-300 dark:ring-pink-500/25",
  Support:
    "bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:ring-sky-500/25",
  Sales:
    "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/25",
  Finance:
    "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/25",
  Engineering:
    "bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-500/10 dark:text-violet-300 dark:ring-violet-500/25",
};

const columnHelper = createColumnHelper<Employee>();

export default function App() {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");

  const columns = useMemo<ColumnDef<Employee, any>[]>(
    () => [
      columnHelper.accessor("name", {
        header: "Name",
        cell: (info) => {
          const employee = info.row.original;
          return (
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-500 text-xs font-semibold text-white shadow-sm"
              >
                {initials(employee.name)}
              </span>
              <span className="flex flex-col">
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {employee.name}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Employee #{employee.id}
                </span>
              </span>
            </div>
          );
        },
      }),
      columnHelper.accessor("department", {
        header: "Department",
        cell: (info) => {
          const value = info.getValue();
          return (
            <span
              className={clsx(
                "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset",
                departmentStyles[value] ??
                  "bg-slate-50 text-slate-700 ring-slate-200 dark:bg-slate-500/10 dark:text-slate-300 dark:ring-slate-500/25"
              )}
            >
              {value}
            </span>
          );
        },
      }),
      columnHelper.accessor("salary", {
        header: "Salary",
        cell: (info) => (
          <span className="tabular-nums font-medium text-slate-900 dark:text-slate-100">
            {currency.format(info.getValue())}
          </span>
        ),
      }),
      columnHelper.accessor("startDate", {
        header: "Start date",
        cell: (info) => (
          <span className="tabular-nums text-slate-600 dark:text-slate-300">
            {formatDate(info.getValue())}
          </span>
        ),
      }),
    ],
    []
  );

  const table = useReactTable({
    data: employees,
    columns,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    globalFilterFn: (row, _columnId, filterValue: string) => {
      const query = String(filterValue).trim().toLowerCase();
      if (!query) return true;
      const { name, department } = row.original;
      return (
        name.toLowerCase().includes(query) ||
        department.toLowerCase().includes(query)
      );
    },
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 10 } },
  });

  const resultCount = table.getFilteredRowModel().rows.length;
  const { pageIndex } = table.getState().pagination;
  const totalRows = table.getPrePaginationRowModel().rows.length;
  const pageCount = table.getPageCount();

  const handleSearch = (value: string) => {
    setGlobalFilter(value);
    table.setPageIndex(0);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <header className="mb-8">
          <p className="text-xs font-semibold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
            People
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
            Employee directory
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            Browse everyone in the company. Search by name or department, sort any
            column, and paginate through the full roster.
          </p>
        </header>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col gap-4 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400">
                <Users aria-hidden="true" className="size-5" />
              </span>
              <div>
                <h2 className="text-sm font-semibold">Directory</h2>
                <span
                  data-testid="result-count"
                  className="text-xs text-slate-500 dark:text-slate-400"
                >
                  {resultCount} {resultCount === 1 ? "result" : "results"}
                </span>
              </div>
            </div>

            <div className="relative w-full sm:max-w-xs">
              <label htmlFor="employee-search" className="sr-only">
                Search employees by name or department
              </label>
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
              />
              <input
                id="employee-search"
                data-testid="search"
                type="search"
                value={globalFilter}
                onChange={(event) => handleSearch(event.target.value)}
                placeholder="Search name or department…"
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-900/60">
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id}>
                    {headerGroup.headers.map((header) => {
                      const sorted = header.column.getIsSorted();
                      const align = header.column.id === "salary" ? "right" : "left";
                      return (
                        <th
                          key={header.id}
                          scope="col"
                          aria-sort={
                            sorted === "asc"
                              ? "ascending"
                              : sorted === "desc"
                                ? "descending"
                                : "none"
                          }
                          className={clsx(
                            "px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 sm:px-6",
                            align === "right" && "text-right"
                          )}
                        >
                          {header.isPlaceholder ? null : (
                            <button
                              type="button"
                              data-testid={
                                header.column.id === "salary"
                                  ? "sort-salary"
                                  : undefined
                              }
                              onClick={header.column.getToggleSortingHandler()}
                              className={clsx(
                                "inline-flex items-center gap-1.5 rounded-md px-1 py-0.5 -mx-1 transition hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 dark:hover:text-slate-100",
                                align === "right" && "flex-row-reverse"
                              )}
                            >
                              {flexRender(
                                header.column.columnDef.header,
                                header.getContext()
                              )}
                              {sorted === "asc" ? (
                                <ArrowUp aria-hidden="true" className="size-3.5" />
                              ) : sorted === "desc" ? (
                                <ArrowDown aria-hidden="true" className="size-3.5" />
                              ) : (
                                <ChevronsUpDown
                                  aria-hidden="true"
                                  className="size-3.5 opacity-40"
                                />
                              )}
                            </button>
                          )}
                        </th>
                      );
                    })}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {table.getRowModel().rows.length === 0 ? (
                  <tr data-testid="empty-row">
                    <td
                      colSpan={columns.length}
                      className="px-6 py-16 text-center text-sm text-slate-500 dark:text-slate-400"
                    >
                      <p className="font-medium text-slate-700 dark:text-slate-200">
                        No employees found
                      </p>
                      <p className="mt-1">
                        Try a different name or department.
                      </p>
                    </td>
                  </tr>
                ) : (
                  table.getRowModel().rows.map((row) => (
                    <tr
                      key={row.id}
                      data-testid="row"
                      className="transition hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      {row.getVisibleCells().map((cell) => {
                        const align =
                          cell.column.id === "salary" ? "text-right" : "text-left";
                        return (
                          <td
                            key={cell.id}
                            className={clsx(
                              "whitespace-nowrap px-4 py-3.5 sm:px-6",
                              align
                            )}
                          >
                            {flexRender(
                              cell.column.columnDef.cell,
                              cell.getContext()
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <nav
            aria-label="Directory pagination"
            className="flex flex-col gap-3 border-t border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6 dark:border-slate-800"
          >
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Showing{" "}
              <span className="font-medium text-slate-700 dark:text-slate-200">
                {resultCount === 0
                  ? 0
                  : pageIndex * table.getState().pagination.pageSize + 1}
                –
                {Math.min(
                  (pageIndex + 1) * table.getState().pagination.pageSize,
                  totalRows
                )}
              </span>{" "}
              of {totalRows} employees
            </p>

            <div className="flex items-center gap-3">
              <span
                data-testid="page-info"
                className="text-xs font-medium tabular-nums text-slate-600 dark:text-slate-300"
              >
                Page {pageCount === 0 ? 0 : pageIndex + 1} of {pageCount}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="prev-page"
                  onClick={() => table.previousPage()}
                  disabled={!table.getCanPreviousPage()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ChevronLeft aria-hidden="true" className="size-4" />
                  Prev
                </button>
                <button
                  type="button"
                  data-testid="next-page"
                  onClick={() => table.nextPage()}
                  disabled={!table.getCanNextPage()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Next
                  <ChevronRight aria-hidden="true" className="size-4" />
                </button>
              </div>
            </div>
          </nav>
        </section>
      </div>
    </div>
  );
}
