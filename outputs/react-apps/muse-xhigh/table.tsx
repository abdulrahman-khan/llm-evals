import { useState } from 'react';
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type FilterFn,
  type PaginationState,
  type SortingState,
} from '@tanstack/react-table';
import { format, parse } from 'date-fns';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Building2,
  ChevronLeft,
  ChevronRight,
  Moon,
  Search,
  SearchX,
  Sun,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import { clsx } from 'clsx';

type Employee = {
  id: number;
  name: string;
  department: string;
  salary: number;
  startDate: string;
};

const employees: Employee[] = [
  { id: 1, name: 'Lucas Patel', department: 'Marketing', salary: 145000, startDate: '2022-07-03' },
  { id: 2, name: 'Aisha Haddad', department: 'Support', salary: 179500, startDate: '2016-07-17' },
  { id: 3, name: 'Ivan Rossi', department: 'Support', salary: 118000, startDate: '2021-10-16' },
  { id: 4, name: 'Ava Haddad', department: 'Sales', salary: 85000, startDate: '2015-12-17' },
  { id: 5, name: 'Emma Brown', department: 'Support', salary: 161500, startDate: '2022-03-16' },
  { id: 6, name: 'Chen Nguyen', department: 'Finance', salary: 172000, startDate: '2026-09-09' },
  { id: 7, name: 'Aisha Novak', department: 'Marketing', salary: 192000, startDate: '2025-09-23' },
  { id: 8, name: 'Ivan Rossi', department: 'Finance', salary: 103500, startDate: '2019-05-01' },
  { id: 9, name: 'Liam Smith', department: 'Support', salary: 169000, startDate: '2023-08-12' },
  { id: 10, name: 'Priya Kim', department: 'Finance', salary: 171000, startDate: '2023-08-26' },
  { id: 11, name: 'Ethan Cohen', department: 'Engineering', salary: 126000, startDate: '2020-08-26' },
  { id: 12, name: 'Emma Silva', department: 'Support', salary: 118000, startDate: '2022-03-14' },
  { id: 13, name: 'Ivan Nguyen', department: 'Marketing', salary: 179500, startDate: '2020-02-07' },
  { id: 14, name: 'Ethan Smith', department: 'Finance', salary: 55500, startDate: '2016-01-15' },
  { id: 15, name: 'Noah Haddad', department: 'Sales', salary: 115000, startDate: '2016-10-02' },
  { id: 16, name: 'Sofia Novak', department: 'Marketing', salary: 91500, startDate: '2015-06-22' },
  { id: 17, name: 'Ivan Brown', department: 'Sales', salary: 191500, startDate: '2018-08-19' },
  { id: 18, name: 'Mia Haddad', department: 'Support', salary: 126000, startDate: '2016-07-22' },
  { id: 19, name: 'Omar Smith', department: 'Support', salary: 130000, startDate: '2023-07-13' },
  { id: 20, name: 'Mia Cohen', department: 'Sales', salary: 148000, startDate: '2015-02-13' },
  { id: 21, name: 'Noah Patel', department: 'Marketing', salary: 142000, startDate: '2015-01-17' },
  { id: 22, name: 'Ivan Okafor', department: 'Marketing', salary: 167000, startDate: '2020-02-16' },
  { id: 23, name: 'Yuki Haddad', department: 'Support', salary: 95500, startDate: '2017-10-17' },
  { id: 24, name: 'Priya Rossi', department: 'Support', salary: 138000, startDate: '2022-10-08' },
  { id: 25, name: 'Noah Cohen', department: 'Finance', salary: 60500, startDate: '2018-11-06' },
  { id: 26, name: 'Liam Novak', department: 'Support', salary: 64000, startDate: '2022-11-07' },
  { id: 27, name: 'Ivan Brown', department: 'Engineering', salary: 85000, startDate: '2025-09-07' },
  { id: 28, name: 'Mia Smith', department: 'Sales', salary: 151500, startDate: '2019-07-18' },
  { id: 29, name: 'Ethan Nguyen', department: 'Finance', salary: 130000, startDate: '2017-06-06' },
  { id: 30, name: 'Sofia Silva', department: 'Finance', salary: 158000, startDate: '2019-08-06' },
  { id: 31, name: 'Zara Cohen', department: 'Finance', salary: 165500, startDate: '2016-09-26' },
  { id: 32, name: 'Sofia Nguyen', department: 'Sales', salary: 111000, startDate: '2015-02-15' },
  { id: 33, name: 'Zara Rossi', department: 'Support', salary: 98500, startDate: '2015-06-28' },
  { id: 34, name: 'Omar Okafor', department: 'Support', salary: 198500, startDate: '2023-04-04' },
  { id: 35, name: 'Sofia Cohen', department: 'Support', salary: 106500, startDate: '2024-05-19' },
  { id: 36, name: 'Sofia Novak', department: 'Support', salary: 85500, startDate: '2016-05-04' },
  { id: 37, name: 'Ethan Smith', department: 'Engineering', salary: 67000, startDate: '2020-12-26' },
  { id: 38, name: 'Omar Novak', department: 'Engineering', salary: 181500, startDate: '2020-05-19' },
  { id: 39, name: 'Noah Kim', department: 'Marketing', salary: 93000, startDate: '2019-05-03' },
  { id: 40, name: 'Ava Rossi', department: 'Marketing', salary: 158000, startDate: '2015-01-04' },
  { id: 41, name: 'Chen Patel', department: 'Marketing', salary: 83000, startDate: '2016-11-18' },
  { id: 42, name: 'Mateo Okafor', department: 'Finance', salary: 207000, startDate: '2025-11-23' },
  { id: 43, name: 'Liam Rossi', department: 'Marketing', salary: 207500, startDate: '2018-10-15' },
  { id: 44, name: 'Ethan Novak', department: 'Engineering', salary: 147500, startDate: '2023-11-09' },
  { id: 45, name: 'Aisha Kim', department: 'Marketing', salary: 66500, startDate: '2026-12-14' },
  { id: 46, name: 'Ava Kim', department: 'Marketing', salary: 126000, startDate: '2026-02-10' },
  { id: 47, name: 'Ethan Okafor', department: 'Support', salary: 57000, startDate: '2023-06-07' },
  { id: 48, name: 'Liam Brown', department: 'Engineering', salary: 93500, startDate: '2024-02-04' },
  { id: 49, name: 'Liam Smith', department: 'Support', salary: 142500, startDate: '2024-11-21' },
  { id: 50, name: 'Lucas Patel', department: 'Finance', salary: 200000, startDate: '2017-06-14' },
];

