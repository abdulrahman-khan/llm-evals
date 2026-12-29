import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  ChevronDown,
  DollarSign,
  LineChart as LineChartIcon,
  Moon,
  ReceiptText,
  ShoppingCart,
  Sun,
  Trophy,
} from "lucide-react";
import { format, parseISO } from "date-fns";
import clsx from "clsx";

/* ------------------------------------------------------------------ */
/* Data                                                                */
/* ------------------------------------------------------------------ */

type Region = "north" | "south" | "east" | "west";

interface SalesRow {
  month: string; // YYYY-MM
  revenue: number;
  orders: number;
  north: number;
  south: number;
  east: number;
  west: number;
}

const sales: SalesRow[] = [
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

const REGIONS: ReadonlyArray<{ key: Region; label: string; color: string }> = [
  { key: "north", label: "North", color: "#6366f1" },
  { key: "south", label: "South", color: "#10b981" },
  { key: "east", label: "East", color: "#f59e0b" },
  { key: "west", label: "West", color: "#ef4444" },
];

type RangeKey = "all" | "last6" | "last3";

const RANGES: ReadonlyArray<{ value: RangeKey; label: string }> = [
  { value: "all", label: "All 12 months" },
  { value: "last6", label: "Last 6 months" },
  { value: "last3", label: "Last 3 months" },
];

/* ------------------------------------------------------------------ */
/* Formatting helpers                                                  */
/* ------------------------------------------------------------------ */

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
const num = new Intl.NumberFormat("en-US");

const formatMonthShort = (month: string) => format(parseISO(month), "MMM");
const formatMonthLong = (month: string) => format(parseISO(month), "MMM yyyy");

const formatPeriod = (rows: SalesRow[]): string =>
  `${formatMonthLong(rows[0].month)} – ${formatMonthLong(rows[rows.length - 1].month)}`;

const axisUsd = (v: number): string =>
  Math.abs(v) >= 1000 ? `$${Math.round(v / 1000)}k` : `$${Math.round(v)}`;

type NumericKey = Region | "revenue" | "orders";

const sumNumeric = (rows: SalesRow[], key: NumericKey): number =>
  rows.reduce((acc, row) => acc + row[key], 0);

/* ------------------------------------------------------------------ */
/* Small presentational pieces                                         */
/* ------------------------------------------------------------------ */

function DeltaBadge({ delta }: { delta: number }) {
  const up = delta >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-semibold",
        up
          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400"
          : "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400",
      )}
      aria-label={`${Math.abs(delta).toFixed(1)} percent ${up ? "increase" : "decrease"}`}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {Math.abs(delta).toFixed(1)}%
    </span>
  );
}

function DeltaSub({
  delta,
  months,
  fallback,
}: {
  delta: number | null;
  months: number;
  fallback: ReactNode;
}) {
  if (delta === null) return <>{fallback}</>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <DeltaBadge delta={delta} />
      <span>vs prior {months} mo</span>
    </span>
  );
}

interface KpiCardProps {
  label: string;
  value: string;
  valueTestId: string;
  icon: ReactNode;
  iconClass: string;
  sub?: ReactNode;
}

function KpiCard({ label, value, valueTestId, icon, iconClass, sub }: KpiCardProps) {
  return (
    <article
      data-testid="kpi-card"
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {label}
          </p>
          <p
            data-testid={valueTestId}
            className="mt-2 truncate text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-white"
          >
            {value}
          </p>
        </div>
        <span
          className={clsx("grid h-10 w-10 shrink-0 place-items-center rounded-xl", iconClass)}
          aria-hidden="true"
        >
          {icon}
        </span>
      </div>
      {sub ? (
        <div className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          {sub}
        </div>
      ) : null}
    </article>
  );
}

function Pill({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
      {children}
    </span>
  );
}

interface ChartCardProps {
  testId: string;
  title: string;
  subtitle: string;
  icon: ReactNode;
  iconClass: string;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}

function ChartCard({
  testId,
  title,
  subtitle,
  icon,
  iconClass,
  aside,
  className,
  children,
}: ChartCardProps) {
  return (
    <section
      data-testid={testId}
      className={clsx(
        "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900",
        className,
      )}
    >
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            className={clsx("grid h-9 w-9 shrink-0 place-items-center rounded-xl", iconClass)}
            aria-hidden="true"
          >
            {icon}
          </span>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
          </div>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Custom tooltips                                                     */
/* ------------------------------------------------------------------ */

interface ChartTipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ value?: string | number }>;
  label?: string | number;
}

