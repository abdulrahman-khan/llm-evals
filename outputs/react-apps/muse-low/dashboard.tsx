import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Bar,
  BarChart,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { format, parse } from "date-fns";
import {
  CalendarDays,
  DollarSign,
  MapPin,
  ShoppingCart,
  TrendingUp,
} from "lucide-react";
import { clsx } from "clsx";

type SaleRow = {
  month: string;
  revenue: number;
  north: number;
  south: number;
  east: number;
  west: number;
  orders: number;
};

const sales: SaleRow[] = [
  { month: "2026-01", revenue: 183854, north: 210, south: 313, east: 407, west: 412, orders: 1342 },
  { month: "2026-02", revenue: 202742, north: 590, south: 202, east: 264, west: 457, orders: 1513 },
  { month: "2026-03", revenue: 224125, north: 434, south: 365, east: 551, west: 443, orders: 1793 },
  { month: "2026-04", revenue: 256815, north: 581, south: 524, east: 547, west: 543, orders: 2195 },
  { month: "2026-05", revenue: 161840, north: 534, south: 545, east: 450, west: 375, orders: 1904 },
  { month: "2026-06", revenue: 92092, north: 151, south: 464, east: 191, west: 206, orders: 1012 },
  { month: "2026-07", revenue: 152451, north: 568, south: 200, east: 380, west: 155, orders: 1303 },
  { month: "2026-08", revenue: 123279, north: 497, south: 310, east: 257, west: 353, orders: 1417 },
  { month: "2026-09", revenue: 187680, north: 328, south: 332, east: 562, west: 342, orders: 1564 },
  { month: "2026-10", revenue: 99594, north: 476, south: 189, east: 520, west: 324, orders: 1509 },
  { month: "2026-11", revenue: 164528, north: 435, south: 425, east: 299, west: 297, orders: 1456 },
  { month: "2026-12", revenue: 231680, north: 222, south: 598, east: 480, west: 510, orders: 1810 },
];

type RangeKey = "all" | "last6" | "last3";

const currency0 = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});
const currency2 = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
});
const numberFmt = new Intl.NumberFormat("en-US");

function parseMonth(value: string): Date {
  return parse(value, "yyyy-MM", new Date());
}
function formatMonth(value: string): string {
  return format(parseMonth(value), "MMM yyyy");
}
function formatMonthShort(value: string): string {
  return format(parseMonth(value), "MMM");
}
function formatAxisCurrency(value: number): string {
  if (value >= 1000) return `$${Math.round(value / 1000)}k`;
  return `$${value}`;
}