const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

function formatCurrency(value: number): string {
  return currencyFormatter.format(value);
}

function formatStartDate(value: string): string {
  const parsed = parse(value, 'yyyy-MM-dd', new Date());
  return format(parsed, 'MMM d, yyyy');
}

function getInitials(name: string): string {
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
  return initials || '?';
}

const avatarPalette = [
  'bg-blue-100 text-blue-700 ring-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:ring-blue-500/25',
  'bg-violet-100 text-violet-700 ring-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-500/25',
  'bg-emerald-100 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/25',
  'bg-amber-100 text-amber-700 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/25',
  'bg-rose-100 text-rose-700 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/25',
  'bg-cyan-100 text-cyan-700 ring-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:ring-cyan-500/25',
];

function getAvatarClasses(id: number): string {
  return avatarPalette[id % avatarPalette.length];
}

const departmentStyles: Record<string, string> = {
  Marketing:
    'bg-violet-100 text-violet-700 ring-violet-200 dark:bg-violet-500/10 dark:text-violet-300 dark:ring-violet-500/25',
  Support:
    'bg-emerald-100 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/25',
  Sales:
    'bg-amber-100 text-amber-700 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/25',
  Finance:
    'bg-sky-100 text-sky-700 ring-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:ring-sky-500/25',
  Engineering:
    'bg-rose-100 text-rose-700 ring-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/25',
};

function getDepartmentClasses(department: string): string {
  return (
    departmentStyles[department] ??
    'bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-500/10 dark:text-slate-300 dark:ring-slate-500/25'
  );
}

const employeeGlobalFilter: FilterFn<Employee> = (row, _columnId, filterValue) => {
  const query = String(filterValue ?? '').trim().toLowerCase();
  if (!query) return true;
  const { name, department } = row.original;
  return name.toLowerCase().includes(query) || department.toLowerCase().includes(query);
};

const columns: ColumnDef<Employee>[] = [
  {
    id: 'name',
    accessorKey: 'name',
    header: 'Name',
    enableSorting: true,
    cell: ({ row }) => {
      const employee = row.original;
      return (
        <div className="flex items-center gap-3">
          <div
            aria-hidden="true"
            className={clsx(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ring-1 ring-inset',
              getAvatarClasses(employee.id),
            )}
          >
            {getInitials(employee.name)}
          </div>
          <div className="min-w-0">
            <p className="truncate font-medium text-slate-900 dark:text-slate-50">{employee.name}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Employee ID {String(employee.id).padStart(3, '0')}
            </p>
          </div>
        </div>
      );
    },
  },
  {
    id: 'department',
    accessorKey: 'department',
    header: 'Department',
    enableSorting: true,
    cell: ({ getValue }) => {
      const department = String(getValue());
      return (
        <span
          className={clsx(
            'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset',
            getDepartmentClasses(department),
          )}
        >
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
          {department}
        </span>
      );
    },
  },
  {
    id: 'salary',
    accessorKey: 'salary',
    header: 'Salary',
    enableSorting: true,
    cell: ({ getValue }) => (
      <span className="font-medium tabular-nums text-slate-900 dark:text-slate-50">
        {formatCurrency(Number(getValue()))}
      </span>
    ),
  },
  {
    id: 'startDate',
    accessorKey: 'startDate',
    header: 'Start date',
    enableSorting: true,
    cell: ({ getValue }) => (
      <span className="whitespace-nowrap tabular-nums text-slate-600 dark:text-slate-400">
        {formatStartDate(String(getValue()))}
      </span>
    ),
  },
];

