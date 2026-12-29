import { useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { clsx } from "clsx";
import {
  CalendarRange,
  DollarSign,
  ReceiptText,
  ShoppingCart,
  Trophy,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Data                                                                */
/* ------------------------------------------------------------------ */

type SalesRow = {
  month: string;
  revenue: number;
  orders: number;
  north: number;
  south: number;
  east: number;
  west: number;
};

const sales: SalesRow[] = [
  { "month": "2026-01", "revenue": 183854, "north": 210, "south": 313, "east": 407, "west": 412, "orders": 1342 },
  { "month": "2026-02", "revenue": 202742, "north": 590, "south": 202, "east": 264, "west": 457, "orders": 1513 },
  { "month": "2026-03", "revenue": 224125, "north": 434, "south": 365, "east": 551, "west": 443, "orders": 1793 },
  { "month": "2026-04", "revenue": 256815, "north": 581, "south": 524, "east": 547, "west": 543, "orders": 2195 },
  { "month": "2026-05", "revenue": 161840, "north": 534, "south": 545, "east": 450, "west": 375, "orders": 1904 },
  { "month": "2026-06", "revenue": 92092, "north": 151, "south": 464, "east": 191, "west": 206, "orders": 1012 },
  { "month": "2026-07", "revenue": 152451, "north": 568, "south": 200, "east": 380, "west": 155, "orders": 1303 },
  { "month": "2026-08", "revenue": 123279, "north": 497, "south": 310, "east": 257, "west": 353, "orders": 1417 },
  { "month": "2026-09", "revenue": 187680, "north": 328, "south": 332, "east": 562, "west": 342, "orders": 1564 },
  { "month": "2026-10", "revenue": 99594, "north": 476, "south": 189, "east": 520, "west": 324, "orders": 1509 },
  { "month": "2026-11", "revenue": 164528, "north": 435, "south": 425, "east": 299, "west": 297, "orders": 1456 },
  { "month": "2026-12", "revenue": 231680, "north": 222, "south": 598, "east": 480, "west": 510, "orders": 1810 },
];

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

type RangeKey = "all" | "last6" | "last3";

const RANGE_OPTIONS: ReadonlyArray<{ value: RangeKey; label: string }> = [
  { value: "all", label: "All 12 months" },
  { value: "last6", label: "Last 6 months" },
  { value: "last3", label: "Last 3 months" },
];

const REGIONS = ["north", "south", "east", "west"] as const;
type Region = (typeof REGIONS)[number];

const REGION_LABELS: Record<Region, string> = {
  north: "North",
  south: "South",
  east: "East",
  west: "West",
};

const REGION_COLORS: Record<Region, string> = {
  north: "#6366f1",
  south: "#0ea5e9",
  east: "#10b981",
  west: "#f59e0b",
};

const usd0 = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const usd2 = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const usdCompact = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 0,
});

const intFmt = new Intl.NumberFormat("en-US");

function monthLabel(month: string): string {
  return format(parseISO(`${month}-01`), "MMM yyyy");
}

function monthShort(month: string): string {
  return format(parseISO(`${month}-01`), "MMM");
}

const tooltipStyle = {
  borderRadius: 12,
  border: "1px solid rgb(226 232 240)",
  background: "rgb(255 255 255 / 0.98)",
  boxShadow: "0 12px 32px -12px rgb(15 23 42 / 0.25)",
  fontSize: 12,
  color: "rgb(15 23 42)",
  padding: "8px 10px",
} as const;

/* ------------------------------------------------------------------ */
/* Small presentational components                                     */
/* ------------------------------------------------------------------ */

function Card({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={clsx(
        "rounded-2xl border border-slate-200/80 bg-white shadow-sm",
        "shadow-slate-200/50 transition-shadow hover:shadow-md",
        "dark:border-slate-800 dark:bg-slate-900 dark:shadow-black/20",
        className,
      )}
    >
      {children}
    </div>
  );
}

type KpiTone = "indigo" | "sky" | "emerald" | "amber";

const TONE_ICON: Record<KpiTone, string> = {
  indigo: "bg-indigo-50 text-indigo-600 ring-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-300 dark:ring-indigo-500/20",
  sky: "bg-sky-50 text-sky-600 ring-sky-100 dark:bg-sky-500/10 dark:text-sky-300 dark:ring-sky-500/20",
  emerald:
    "bg-emerald-50 text-emerald-600 ring-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20",
  amber:
    "bg-amber-50 text-amber-600 ring-amber-100 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/20",
};