export default function App() {
  const [range, setRange] = useState<RangeKey>("all");

  const filtered = useMemo(() => {
    if (range === "last6") return sales.slice(-6);
    if (range === "last3") return sales.slice(-3);
    return sales;
  }, [range]);

  const stats = useMemo(() => {
    const revenue = filtered.reduce((s, r) => s + r.revenue, 0);
    const orders = filtered.reduce((s, r) => s + r.orders, 0);
    const aov = orders ? revenue / orders : 0;
    const best = filtered.reduce<SaleRow | null>(
      (acc, r) => (acc === null || r.revenue > acc.revenue ? r : acc),
      null
    );
    const regions = [
      { region: "North", key: "north", orders: filtered.reduce((s, r) => s + r.north, 0) },
      { region: "South", key: "south", orders: filtered.reduce((s, r) => s + r.south, 0) },
      { region: "East", key: "east", orders: filtered.reduce((s, r) => s + r.east, 0) },
      { region: "West", key: "west", orders: filtered.reduce((s, r) => s + r.west, 0) },
    ];
    const totalRegional = regions.reduce((s, r) => s + r.orders, 0);
    return { revenue, orders, aov, best, regions, totalRegional };
  }, [filtered]);

  const lineData = useMemo(
    () =>
      filtered.map((r) => ({
        month: r.month,
        label: formatMonthShort(r.month),
        fullLabel: formatMonth(r.month),
        revenue: r.revenue,
        orders: r.orders,
      })),
    [filtered]
  );

  const rangeLabel =
    range === "all"
      ? "All 12 months · Jan – Dec 2026"
      : range === "last6"
        ? "Last 6 months · Jul – Dec 2026"
        : "Last 3 months · Oct – Dec 2026";

  const prevBestRevenue = stats.best?.revenue ?? 0;
  const avgMonthlyRevenue = filtered.length ? stats.revenue / filtered.length : 0;

  const regionColors: Record<string, string> = {
    north: "#2563eb",
    south: "#f59e0b",
    east: "#10b981",
    west: "#8b5cf6",
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-50">
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {/* Header */}
        <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-blue-600 dark:text-blue-400">
              <TrendingUp className="h-4 w-4" aria-hidden="true" />
              Sales Analytics
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
              Sales Performance
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Revenue, orders, and regional breakdown for 2026.
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              {rangeLabel}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <label
              htmlFor="range-select"
              className="text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Range
            </label>
            <select
              id="range-select"
              data-testid="range-select"
              value={range}
              onChange={(e) => setRange(e.target.value as RangeKey)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium shadow-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30 dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="all">All 12 months</option>
              <option value="last6">Last 6 months</option>
              <option value="last3">Last 3 months</option>
            </select>
          </div>
        </header>

        {/* KPI cards */}
        <section
          aria-label="Key performance indicators"
          className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <article
            data-testid="kpi-card"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between">
              <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                Total Revenue
              </p>
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400">
                <DollarSign className="h-5 w-5" aria-hidden="true" />
              </span>
            </div>
            <p
              data-testid="kpi-revenue"
              className="mt-3 text-2xl font-bold tracking-tight sm:text-[28px]"
            >
              {currency0.format(stats.revenue)}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {numberFmt.format(filtered.length)} month{filtered.length === 1 ? "" : "s"} · avg{" "}
              {currency0.format(avgMonthlyRevenue)}/mo
            </p>
          </article>

          <article
            data-testid="kpi-card"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between">
              <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                Total Orders
              </p>
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400">
                <ShoppingCart className="h-5 w-5" aria-hidden="true" />
              </span>
            </div>
            <p
              data-testid="kpi-orders"
              className="mt-3 text-2xl font-bold tracking-tight sm:text-[28px]"
            >
              {numberFmt.format(stats.orders)}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {filtered.length
                ? `${numberFmt.format(Math.round(stats.orders / filtered.length))} orders per month on average`
                : "No data in range"}
            </p>
          </article>

          <article
            data-testid="kpi-card"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between">
              <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                Average Order Value
              </p>
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-50 text-violet-600 dark:bg-violet-500/10 dark:text-violet-400">
                <TrendingUp className="h-5 w-5" aria-hidden="true" />
              </span>
            </div>
            <p
              data-testid="kpi-aov"
              className="mt-3 text-2xl font-bold tracking-tight sm:text-[28px]"
            >
              {currency2.format(stats.aov)}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Revenue divided by total orders
            </p>
          </article>

          <article
            data-testid="kpi-card"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between">
              <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                Best Month by Revenue
              </p>
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400">
                <CalendarDays className="h-5 w-5" aria-hidden="true" />
              </span>
            </div>
            <p
              data-testid="kpi-best"
              className="mt-3 text-2xl font-bold tracking-tight sm:text-[28px]"
            >
              {stats.best ? formatMonth(stats.best.month) : "—"}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {stats.best
                ? `${currency0.format(prevBestRevenue)} · ${numberFmt.format(stats.best.orders)} orders`
                : "No data in range"}
            </p>
          </article>
        </section>

        {/* Charts */}
        <section className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 xl:col-span-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold">Revenue by Month</h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Monthly revenue for the selected range.
                </p>
              </div>
              <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 dark:bg-blue-500/10 dark:text-blue-300">
                {numberFmt.format(filtered.length)} months
              </span>
            </div>
            <div data-testid="revenue-chart" className="mt-4 h-[320px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={lineData} margin={{ top: 8, right: 12, bottom: 0, left: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 12 }}
                    tickLine={false}
                    axisLine={{ stroke: "#cbd5e1" }}
                    dy={8}
                  />
                  <YAxis
                    tickFormatter={formatAxisCurrency}
                    tick={{ fontSize: 12 }}
                    tickLine={false}
                    axisLine={false}
                    width={56}
                  />
                  <Tooltip
                    formatter={(value: unknown, name?: string) => [
                      currency0.format(Number(value)),
                      name === "revenue" ? "Revenue" : name,
                    ]}
                    labelFormatter={(_, payload) => {
                      const p = payload?.[0]?.payload as
                        | { fullLabel?: string }
                        | undefined;
                      return p?.fullLabel ?? "";
                    }}
                    contentStyle={{
                      borderRadius: 12,
                      border: "1px solid #e2e8f0",
                      fontSize: 13,
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="revenue"
                    name="Revenue"
                    stroke="#2563eb"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: "#2563eb", strokeWidth: 2, stroke: "#fff" }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 xl:col-span-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold">Orders by Region</h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Total orders summed over the selected range.
                </p>
              </div>
              <MapPin className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
            </div>

            <div data-testid="region-chart" className="mt-4 h-[320px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.regions} margin={{ top: 8, right: 12, bottom: 0, left: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="region"
                    tick={{ fontSize: 12 }}
                    tickLine={false}
                    axisLine={{ stroke: "#cbd5e1" }}
                    dy={8}
                  />
                  <YAxis
                    tickFormatter={(v: number) => numberFmt.format(v)}
                    tick={{ fontSize: 12 }}
                    tickLine={false}
                    axisLine={false}
                    width={52}
                  />
                  <Tooltip
                    formatter={(value: unknown) => [numberFmt.format(Number(value)), "Orders"]}
                    contentStyle={{
                      borderRadius: 12,
                      border: "1px solid #e2e8f0",
                      fontSize: 13,
                    }}
                    cursor={{ fill: "rgba(37,99,235,0.06)" }}
                  />
                  <Bar dataKey="orders" name="Orders" radius={[8, 8, 0, 0]} maxBarSize={56}>
                    {stats.regions.map((entry) => (
                      <Cell
                        key={entry.key}
                        fill={regionColors[entry.key] ?? "#2563eb"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <ul className="mt-4 space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              {stats.regions.map((r) => (
                <li key={r.key} className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2 font-medium">
                    <span
                      aria-hidden="true"
                      className={clsx("h-2.5 w-2.5 rounded-full")}
                      style={{ backgroundColor: regionColors[r.key] }}
                    />
                    {r.region}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {numberFmt.format(r.orders)}
                    {stats.totalRegional > 0 && (
                      <span className="ml-1.5 text-xs">
                        ({((r.orders / stats.totalRegional) * 100).toFixed(1)}%)
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <p className="mt-5 text-center text-xs text-slate-400 dark:text-slate-500">
          Source: embedded 2026 monthly sales data · Regional orders are shown as recorded
          per region.
        </p>
      </div>
    </div>
  );
}
