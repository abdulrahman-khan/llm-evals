import { useState } from 'react';
import { format, parseISO } from 'date-fns';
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
} from 'recharts';
import {
  CalendarDays,
  ChevronDown,
  DollarSign,
  Moon,
  Receipt,
  ShoppingBag,
  Sun,
  TrendingDown,
  TrendingUp,
  Trophy,
  type LucideIcon,
} from 'lucide-react';
import { clsx } from 'clsx';

const currency0 = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

const currency2 = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const numberFormatter = new Intl.NumberFormat('en-US');

const compactCurrency = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
});

type Sale = {
  month: string;
  revenue: number;
  north: number;
  south: number;
  east: number;
  west: number;
  orders: number;
};

type RangeKey = 'all' | 'last6' | 'last3';
type RegionKey = 'north' | 'south' | 'east' | 'west';

const sales: Sale[] = [
  { month: '2026-01', revenue: 183854, north: 210, south: 313, east: 407, west: 412, orders: 1342 },
  { month: '2026-02', revenue: 202742, north: 590, south: 202, east: 264, west: 457, orders: 1513 },
  { month: '2026-03', revenue: 224125, north: 434, south: 365, east: 551, west: 443, orders: 1793 },
  { month: '2026-04', revenue: 256815, north: 581, south: 524, east: 547, west: 543, orders: 2195 },
  { month: '2026-05', revenue: 161840, north: 534, south: 545, east: 450, west: 375, orders: 1904 },
  { month: '2026-06', revenue: 92092, north: 151, south: 464, east: 191, west: 206, orders: 1012 },
  { month: '2026-07', revenue: 152451, north: 568, south: 200, east: 380, west: 155, orders: 1303 },
  { month: '2026-08', revenue: 123279, north: 497, south: 310, east: 257, west: 353, orders: 1417 },
  { month: '2026-09', revenue: 187680, north: 328, south: 332, east: 562, west: 342, orders: 1564 },
  { month: '2026-10', revenue: 99594, north: 476, south: 189, east: 520, west: 324, orders: 1509 },
  { month: '2026-11', revenue: 164528, north: 435, south: 425, east: 299, west: 297, orders: 1456 },
  { month: '2026-12', revenue: 231680, north: 222, south: 598, east: 480, west: 510, orders: 1810 },
];

const REGION_META: Array<{ key: RegionKey; label: string; color: string }> = [
  { key: 'north', label: 'North', color: '#6366f1' },
  { key: 'south', label: 'South', color: '#10b981' },
  { key: 'east', label: 'East', color: '#f59e0b' },
  { key: 'west', label: 'West', color: '#f43f5e' },
];

function formatMonth(month: string) {
  return format(parseISO(`${month}-01`), 'MMM yyyy');
}

function formatMonthShort(month: string) {
  return format(parseISO(`${month}-01`), 'MMM');
}

function RevenueTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const data = payload[0]?.payload;
  if (!data) return null;

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-lg dark:border-slate-700 dark:bg-slate-900">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {data.fullLabel}
      </p>
      <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
        Revenue: {currency0.format(data.revenue)}
      </p>
      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
        {numberFormatter.format(data.orders)} orders · AOV{' '}
        {currency2.format(data.orders ? data.revenue / data.orders : 0)}
      </p>
    </div>
  );
}

function RegionTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const data = payload[0]?.payload;
  if (!data) return null;

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-lg dark:border-slate-700 dark:bg-slate-900">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {data.region}
      </p>
      <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
        {numberFormatter.format(data.orders)} orders
      </p>
      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
        {data.share.toFixed(1)}% of orders in range
      </p>
    </div>
  );
}

type KpiDefinition = {
  testId: 'kpi-revenue' | 'kpi-orders' | 'kpi-aov' | 'kpi-best';
  label: string;
  value: string;
  icon: LucideIcon;
  iconClass: string;
  hint: string;
  change?: number | null;
};

