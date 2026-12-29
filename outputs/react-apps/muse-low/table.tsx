import { useMemo, useState } from "react";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  type ColumnDef,
  type SortingState,
  type PaginationState,
} from "@tanstack/react-table";
import { format, parse } from "date-fns";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Search, Users, Building2 } from "lucide-react";
import { clsx } from "clsx";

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

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

function formatStartDate(iso: string): string {
  const parsed = parse(iso, "yyyy-MM-dd", new Date());
  return format(parsed, "MMM d, yyyy");
}

function getInitials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

const deptStyles: Record<string, string> = {
  Engineering: "bg-violet-100 text-violet-800 dark:bg-violet-500/15 dark:text-violet-300 ring-violet-600/20",
  Finance: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300 ring-emerald-600/20",
  Marketing: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 ring-amber-600/20",
  Sales: "bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300 ring-sky-600/20",
  Support: "bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300 ring-rose-600/20",
};

export default function App() {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 });

  const columns = useMemo<ColumnDef<Employee>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Name",
        enableSorting: true,
        cell: ({ row }) => (
          <div className="flex items-center gap-3">
            <span
              aria-hidden
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
            >
              {getInitials(row.original.name)}
            </span>
            <div className="min-w-0">
              <p className="truncate font-medium text-slate-900 dark:text-slate-50">{row.original.name}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">ID #{row.original.id}</p>
            </div>
          </div>
        ),
      },
      {
        accessorKey: "department",
        header: "Department",
        enableSorting: true,
        cell: ({ row }) => (
          <span
            className={clsx(
              "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset",
              deptStyles[row.original.department] ?? "bg-slate-100 text-slate-700 ring-slate-500/20"
            )}
          >
            {row.original.department}
          </span>
        ),
      },
      {
        accessorKey: "salary",
        header: "Salary",
        enableSorting: true,
        cell: ({ row }) => (
          <span className="font-medium tabular-nums text-slate-900 dark:text-slate-50">
            {currencyFormatter.format(row.original.salary)}
          </span>
        ),
      },
      {
        accessorKey: "startDate",
        header: "Start date",
        enableSorting: true,
        sortingFn: (a, b) => a.original.startDate.localeCompare(b.original.startDate),
        cell: ({ row }) => (
          <span className="text-slate-600 tabular-nums dark:text-slate-300">{formatStartDate(row.original.startDate)}</span>
        ),
      },
    ],
    []
  );

  const table = useReactTable({
    data: employees,
    columns,
    state: { sorting, globalFilter, pagination },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    globalFilterFn: (row, _columnId, filterValue) => {
      const q = String(filterValue ?? "").trim().toLowerCase();
      if (!q) return true;
      return (
        row.original.name.toLowerCase().includes(q) || row.original.department.toLowerCase().includes(q)
      );
    },
    initialState: { pagination: { pageIndex: 0, pageSize: 10 } },
  });

  const filteredCount = table.getFilteredRowModel().rows.length;
  const pageCount = table.getPageCount();
  const currentPage = table.getState().pagination.pageIndex + 1;
  const displayPageCount = Math.max(pageCount, 1);
  const departments = useMemo(() => Array.from(new Set(employees.map((e) => e.department))).sort(), []);

  function handleSearch(value: string) {
    setGlobalFilter(value);
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
  }

  function renderSortIcon(columnId: string) {
    const sorted = table.getColumn(columnId)?.getIsSorted();
    if (sorted === "asc") return <ArrowUp className="h-4 w-4 shrink-0" aria-hidden />;
    if (sorted === "desc") return <ArrowDown className="h-4 w-4 shrink-0" aria-hidden />;
    return <ArrowUpDown className="h-4 w-4 shrink-0 opacity-40" aria-hidden />;
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 antialiased dark:bg-slate-950 dark:text-slate-50">
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
                <Users className="h-5 w-5" aria-hidden />
              </span>
              <p className="text-xs font-semibold tracking-widest text-slate-500 uppercase dark:text-slate-400">People &amp; Operations</p>
            </div>
            <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Employee Directory</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-slate-600 dark:text-slate-400">
              Browse, search, and sort all employees by name, department, salary, or start date.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-medium ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
            <Building2 className="h-4 w-4 text-slate-500" aria-hidden />
            {departments.length} departments
          </div>
        </header>

        <section className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
          <div className="flex flex-col gap-4 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5 dark:border-slate-800">
            <div className="relative w-full max-w-md">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
              <label htmlFor="employee-search" className="sr-only">
                Search employees
              </label>
              <input
                id="employee-search"
                data-testid="search"
                type="search"
                value={globalFilter}
                onChange={(e) => handleSearch(e.target.value)}
                placeholder="Search by name or department…"
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-50 dark:placeholder:text-slate-500 dark:focus:border-slate-100"
              />
            </div>
            <span data-testid="result-count" className="text-sm font-medium whitespace-nowrap text-slate-600 dark:text-slate-300" aria-live="polite">
              {filteredCount} {filteredCount === 1 ? "result" : "results"}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead>
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id} className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60">
                    {headerGroup.headers.map((header) => {
                      const isSalary = header.column.id === "salary";
                      const alignRight = isSalary;
                      return (
                        <th key={header.id} scope="col" className={clsx("px-5 py-3.5", alignRight && "text-right")}>
                          {header.isPlaceholder ? null : header.column.getCanSort() ? (
                            <button
                              type="button"
                              data-testid={isSalary ? "sort-salary" : undefined}
                              aria-label={`Sort by ${String(header.column.columnDef.header)}`}
                              onClick={() => header.column.toggleSorting()}
                              className={clsx(
                                "inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase transition-colors hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-slate-900/30 focus-visible:outline-none dark:hover:text-white",
                                alignRight && "flex-row-reverse",
                                header.column.getIsSorted() ? "text-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400"
                              )}
                            >
                              {header.column.columnDef.header as string}
                              {renderSortIcon(header.column.id)}
                            </button>
                          ) : (
                            <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">{header.column.columnDef.header as string}</span>
                          )}
                        </th>
                      );
                    })}
                  </tr>
                ))}
              </thead>
              <tbody>
                {table.getRowModel().rows.length === 0 ? (
                  <tr>
                    <td colSpan={table.getAllColumns().length} className="px-5 py-16 text-center">
                      <div className="mx-auto max-w-sm">
                        <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400 dark:bg-slate-800">
                          <Search className="h-5 w-5" aria-hidden />
                        </span>
                        <p className="font-semibold text-slate-900 dark:text-slate-50">No employees found</p>
                        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                          No results match your search. Try a different name or department.
                        </p>
                        <button
                          type="button"
                          onClick={() => handleSearch("")}
                          className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
                        >
                          Clear search
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  table.getRowModel().rows.map((row) => (
                    <tr
                      key={row.id}
                      data-testid="row"
                      className="border-b border-slate-100 transition-colors last:border-0 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
                    >
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className={clsx("px-5 py-4 align-middle", cell.column.id === "salary" && "text-right")}>
                          {cell.column.id === "department" || cell.column.id === "salary" || cell.column.id === "name" ? (
                            <div className={cell.column.id === "salary" ? "text-right" : undefined}>{cell.renderValue() as React.ReactNode}</div>
                          ) : (
                            cell.renderValue() as React.ReactNode
                          )}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-3 border-t border-slate-200 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5 dark:border-slate-800">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Showing{" "}
              <span className="font-medium text-slate-900 dark:text-slate-50">
                {table.getRowModel().rows.length === 0 ? 0 : table.getState().pagination.pageIndex * table.getState().pagination.pageSize + 1}
                –{table.getState().pagination.pageIndex * table.getState().pagination.pageSize + table.getRowModel().rows.length}
              </span>{" "}
              of <span className="font-medium text-slate-900 dark:text-slate-50">{filteredCount}</span> employees
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                data-testid="prev-page"
                disabled={!table.getCanPreviousPage()}
                onClick={() => table.previousPage()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-medium transition enabled:hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-slate-900/30 focus-visible:outline-none dark:border-slate-700 dark:enabled:hover:bg-slate-800"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden /> Previous
              </button>
              <span data-testid="page-info" className="text-sm font-medium whitespace-nowrap tabular-nums" aria-live="polite">
                Page {currentPage} of {displayPageCount}
              </span>
              <button
                type="button"
                data-testid="next-page"
                disabled={!table.getCanNextPage()}
                onClick={() => table.nextPage()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-medium transition enabled:hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-slate-900/30 focus-visible:outline-none dark:border-slate-700 dark:enabled:hover:bg-slate-800"
              >
                Next <ChevronRight className="h-4 w-4" aria-hidden />
              </button>
            </div>
          </div>
        </section>

        <p className="mt-4 text-center text-xs text-slate-500 dark:text-slate-500">
          Click any column header to sort ascending, then descending. Search filters by name or department.
        </p>
      </div>
    </div>
  );
}