function KpiCard({
  label,
  value,
  hint,
  tone,
  icon,
  testId,
}: {
  label: string;
  value: string;
  hint: string;
  tone: KpiTone;
  icon: React.ReactNode;
  testId: string;
}) {
  return (
    <Card data-testid="kpi-card" className="p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {label}
          </p>
          <p
            data-testid={testId}
            className="mt-2 truncate text-2xl font-bold tracking-tight text-slate-900 tabular-nums sm:text-[28px] dark:text-white"
          >
            {value}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{hint}</p>
        </div>
        <span
          aria-hidden="true"
          className={clsx(
            "grid h-10 w-10 shrink-0 place-items-center rounded-xl ring-1",
            TONE_ICON[tone],
          )}
        >
          {icon}
        </span>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* App                                                                 */
/* ------------------------------------------------------------------ */

export default function App() {
  const [range, setRange] = useState<RangeKey>("all");

  const scoped = useMemo<SalesRow[]>(() => {
    if (range === "last6") return sales.slice(-6);
    if (range === "last3") return sales.slice(-3);
    return sales;
  }, [range]);

  const stats = useMemo(() => {
    const revenue = scoped.reduce((sum, r) => sum + r.revenue, 0);
    const orders = scoped.reduce((sum, r) => sum + r.orders, 0);
    const aov = orders === 0 ? 0 : revenue / orders;

    let best = scoped[0];
    for (const row of scoped) {
      if (!best || row.revenue > best.revenue) best = row;
    }

    const regionTotals = REGIONS.map((region) => ({
      region,
      label: REGION_LABELS[region],
      orders: scoped.reduce((sum, r) => sum + r[region], 0),
    }));

    return { revenue, orders, aov, best, regionTotals };
  }, [scoped]);

  const revenueSeries = useMemo(
    () =>
      scoped.map((r) => ({
        ...r,
        label: monthShort(r.month),
        labelLong: monthLabel(r.month),
      })),
    [scoped],
  );

  const rangeLabel =
    RANGE_OPTIONS.find((o) => o.value === range)?.label ?? "All 12 months";

  const peakRevenue = Math.max(...scoped.map((r) => r.revenue));

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        {/* Header ------------------------------------------------- */}
        <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-indigo-700 ring-1 ring-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-300 dark:ring-indigo-500/20">
              <CalendarRange className="h-3.5 w-3.5" aria-hidden="true" />
              Sales analytics
            </p>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
              Revenue &amp; orders overview
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
              Fiscal year 2026 performance across four sales regions.{" "}
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Currently viewing: {rangeLabel.toLowerCase()}
              </span>
              .
            </p>
          </div>

          <div className="shrink-0">
            <label
              htmlFor="range-select"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
            >
              Date range
            </label>
            <div className="relative">
              <select
                id="range-select"
                data-testid="range-select"
                value={range}
                onChange={(e) => setRange(e.target.value as RangeKey)}
                className={clsx(
                  "w-full appearance-none rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-10",
                  "text-sm font-medium text-slate-900 shadow-sm outline-none",
                  "focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/15",
                  "sm:w-56 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100",
                )}
              >
                {RANGE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <CalendarRange
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              />
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
              >
                <path d="M6 8l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
          </div>
        </header>

        {/* KPI cards ---------------------------------------------- */}
        <section aria-label="Key performance indicators" className="mt-8">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Total revenue"
              tone="indigo"
              testId="kpi-revenue"
              value={usd0.format(stats.revenue)}
              hint={`${intFmt.format(scoped.length)} month${scoped.length === 1 ? "" : "s"} in range`}
              icon={<DollarSign className="h-5 w-5" aria-hidden="true" />}
            />
            <KpiCard
              label="Total orders"
              tone="sky"
              testId="kpi-orders"
              value={intFmt.format(stats.orders)}
              hint="All regions combined"
              icon={<ShoppingCart className="h-5 w-5" aria-hidden="true" />}
            />
            <KpiCard
              label="Average order value"
              tone="emerald"
              testId="kpi-aov"
              value={usd2.format(stats.aov)}
              hint="Revenue ÷ orders"
              icon={<ReceiptText className="h-5 w-5" aria-hidden="true" />}
            />
            <KpiCard
              label="Best month by revenue"
              tone="amber"
              testId="kpi-best"
              value={stats.best ? monthLabel(stats.best.month) : "—"}
              hint={
                stats.best
                  ? `${usd0.format(stats.best.revenue)} · ${intFmt.format(stats.best.orders)} orders`
                  : "No data"
              }
              icon={<Trophy className="h-5 w-5" aria-hidden="true" />}
            />
          </div>
        </section>

        {/* Revenue chart ----------------------------------------- */}
        <section aria-label="Revenue by month" className="mt-6">
          <Card className="p-5 sm:p-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Revenue by month
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Monthly gross revenue in US dollars.
                </p>
              </div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Peak:{" "}
                <span className="font-semibold text-slate-700 tabular-nums dark:text-slate-200">
                  {usd0.format(peakRevenue)}
                </span>
              </p>
            </div>

            <div
              data-testid="revenue-chart"
              role="img"
              aria-label="Line chart of monthly revenue"
              className="mt-5 h-72 w-full sm:h-80"
            >
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={revenueSeries}
                  margin={{ top: 8, right: 12, bottom: 4, left: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="4 4"
                    stroke="currentColor"
                    className="text-slate-200 dark:text-slate-800"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 12, fill: "rgb(100 116 139)" }}
                    dy={6}
                  />
                  <YAxis
                    width={72}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 12, fill: "rgb(100 116 139)" }}
                    tickFormatter={(value: number) => usdCompact.format(value)}
                  />
                  <Tooltip
                    cursor={{ stroke: "rgb(99 102 241)", strokeWidth: 1, strokeDasharray: "4 4" }}
                    contentStyle={tooltipStyle}
                    labelStyle={{ fontWeight: 600, marginBottom: 4 }}
                    labelFormatter={(label) => {
                      const row = revenueSeries.find((r) => r.label === label);
                      return row ? row.labelLong : String(label);
                    }}
                    formatter={(value) => [usd0.format(Number(value)), "Revenue"]}
                  />
                  <Line
                    type="monotone"
                    dataKey="revenue"
                    name="Revenue"
                    stroke="#6366f1"
                    strokeWidth={2.5}
                    dot={{ r: 3, strokeWidth: 2, fill: "#fff" }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </section>

        {/* Region chart + table ---------------------------------- */}
        <section
          aria-label="Regional breakdown"
          className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-5"
        >
          <Card className="p-5 sm:p-6 lg:col-span-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Orders by region
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Total orders per region across the selected range.
            </p>

            <div
              data-testid="region-chart"
              role="img"
              aria-label="Bar chart of total orders per region"
              className="mt-5 h-72 w-full"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={stats.regionTotals}
                  margin={{ top: 8, right: 8, bottom: 4, left: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="4 4"
                    stroke="currentColor"
                    className="text-slate-200 dark:text-slate-800"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 12, fill: "rgb(100 116 139)" }}
                    dy={6}
                  />
                  <YAxis
                    width={56}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 12, fill: "rgb(100 116 139)" }}
                    tickFormatter={(value: number) => intFmt.format(value)}
                  />
                  <Tooltip
                    cursor={{ fill: "rgb(99 102 241 / 0.08)" }}
                    contentStyle={tooltipStyle}
                    labelStyle={{ fontWeight: 600, marginBottom: 4 }}
                    formatter={(value) => [intFmt.format(Number(value)), "Orders"]}
                  />
                  <Bar dataKey="orders" name="Orders" radius={[8, 8, 0, 0]} maxBarSize={64}>
                    {stats.regionTotals.map((entry) => (
                      <Cell key={entry.region} fill={REGION_COLORS[entry.region]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <ul className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              {stats.regionTotals.map((entry) => (
                <li key={entry.region} className="flex items-center gap-2 text-xs">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: REGION_COLORS[entry.region] }}
                  />
                  <span className="text-slate-600 dark:text-slate-400">{entry.label}</span>
                  <span className="ml-auto font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {intFmt.format(entry.orders)}
                  </span>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="overflow-hidden lg:col-span-3">
            <div className="flex flex-wrap items-end justify-between gap-2 p-5 pb-4 sm:p-6 sm:pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Monthly detail
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Revenue, orders and regional split for every month in range.
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {scoped.length} rows
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-sm">
                <caption className="sr-only">
                  Monthly revenue, orders and orders per region
                </caption>
                <thead>
                  <tr className="border-y border-slate-100 bg-slate-50/70 text-left text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                    <th scope="col" className="px-5 py-2.5 font-semibold sm:px-6">
                      Month
                    </th>
                    <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                      Revenue
                    </th>
                    <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                      Orders
                    </th>
                    {REGIONS.map((region) => (
                      <th
                        key={region}
                        scope="col"
                        className="px-3 py-2.5 text-right font-semibold last:px-5 sm:last:px-6"
                      >
                        {REGION_LABELS[region]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {scoped.map((row) => (
                    <tr
                      key={row.month}
                      className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70 dark:border-slate-800/70 dark:hover:bg-slate-800/30"
                    >
                      <th
                        scope="row"
                        className="px-5 py-3 text-left font-medium text-slate-900 sm:px-6 dark:text-slate-100"
                      >
                        {monthLabel(row.month)}
                      </th>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300">
                        {usd0.format(row.revenue)}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300">
                        {intFmt.format(row.orders)}
                      </td>
                      {REGIONS.map((region) => (
                        <td
                          key={region}
                          className="px-3 py-3 text-right tabular-nums text-slate-500 last:px-5 sm:last:px-6 dark:text-slate-400"
                        >
                          {intFmt.format(row[region])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200 bg-slate-50/70 dark:border-slate-700 dark:bg-slate-800/40">
                    <th
                      scope="row"
                      className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-600 sm:px-6 dark:text-slate-300"
                    >
                      Total
                    </th>
                    <td className="px-3 py-3 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                      {usd0.format(stats.revenue)}
                    </td>
                    <td className="px-3 py-3 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                      {intFmt.format(stats.orders)}
                    </td>
                    {stats.regionTotals.map((entry) => (
                      <td
                        key={entry.region}
                        className="px-3 py-3 text-right font-semibold tabular-nums text-slate-900 last:px-5 sm:last:px-6 dark:text-white"
                      >
                        {intFmt.format(entry.orders)}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>
        </section>

        <footer className="mt-8 border-t border-slate-200 pt-5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-500">
          Figures are illustrative sales data for FY2026 · {rangeLabel} selected ·
          Currency shown in USD.
        </footer>
      </div>
    </div>
  );
}