export default function App() {
  const [range, setRange] = useState<RangeKey>('all');
  const [isDark, setIsDark] = useState(false);

  const filtered =
    range === 'all' ? sales : range === 'last6' ? sales.slice(-6) : sales.slice(-3);

  const priorData: Sale[] =
    range === 'all' ? [] : range === 'last6' ? sales.slice(0, 6) : sales.slice(6, 9);

  const totalRevenue = filtered.reduce((sum, row) => sum + row.revenue, 0);
  const totalOrders = filtered.reduce((sum, row) => sum + row.orders, 0);
  const aov = totalOrders ? totalRevenue / totalOrders : 0;

  const priorRevenue = priorData.reduce((sum, row) => sum + row.revenue, 0);
  const priorOrders = priorData.reduce((sum, row) => sum + row.orders, 0);
  const priorAov = priorOrders ? priorRevenue / priorOrders : 0;

  const best: Sale = filtered[0]
    ? filtered.reduce((currentBest, row) => (row.revenue > currentBest.revenue ? row : currentBest), filtered[0])
    : sales[0];

  const firstLabel = filtered.length ? formatMonth(filtered[0].month) : '—';
  const lastLabel = filtered.length
    ? formatMonth(filtered[filtered.length - 1].month)
    : '—';
  const priorFirstLabel = priorData.length ? formatMonth(priorData[0].month) : '—';
  const priorLastLabel = priorData.length
    ? formatMonth(priorData[priorData.length - 1].month)
    : '—';

  const pctChange = (current: number, prior: number) =>
    prior ? ((current - prior) / prior) * 100 : null;

  const regionTotals = REGION_META.map((meta) => ({
    ...meta,
    orders: filtered.reduce((sum, row) => sum + row[meta.key], 0),
  }));

  const regionTotalByKey = Object.fromEntries(
    regionTotals.map((region) => [region.key, region.orders]),
  ) as Record<RegionKey, number>;

  const maxRegionOrders = Math.max(...regionTotals.map((region) => region.orders), 0);
  const topRegion = regionTotals.length
    ? [...regionTotals].sort((a, b) => b.orders - a.orders)[0]
    : null;

  const revenueChartData = filtered.map((row) => ({
    month: row.month,
    label: formatMonthShort(row.month),
    fullLabel: formatMonth(row.month),
    revenue: row.revenue,
    orders: row.orders,
  }));

  const regionChartData = regionTotals.map((region) => ({
    region: region.label,
    key: region.key,
    orders: region.orders,
    share: totalOrders ? (region.orders / totalOrders) * 100 : 0,
    color: region.color,
  }));

  const kpis: KpiDefinition[] = [
    {
      testId: 'kpi-revenue',
      label: 'Total revenue',
      value: currency0.format(totalRevenue),
      icon: DollarSign,
      iconClass:
        'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300',
      hint: priorData.length
        ? `Compared with ${priorFirstLabel} – ${priorLastLabel}`
        : `${firstLabel} – ${lastLabel} · 12 months`,
      change: pctChange(totalRevenue, priorRevenue),
    },
    {
      testId: 'kpi-orders',
      label: 'Total orders',
      value: numberFormatter.format(totalOrders),
      icon: ShoppingBag,
      iconClass:
        'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
      hint: priorData.length
        ? `Compared with ${priorFirstLabel} – ${priorLastLabel}`
        : `${firstLabel} – ${lastLabel} · 12 months`,
      change: pctChange(totalOrders, priorOrders),
    },
    {
      testId: 'kpi-aov',
      label: 'Average order value',
      value: currency2.format(aov),
      icon: Receipt,
      iconClass:
        'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
      hint: priorData.length ? 'Revenue ÷ orders, vs prior period' : 'Revenue ÷ total orders',
      change: pctChange(aov, priorAov),
    },
    {
      testId: 'kpi-best',
      label: 'Best month by revenue',
      value: formatMonth(best.month),
      icon: Trophy,
      iconClass: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
      hint: `${currency0.format(best.revenue)} revenue · ${numberFormatter.format(
        best.orders,
      )} orders`,
    },
  ];

  function toggleTheme() {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle('dark', next);
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-50">
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <header className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-600/20">
              <TrendingUp className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                  Sales Analytics
                </h1>
                <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300">
                  2026
                </span>
              </div>
              <p className="mt-1 max-w-xl text-sm leading-6 text-slate-500 dark:text-slate-400">
                Track revenue, order volume, average order value and regional
                performance across the year.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-600 shadow-sm transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {isDark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>

            <div>
              <label
                htmlFor="range-select"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
              >
                Date range
              </label>
              <div className="relative">
                <select
                  id="range-select"
                  data-testid="range-select"
                  value={range}
                  onChange={(event) => setRange(event.target.value as RangeKey)}
                  className="h-11 w-full min-w-[190px] appearance-none rounded-xl border border-slate-300 bg-white pl-3.5 pr-10 text-sm font-medium shadow-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="all">All 12 months</option>
                  <option value="last6">Last 6 months</option>
                  <option value="last3">Last 3 months</option>
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
              </div>
            </div>
          </div>
        </header>

        <div className="mt-6 flex flex-wrap items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          <CalendarDays className="h-4 w-4" aria-hidden="true" />
          <span>
            Showing{' '}
            <strong className="font-semibold text-slate-800 dark:text-slate-100">
              {firstLabel} – {lastLabel}
            </strong>{' '}
            · {filtered.length} {filtered.length === 1 ? 'month' : 'months'}
            {topRegion ? (
              <>
                {' '}
                · Leading region:{' '}
                <strong className="font-semibold text-slate-800 dark:text-slate-100">
                  {topRegion.label}
                </strong>
              </>
            ) : null}
          </span>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-live="polite">
          {kpis.map((kpi) => {
            const Icon = kpi.icon;
            const isPositive = (kpi.change ?? 0) >= 0;
            const BadgeIcon = isPositive ? TrendingUp : TrendingDown;

            return (
              <article
                key={kpi.testId}
                data-testid="kpi-card"
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                    {kpi.label}
                  </p>
                  <span
                    className={clsx(
                      'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                      kpi.iconClass,
                    )}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                </div>

                <p
                  data-testid={kpi.testId}
                  className="mt-3 break-words text-[28px] font-bold leading-tight tracking-tight text-slate-900 dark:text-white"
                >
                  {kpi.value}
                </p>

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  {typeof kpi.change === 'number' && (
                    <span
                      className={clsx(
                        'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold',
                        isPositive
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                          : 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
                      )}
                    >
                      <BadgeIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      {isPositive ? '+' : ''}
                      {kpi.change.toFixed(1)}% vs prior
                    </span>
                  )}
                  <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">
                    {kpi.hint}
                  </p>
                </div>
              </article>
            );
          })}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-3 xl:items-start">
          <section
            aria-labelledby="revenue-chart-heading"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900 xl:col-span-2"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2
                  id="revenue-chart-heading"
                  className="text-base font-semibold tracking-tight"
                >
                  Revenue by month
                </h2>
                <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                  Monthly revenue in US dollars for the selected range.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <Trophy className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                Peak: {formatMonth(best.month)}
              </span>
            </div>

            <div
              data-testid="revenue-chart"
              className="mt-4 w-full"
              role="img"
              aria-label="Line chart of monthly revenue"
            >
              <ResponsiveContainer width="100%" height={340}>
                <LineChart
                  data={revenueChartData}
                  margin={{ top: 10, right: 12, left: 4, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    tickMargin={10}
                    minTickGap={12}
                    tick={{ fill: '#64748b', fontSize: 12 }}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    width={64}
                    tick={{ fill: '#64748b', fontSize: 12 }}
                    tickFormatter={(value: number) => compactCurrency.format(value)}
                  />
                  <Tooltip
                    content={<RevenueTooltip />}
                    cursor={{ stroke: '#c7d2fe', strokeDasharray: '4 4' }}
                  />
                  <Line
                    type="monotone"
                    dataKey="revenue"
                    name="Revenue"
                    stroke="#6366f1"
                    strokeWidth={2.75}
                    dot={{ r: 4, fill: '#ffffff', stroke: '#6366f1', strokeWidth: 2 }}
                    activeDot={{ r: 6, strokeWidth: 2 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>

            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              Hover a point to see orders and average order value for that month.
            </p>
          </section>

          <section
            aria-labelledby="region-chart-heading"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900"
          >
            <div>
              <h2
                id="region-chart-heading"
                className="text-base font-semibold tracking-tight"
              >
                Orders by region
              </h2>
              <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                Total orders summed across the selected range.
              </p>
            </div>

            <div
              data-testid="region-chart"
              className="mt-4 w-full"
              role="img"
              aria-label="Bar chart of total orders per region"
            >
              <ResponsiveContainer width="100%" height={300}>
                <BarChart
                  data={regionChartData}
                  margin={{ top: 10, right: 8, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis
                    dataKey="region"
                    tickLine={false}
                    axisLine={false}
                    tickMargin={10}
                    interval={0}
                    tick={{ fill: '#64748b', fontSize: 12 }}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    width={48}
                    tick={{ fill: '#64748b', fontSize: 12 }}
                    tickFormatter={(value: number) => numberFormatter.format(value)}
                  />
                  <Tooltip
                    content={<RegionTooltip />}
                    cursor={{ fill: 'rgba(100, 116, 139, 0.08)' }}
                  />
                  <Bar dataKey="orders" name="Orders" radius={[8, 8, 0, 0]} maxBarSize={48}>
                    {regionChartData.map((entry) => (
                      <Cell key={entry.key} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <ul className="mt-5 space-y-3.5">
              {regionTotals.map((region) => {
                const share = totalOrders ? (region.orders / totalOrders) * 100 : 0;
                return (
                  <li key={region.key}>
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="flex items-center gap-2 font-medium">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: region.color }}
                          aria-hidden="true"
                        />
                        {region.label}
                      </span>
                      <span className="tabular-nums text-slate-500 dark:text-slate-400">
                        <strong className="font-semibold text-slate-900 dark:text-white">
                          {numberFormatter.format(region.orders)}
                        </strong>{' '}
                        · {share.toFixed(1)}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${maxRegionOrders ? (region.orders / maxRegionOrders) * 100 : 0}%`,
                          backgroundColor: region.color,
                        }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>

        <section
          aria-labelledby="monthly-breakdown-heading"
          className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <div>
            <h2
              id="monthly-breakdown-heading"
              className="text-base font-semibold tracking-tight"
            >
              Monthly breakdown
            </h2>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
              Detailed revenue, orders and regional split for{' '}
              {firstLabel} – {lastLabel}.
            </p>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[880px] text-sm">
              <caption className="sr-only">
                Monthly sales breakdown for the selected range
              </caption>
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Month
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    Revenue
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    Orders
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    AOV
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    North
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    South
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    East
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    West
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    Share
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => (
                  <tr
                    key={row.month}
                    className="border-b border-slate-100 transition hover:bg-slate-50 last:border-0 dark:border-slate-800 dark:hover:bg-slate-800/50"
                  >
                    <td className="px-4 py-3 font-medium">{formatMonth(row.month)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {currency0.format(row.revenue)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {numberFormatter.format(row.orders)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {currency2.format(row.orders ? row.revenue / row.orders : 0)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {numberFormatter.format(row.north)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {numberFormatter.format(row.south)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {numberFormatter.format(row.east)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {numberFormatter.format(row.west)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {totalRevenue ? ((row.revenue / totalRevenue) * 100).toFixed(1) : '0.0'}%
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 font-semibold dark:bg-slate-800/60">
                  <td className="px-4 py-3">Total</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {currency0.format(totalRevenue)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {numberFormatter.format(totalOrders)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {currency2.format(aov)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {numberFormatter.format(regionTotalByKey.north)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {numberFormatter.format(regionTotalByKey.south)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {numberFormatter.format(regionTotalByKey.east)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {numberFormatter.format(regionTotalByKey.west)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">100.0%</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        <footer className="mt-8 flex flex-col gap-1 text-xs text-slate-400 sm:flex-row sm:items-center sm:justify-between dark:text-slate-500">
          <p>Sales Analytics · Embedded 2026 dataset</p>
          <p>Revenue in USD · Orders by region</p>
        </footer>
      </div>
    </div>
  );
}