const departmentCount = new Set(employees.map((employee) => employee.department)).size;
const averageSalary = Math.round(
  employees.reduce((sum, employee) => sum + employee.salary, 0) / employees.length,
);

const summaryCards: Array<{
  label: string;
  value: string;
  description: string;
  icon: LucideIcon;
}> = [
  {
    label: 'Total employees',
    value: String(employees.length),
    description: 'People in the directory',
    icon: Users,
  },
  {
    label: 'Departments',
    value: String(departmentCount),
    description: 'Teams represented',
    icon: Building2,
  },
  {
    label: 'Average salary',
    value: formatCurrency(averageSalary),
    description: 'Across all employees',
    icon: Wallet,
  },
];

function SortIndicator({ sorted }: { sorted: false | 'asc' | 'desc' }) {
  if (sorted === 'asc') {
    return <ArrowUp aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />;
  }
  if (sorted === 'desc') {
    return <ArrowDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />;
  }
  return <ArrowUpDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0 opacity-40" />;
}

export default function App() {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState('');
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 10,
  });
  const [isDark, setIsDark] = useState(false);

  const table = useReactTable({
    data: employees,
    columns,
    state: {
      sorting,
      globalFilter,
      pagination,
    },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    onPaginationChange: setPagination,
    globalFilterFn: employeeGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: {
      pagination: {
        pageIndex: 0,
        pageSize: 10,
      },
    },
  });

  const pageRows = table.getRowModel().rows;
  const filteredCount = table.getFilteredRowModel().rows.length;
  const pageCount = Math.max(1, table.getPageCount());
  const currentPage = table.getState().pagination.pageIndex + 1;
  const showingStart = filteredCount === 0 ? 0 : pagination.pageIndex * pagination.pageSize + 1;
  const showingEnd = filteredCount === 0 ? 0 : showingStart + pageRows.length - 1;

  const handleSearchChange = (value: string) => {
    setGlobalFilter(value);
    setPagination((previous) => ({ ...previous, pageIndex: 0 }));
  };

  const clearSearch = () => {
    setGlobalFilter('');
    setPagination((previous) => ({ ...previous, pageIndex: 0 }));
  };

  const toggleDarkMode = () => {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle('dark', next);
  };

  const getSortTestId = (columnId: string): string | undefined => {
    if (columnId === 'name') return 'sort-name';
    if (columnId === 'department') return 'sort-department';
    if (columnId === 'salary') return 'sort-salary';
    if (columnId === 'startDate') return 'sort-start-date';
    return undefined;
  };

  return (
    <div className="min-h-screen bg-slate-100/70 font-sans text-slate-900 antialiased dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900">
              <Users aria-hidden="true" className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold leading-tight tracking-tight">PeopleHub</p>
              <p className="text-xs leading-tight text-slate-500 dark:text-slate-400">Human resources</p>
            </div>
          </div>
          <button
            type="button"
            onClick={toggleDarkMode}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {isDark ? (
              <Sun aria-hidden="true" className="h-4 w-4" />
            ) : (
              <Moon aria-hidden="true" className="h-4 w-4" />
            )}
            <span className="hidden sm:inline">{isDark ? 'Light' : 'Dark'}</span>
          </button>
        </header>

        <div className="mt-10 sm:mt-12">
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Home / Employees</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
            Employee directory
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-slate-600 dark:text-slate-400">
            Search, sort, and browse the team. Click any column header to sort by that field — click
            again to reverse the direction.
          </p>
        </div>

        <section aria-label="Directory summary" className="mt-8 grid gap-4 sm:grid-cols-3">
          {summaryCards.map((card) => (
            <article
              key={card.label}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-slate-500 dark:text-slate-400">{card.label}</p>
                  <p className="mt-2 text-2xl font-bold tabular-nums tracking-tight">{card.value}</p>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{card.description}</p>
                </div>
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <card.icon aria-hidden="true" className="h-5 w-5" />
                </div>
              </div>
            </article>
          ))}
        </section>

        <main className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col gap-4 border-b border-slate-200 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800">
            <div className="relative w-full lg:max-w-md">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              />
              <input
                data-testid="search"
                type="search"
                value={globalFilter}
                onChange={(event) => handleSearchChange(event.target.value)}
                placeholder="Search by name or department..."
                aria-label="Search employees by name or department"
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-50 dark:placeholder:text-slate-500 dark:focus:border-slate-200 dark:focus:ring-slate-200/10"
              />
              {globalFilter && (
                <button
                  type="button"
                  onClick={clearSearch}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-slate-900 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span
                data-testid="result-count"
                className="inline-flex items-center rounded-full bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-white dark:text-slate-900"
              >
                {filteredCount} results
              </span>
              <span className="hidden text-sm text-slate-500 sm:inline dark:text-slate-400">
                10 rows per page
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-sm">
              <caption className="sr-only">Employee directory</caption>
              <thead className="bg-slate-50 dark:bg-slate-800/60">
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id}>
                    {headerGroup.headers.map((header) => {
                      if (header.isPlaceholder) {
                        return <th key={header.id} />;
                      }
                      const sorted = header.column.getIsSorted();
                      const isSalary = header.column.id === 'salary';
                      const label = String(
                        header.column.columnDef.header ?? header.column.id,
                      );
                      return (
                        <th
                          key={header.id}
                          scope="col"
                          aria-sort={
                            sorted === 'asc'
                              ? 'ascending'
                              : sorted === 'desc'
                                ? 'descending'
                                : undefined
                          }
                          className={clsx(
                            'px-4 py-3 text-slate-600 dark:text-slate-300',
                            isSalary ? 'text-right' : 'text-left',
                          )}
                        >
                          <button
                            type="button"
                            data-testid={getSortTestId(header.column.id)}
                            onClick={() => header.column.toggleSorting()}
                            aria-label={`Sort by ${label}`}
                            className={clsx(
                              'inline-flex w-full items-center gap-1.5 rounded-md text-xs font-semibold uppercase tracking-wider transition hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 dark:hover:text-white',
                              isSalary ? 'justify-end' : 'justify-start',
                            )}
                          >
                            {label}
                            <SortIndicator sorted={sorted} />
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {pageRows.map((row) => (
                  <tr
                    key={row.id}
                    data-testid="row"
                    className="transition hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td
                        key={cell.id}
                        className={clsx(
                          'px-4 py-3.5 align-middle',
                          cell.column.id === 'salary' && 'text-right',
                        )}
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))}

                {pageRows.length === 0 && (
                  <tr>
                    <td colSpan={columns.length} className="px-6 py-16 text-center">
                      <div className="mx-auto flex max-w-sm flex-col items-center">
                        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                          <SearchX aria-hidden="true" className="h-6 w-6" />
                        </div>
                        <h2 className="mt-4 text-base font-semibold">No employees found</h2>
                        <p className="mt-1 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                          {globalFilter
                            ? `No results match "${globalFilter}". Try a different name or department.`
                            : 'There are no employees to display right now.'}
                        </p>
                        {globalFilter && (
                          <button
                            type="button"
                            onClick={clearSearch}
                            className="mt-5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
                          >
                            Clear search
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-4 border-t border-slate-200 bg-slate-50/70 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5 dark:border-slate-800 dark:bg-slate-800/30">
            <p className="text-sm text-slate-600 dark:text-slate-400" aria-live="polite">
              Showing{' '}
              <span className="font-medium tabular-nums text-slate-900 dark:text-slate-50">
                {showingStart}
              </span>{' '}
              to{' '}
              <span className="font-medium tabular-nums text-slate-900 dark:text-slate-50">
                {showingEnd}
              </span>{' '}
              of{' '}
              <span className="font-medium tabular-nums text-slate-900 dark:text-slate-50">
                {filteredCount}
              </span>{' '}
              results
            </p>

            <div className="flex items-center justify-center gap-3 sm:justify-end">
              <button
                type="button"
                data-testid="prev-page"
                onClick={() => table.previousPage()}
                disabled={!table.getCanPreviousPage()}
                aria-label="Previous page"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                <span className="hidden sm:inline">Previous</span>
              </button>

              <span
                data-testid="page-info"
                className="min-w-24 text-center text-sm font-medium tabular-nums text-slate-700 dark:text-slate-200"
              >
                Page {currentPage} of {pageCount}
              </span>

              <button
                type="button"
                data-testid="next-page"
                onClick={() => table.nextPage()}
                disabled={!table.getCanNextPage()}
                aria-label="Next page"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <span className="hidden sm:inline">Next</span>
                <ChevronRight aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
          </div>
        </main>

        <p className="mt-4 text-center text-xs text-slate-400 dark:text-slate-500">
          Tip: searching resets pagination to the first page.
        </p>
      </div>
    </div>
  );
}