function RevenueTip({ active, payload, label }: ChartTipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const value = Number(payload[0]?.value ?? 0);
  return (
    <div className="rounded-xl border border-slate-200 bg-white/95 px-3.5 py-2.5 shadow-lg backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
        {typeof label === "string" ? formatMonthLong(label) : String(label)}
      </p>
      <p className="mt-1 flex items-baseline gap-1.5 text-sm">
        <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" aria-hidden="true" />
        <span className="font-bold tabular-nums text-slate-900 dark:text-white">
          {usd0.format(value)}
        </span>
        <span className="text-slate-400">revenue</span>
      </p>
    </div>
  );
}

function RegionTip({ active, payload, label }: ChartTipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const value = Number(payload[0]?.value ?? 0);
  return (
    <div className="rounded-xl border border-slate-200 bg-white/95 px-3.5 py-2.5 shadow-lg backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
        {String(label)} region
      </p>
      <p className="mt-1 flex items-baseline gap-1.5 text-sm">
        <span className="font-bold tabular-nums text-slate-900 dark:text-white">
          {num.format(value)}
        </span>
        <span className="text-slate-400">orders</span>
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* App                                                                 */
/* ------------------------------------------------------------------ */

export default function App() {
  const [range, setRange] = useState<RangeKey>("all");
  const [dark, setDark] = useState<boolean>(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches,
  );

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  /* Rows in the selected range, plus the immediately preceding period
     of equal length (used for delta badges, when one exists). */
  const current = useMemo(() => {
    if (range === "last6") return sales.slice(-6);
    if (range === "last3") return sales.slice(-3);
    return sales;
  }, [range]);

  const previous = useMemo(() => {
    if (current.length >= sales.length) return [];
    return sales.slice(sales.length - 2 * current.length, sales.length - current.length);
  }, [current]);

  const totals = useMemo(() => {
    const revenue = sumNumeric(current, "revenue");
    const orders = sumNumeric(current, "orders");
    const aov = orders === 0 ? 0 : revenue / orders;
    const best = current.reduce((a, b) => (b.revenue > a.revenue ? b : a), current[0]);
    return { revenue, orders, aov, best };
  }, [current]);

  const prevTotals = useMemo(() => {
    if (previous.length === 0) return null;
    const revenue = sumNumeric(previous, "revenue");
    const orders = sumNumeric(previous, "orders");
    return { revenue, orders, aov: orders === 0 ? 0 : revenue / orders };
  }, [previous]);

  const deltaOf = (cur: number, prev: number): number | null =>
    prev === 0 ? null : ((cur - prev) / prev) * 100;

  const deltaRevenue = prevTotals ? deltaOf(totals.revenue, prevTotals.revenue) : null;
  const deltaOrders = prevTotals ? deltaOf(totals.orders, prevTotals.orders) : null;
  const deltaAov = prevTotals ? deltaOf(totals.aov, prevTotals.aov) : null;

  const regionData = useMemo(
    () => REGIONS.map((region) => ({ ...region, total: sumNumeric(current, region.key) })),
    [current],
  );
  const topRegion = regionData.reduce((a, b) => (b.total > a.total ? b : a), regionData[0]);

  const avgRevenue = totals.revenue / current.length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 antialiased transition-colors dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Header */}
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-2xl bg-indigo-600 text-white shadow-lg shadow-indigo-600/25">
              <LineChartIcon className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                Sales Analytics
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                FY2026 performance overview
              </p>
            </div>
          </div>

          <div className="flex items-end gap-3">
            <div>
              <label
                htmlFor="range-select"
                className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-slate-400"
              >
                Date range
              </label>
              <div className="relative">
                <select
                  id="range-select"
                  data-testid="range-select"
                  value={range}
                  onChange={(e) => setRange(e.target.value as RangeKey)}
                  className="w-44 appearance-none rounded-xl border border-slate-200 bg-white py-2.5 pl-3.5 pr-9 text-sm font-medium text-slate-700 shadow-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                >
                  {RANGES.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              className="grid h-[42px] w-[42px] place-items-center rounded-xl border border-slate-200 bg-white text-slate-500 shadow-sm transition hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              {dark ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        <main className="mt-8 space-y-6">
          {/* KPI cards */}
          <section aria-label="Key performance indicators" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Total revenue"
              value={usd0.format(totals.revenue)}
              valueTestId="kpi-revenue"
              icon={<DollarSign className="h-4 w-4" aria-hidden="true" />}
              iconClass="bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400"
              sub={
                <DeltaSub
                  delta={deltaRevenue}
                  months={current.length}
                  fallback={<span>{formatPeriod(current)}</span>}
                />
              }
            />
            <KpiCard
              label="Total orders"
              value={num.format(totals.orders)}
              valueTestId="kpi-orders"
              icon={<ShoppingCart className="h-4 w-4" aria-hidden="true" />}
              iconClass="bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400"
              sub={
                <DeltaSub
                  delta={deltaOrders}
                  months={current.length}
                  fallback={<span>Across {current.length} months</span>}
                />
              }
            />
            <KpiCard
              label="Avg. order value"
              value={usd2.format(totals.aov)}
              valueTestId="kpi-aov"
              icon={<ReceiptText className="h-4 w-4" aria-hidden="true" />}
              iconClass="bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400"
              sub={
                <DeltaSub
                  delta={deltaAov}
                  months={current.length}
                  fallback={<span>Revenue ÷ orders</span>}
                />
              }
            />
            <KpiCard
              label="Best month"
              value={formatMonthLong(totals.best.month)}
              valueTestId="kpi-best"
              icon={<Trophy className="h-4 w-4" aria-hidden="true" />}
              iconClass="bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400"
              sub={<span>{usd0.format(totals.best.revenue)} in revenue</span>}
            />
          </section>

          {/* Charts */}
          <section aria-label="Charts" className="grid grid-cols-1 gap-6 xl:grid-cols-5">
            <ChartCard
              testId="revenue-chart"
              title="Revenue by month"
              subtitle={`Monthly revenue · ${formatPeriod(current)}`}
              icon={<LineChartIcon className="h-4 w-4" aria-hidden="true" />}
              iconClass="bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400"
              aside={<Pill>Avg {usd0.format(avgRevenue)} / mo</Pill>}
              className="xl:col-span-3"
            >
              <ResponsiveContainer width="100%" height={280}>
                <LineChart data={current} margin={{ top: 12, right: 16, bottom: 4, left: 4 }}>
                  <CartesianGrid vertical={false} stroke="rgba(148, 163, 184, 0.25)" strokeDasharray="4 4" />
                  <XAxis
                    dataKey="month"
                    tickFormatter={(tick) => formatMonthShort(String(tick))}
                    tick={{ fontSize: 12, fill: "#94a3b8" }}
                    tickLine={false}
                    axisLine={{ stroke: "rgba(148, 163, 184, 0.4)" }}
                    tickMargin={8}
                  />
                  <YAxis
                    tickFormatter={(tick) => axisUsd(Number(tick))}
                    tick={{ fontSize: 12, fill: "#94a3b8" }}
                    tickLine={false}
                    axisLine={false}
                    width={52}
                    tickMargin={4}
                  />
                  <Tooltip
                    content={<RevenueTip />}
                    cursor={{ stroke: "#94a3b8", strokeDasharray: "4 4" }}
                  />
                  <ReferenceLine
                    y={Math.round(avgRevenue)}
                    stroke="#94a3b8"
                    strokeDasharray="5 5"
                    label={{
                      value: `avg ${axisUsd(avgRevenue)}`,
                      position: "insideTopRight",
                      fill: "#94a3b8",
                      fontSize: 11,
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="revenue"
                    name="Revenue"
                    stroke="#6366f1"
                    strokeWidth={2.5}
                    dot={{ r: 2.5, fill: "#6366f1", strokeWidth: 0 }}
                    activeDot={{ r: 5, fill: "#6366f1", stroke: "#ffffff", strokeWidth: 2 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard
              testId="region-chart"
              title="Orders by region"
              subtitle={`Total orders · ${RANGES.find((r) => r.value === range)?.label ?? ""}`}
              icon={<BarChart3 className="h-4 w-4" aria-hidden="true" />}
              iconClass="bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400"
              aside={
                <Pill>
                  Top: {topRegion.label} · {num.format(topRegion.total)}
                </Pill>
              }
              className="xl:col-span-2"
            >
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={regionData} margin={{ top: 12, right: 16, bottom: 4, left: 4 }}>
                  <CartesianGrid vertical={false} stroke="rgba(148, 163, 184, 0.25)" strokeDasharray="4 4" />
                  <XAxis
                    dataKey="label"
                    interval={0}
                    tick={{ fontSize: 12, fill: "#94a3b8" }}
                    tickLine={false}
                    axisLine={{ stroke: "rgba(148, 163, 184, 0.4)" }}
                    tickMargin={8}
                  />
                  <YAxis
                    tickFormatter={(tick) => num.format(Number(tick))}
                    tick={{ fontSize: 12, fill: "#94a3b8" }}
                    tickLine={false}
                    axisLine={false}
                    width={48}
                    tickMargin={4}
                  />
                  <Tooltip
                    content={<RegionTip />}
                    cursor={{ fill: "rgba(148, 163, 184, 0.12)" }}
                  />
                  <Bar dataKey="total" name="Orders" radius={[8, 8, 0, 0]} maxBarSize={72}>
                    {regionData.map((region) => (
                      <Cell key={region.key} fill={region.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
          </section>
        </main>

        <footer className="mt-10 border-t border-slate-200 pt-5 text-center text-xs text-slate-400 dark:border-slate-800 dark:text-slate-500">
          Sales Analytics Dashboard · FY2026 · All figures reflect the selected date range
        </footer>
      </div>
    </div>
  );
}
