import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { extractApiError } from '../api/client';
import { getSalesComparison } from '../api/analyticsService';
import ExportMenu from '../components/common/ExportMenu';
import {
  CalendarIcon,
  CompareIcon,
  RefreshIcon,
} from '../components/common/Icons';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  Spinner,
} from '../components/common/UI';
import { useAuthStore } from '../store/authStore';
import {
  buildExportFilename,
  exportToCsv,
  exportToExcel,
  exportToPdf,
  getExportDateStamp,
  triggerPrintReport,
} from '../utils/exportUtils';
import {
  ADVANCED_DATE_RANGE_OPTIONS,
  formatCompactINR,
  formatINR,
  formatNumber,
  formatShortDate,
  getAdvancedDateRangeParams,
} from '../utils/formatters';
import { formatRoleLabel, isAdminUser } from '../utils/roleUtils';
import { BRAND_COLORS, VIBRANT_PALETTE, useChartTheme } from '../utils/themeTokens';

/* ------------------------------------------------------------------ */
/*  Helpers                                                           */
/* ------------------------------------------------------------------ */

function isAbortError(error) {
  return error?.name === 'CanceledError' || error?.code === 'ERR_CANCELED';
}

function growthBadge(value) {
  if (value == null) return <span className="text-xs text-slate-400 dark:text-slate-500">N/A</span>;
  const positive = value > 0;
  const neutral = value === 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-xs font-semibold ${
        positive
          ? 'text-emerald-600 dark:text-emerald-400'
          : neutral
            ? 'text-slate-500 dark:text-slate-400'
            : 'text-rose-600 dark:text-rose-400'
      }`}
    >
      {positive ? '▲' : neutral ? '—' : '▼'} {Math.abs(value).toFixed(1)}%
    </span>
  );
}

function KpiCard({ label, value, growth, icon: Icon, color }) {
  return (
    <Card className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
          {label}
        </span>
        {Icon && (
          <div
            className="flex h-8 w-8 items-center justify-center rounded-lg"
            style={{ backgroundColor: `${color}18` }}
          >
            <Icon className="h-4 w-4" style={{ color }} />
          </div>
        )}
      </div>
      <span className="text-xl font-bold text-slate-900 dark:text-slate-50">{value}</span>
      {growth !== undefined && <div>{growthBadge(growth)}</div>}
    </Card>
  );
}

function ChartCard({ title, children, chartRef, className = '' }) {
  return (
    <Card className={className}>
      <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
      <div ref={chartRef} className="w-full min-w-0">
        {children}
      </div>
    </Card>
  );
}

function CustomTooltip({ active, payload, label, theme }) {
  if (!active || !payload?.length) return null;
  return (
    <div
      className="rounded-lg border px-3 py-2 text-xs shadow-lg"
      style={{
        backgroundColor: theme.tooltipBg,
        borderColor: theme.tooltipBorder,
      }}
    >
      <p className="mb-1 font-semibold text-slate-700 dark:text-slate-200">{label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center gap-1.5">
          <span
            className="inline-block h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: p.color }}
          />
          <span className="text-slate-600 dark:text-slate-300">{p.name}:</span>
          <span className="font-semibold text-slate-900 dark:text-slate-50">
            {formatINR(p.value)}
          </span>
        </p>
      ))}
    </div>
  );
}

function SortableHeader({ label, sortKey, sortConfig, onSort }) {
  const active = sortConfig.key === sortKey;
  const arrow = active ? (sortConfig.direction === 'asc' ? ' ▲' : ' ▼') : '';
  return (
    <th
      className="cursor-pointer select-none whitespace-nowrap px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 transition-colors hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400"
      onClick={() => onSort(sortKey)}
    >
      {label}
      {arrow}
    </th>
  );
}

/* ------------------------------------------------------------------ */
/*  Main Component                                                    */
/* ------------------------------------------------------------------ */

export default function SalesComparisonPage() {
  const user = useAuthStore((s) => s.user);
  const isAdmin = isAdminUser(user);
  const roleLabel = formatRoleLabel(user?.role);

  /* Filters */
  const [datePreset, setDatePreset] = useState('30d');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [productFilter, setProductFilter] = useState('');

  /* Data */
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [exportStatus, setExportStatus] = useState(null);

  /* Sort */
  const [sortConfig, setSortConfig] = useState({ key: 'revenue', direction: 'desc' });

  /* Chart Refs */
  const revBarRef = useRef(null);
  const trendRef = useRef(null);
  const monthlyRef = useRef(null);
  const catRef = useRef(null);
  const donutRef = useRef(null);

  const chartTheme = useChartTheme();

  /* Build query params */
  const queryParams = useMemo(() => {
    const dateParams = getAdvancedDateRangeParams(datePreset, customStart, customEnd);
    return {
      ...dateParams,
      ...(categoryFilter ? { category: categoryFilter } : {}),
      ...(productFilter ? { product_id: productFilter } : {}),
    };
  }, [datePreset, customStart, customEnd, categoryFilter, productFilter]);

  /* Fetch */
  const fetchData = useCallback(
    async (signal) => {
      setLoading(true);
      setError(null);
      try {
        const result = await getSalesComparison(queryParams, { signal });
        if (signal?.aborted) return;
        setData(result);
      } catch (err) {
        if (isAbortError(err) || signal?.aborted) return;
        setError(extractApiError(err, 'Failed to load sales comparison data.'));
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [queryParams]
  );

  useEffect(() => {
    if (!user) return undefined;
    const controller = new AbortController();
    fetchData(controller.signal);
    return () => controller.abort();
  }, [user, fetchData]);

  /* Derived Data */
  const stores = data?.stores || [];
  const kpis = data?.overall_kpis || {};
  const rankings = data?.store_rankings || [];
  const trend = data?.store_trend || [];
  const monthly = data?.monthly_comparison || [];
  const catComparison = data?.category_comparison || [];
  const availableCategories = data?.available_categories || [];
  const availableProducts = data?.available_products || [];

  const dateWindowLabel = useMemo(() => {
    const applied = data?.filters_applied;
    if (applied?.start_date && applied?.end_date) {
      return `${formatShortDate(applied.start_date, { includeYear: true })} – ${formatShortDate(applied.end_date, { includeYear: true })}`;
    }
    return 'All recorded dates';
  }, [data]);

  /* Sort logic */
  const handleSort = (key) => {
    setSortConfig((prev) => ({
      key,
      direction: prev.key === key && prev.direction === 'desc' ? 'asc' : 'desc',
    }));
  };

  const sortedRankings = useMemo(() => {
    const sorted = [...rankings];
    sorted.sort((a, b) => {
      const valA = a[sortConfig.key] ?? 0;
      const valB = b[sortConfig.key] ?? 0;
      return sortConfig.direction === 'asc' ? valA - valB : valB - valA;
    });
    return sorted;
  }, [rankings, sortConfig]);

  /* Donut data from rankings */
  const donutData = useMemo(
    () =>
      rankings.map((r) => ({
        name: r.store_name,
        value: r.revenue,
        pct: r.revenue_contribution_pct,
      })),
    [rankings]
  );

  /* Export handlers */
  const scopeLabel = isAdmin ? 'All Stores' : user?.store_name || 'Store';

  const rankingCols = [
    { key: 'rank', label: 'Rank' },
    { key: 'store_name', label: 'Store' },
    { label: 'Revenue', value: (r) => formatINR(r.revenue, { alwaysDecimals: true }) },
    { label: 'Orders', value: (r) => formatNumber(r.orders) },
    { label: 'ATV', value: (r) => formatINR(r.atv, { alwaysDecimals: true }) },
    { label: 'Units Sold', value: (r) => formatNumber(r.units_sold) },
    { label: 'Revenue Share %', value: (r) => `${r.revenue_contribution_pct}%` },
    { label: 'Growth %', value: (r) => (r.revenue_growth_pct != null ? `${r.revenue_growth_pct}%` : 'N/A') },
  ];

  const handleExportExcel = () =>
    exportToExcel({
      filename: buildExportFilename('sales_comparison', scopeLabel, 'xlsx'),
      sheets: [
        {
          name: 'Store Rankings',
          columns: rankingCols,
          rows: sortedRankings,
        },
        {
          name: 'Category Comparison',
          columns: [
            { key: 'category', label: 'Category' },
            { label: 'Total Revenue', value: (r) => formatINR(r.total_revenue) },
            ...stores.map((s) => ({
              label: s.name,
              value: (r) => formatINR(r[`store_${s.id}`] || 0),
            })),
          ],
          rows: catComparison,
        },
      ],
    });

  const handleExportCsv = () =>
    exportToCsv({
      filename: buildExportFilename('sales_comparison_rankings', scopeLabel, 'csv'),
      columns: rankingCols,
      rows: sortedRankings,
    });

  const handleExportPdf = () =>
    exportToPdf({
      filename: buildExportFilename('sales_comparison', scopeLabel, 'pdf'),
      title: 'Sales Comparison Report',
      subtitle: `Multi-store performance comparison — ${scopeLabel}`,
      metadata: [
        { label: 'Scope', value: scopeLabel },
        { label: 'Date Range', value: dateWindowLabel },
        { label: 'Generated', value: getExportDateStamp() },
        { label: 'Role', value: roleLabel },
      ],
      kpis: [
        { label: 'Total Revenue', value: formatINR(kpis.total_revenue ?? 0) },
        { label: 'Total Orders', value: formatNumber(kpis.total_orders ?? 0) },
        { label: 'ATV', value: formatINR(kpis.average_transaction_value ?? 0) },
        { label: 'Units Sold', value: formatNumber(kpis.units_sold ?? 0) },
      ],
      charts: [
        { title: 'Store Revenue Comparison', ref: revBarRef },
        { title: 'Revenue Trend by Store', ref: trendRef },
        { title: 'Monthly Comparison', ref: monthlyRef },
        { title: 'Category Comparison', ref: catRef },
        { title: 'Revenue Contribution', ref: donutRef },
      ],
      sections: [
        {
          title: 'Store Performance Ranking',
          columns: rankingCols,
          rows: sortedRankings,
        },
      ],
    });

  /* Render */
  return (
    <div className="space-y-6">
      {/* Print header */}
      <div className="print-only border-b border-slate-300 pb-3">
        <h1 className="text-lg font-bold text-slate-900">
          Retail Intelligence Platform — Sales Comparison Report
        </h1>
        <p className="text-xs text-slate-600">
          Scope: {scopeLabel} · Period: {dateWindowLabel} · Printed: {getExportDateStamp()}
        </p>
      </div>

      {/* Page Header */}
      <PageHeader
        title="Sales Comparison"
        description={`Compare store performance across time periods (${dateWindowLabel}).`}
        badge={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={isAdmin ? 'primary' : 'neutral'}>{roleLabel}</Badge>
            <Badge variant="violet">
              {stores.length} {stores.length === 1 ? 'Store' : 'Stores'}
            </Badge>
          </div>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ExportMenu
              onExportExcel={handleExportExcel}
              onExportCsv={handleExportCsv}
              onExportPdf={handleExportPdf}
              onPrint={triggerPrintReport}
              disabled={loading || !data}
              onStatus={setExportStatus}
            />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => fetchData()}
              disabled={loading}
              aria-label="Refresh comparison data"
            >
              <RefreshIcon className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        }
      />

      {exportStatus && (
        <Alert
          variant={exportStatus.type === 'error' ? 'error' : 'success'}
          className="no-print"
        >
          {exportStatus.message}
        </Alert>
      )}

      {/* Filter Bar */}
      <Card padding="p-4" className="no-print">
        <div className="flex flex-wrap items-end gap-3">
          {/* Date range */}
          <div className="min-w-0">
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              <CalendarIcon className="mr-1 inline h-3 w-3" />
              Date Range
            </label>
            <select
              value={datePreset}
              onChange={(e) => setDatePreset(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 shadow-xs dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-200"
            >
              {ADVANCED_DATE_RANGE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Custom date inputs */}
          {datePreset === 'custom' && (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Start
                </label>
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 shadow-xs dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-200"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  End
                </label>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 shadow-xs dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-200"
                />
              </div>
            </>
          )}

          {/* Category */}
          <div className="min-w-0">
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Category
            </label>
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setProductFilter('');
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 shadow-xs dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-200"
            >
              <option value="">All Categories</option>
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {/* Product */}
          {availableProducts.length > 0 && (
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Product
              </label>
              <select
                value={productFilter}
                onChange={(e) => setProductFilter(e.target.value)}
                className="max-w-[180px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 shadow-xs dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-200"
              >
                <option value="">All Products</option>
                {availableProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </Card>

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center py-20">
          <Spinner size="lg" className="text-blue-600" />
        </div>
      )}

      {/* Error */}
      {!loading && error && (
        <Alert
          variant="error"
          title="Failed to load comparison data"
          action={
            <Button variant="secondary" size="sm" onClick={() => fetchData()}>
              Retry
            </Button>
          }
        >
          {error}
        </Alert>
      )}

      {/* Empty state */}
      {!loading && !error && (!data || rankings.length === 0) && (
        <EmptyState
          icon={CompareIcon}
          title="No comparison data"
          description="No sales data is available for the selected filters. Try adjusting the date range or filters."
        />
      )}

      {/* KPI Cards */}
      {!loading && !error && data && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-7">
            <KpiCard
              label="Total Revenue"
              value={formatINR(kpis.total_revenue ?? 0)}
              growth={kpis.revenue_growth_pct}
              color={BRAND_COLORS.electricBlue}
            />
            <KpiCard
              label="Total Orders"
              value={formatNumber(kpis.total_orders ?? 0)}
              growth={kpis.orders_growth_pct}
              color={BRAND_COLORS.violet}
            />
            <KpiCard
              label="Avg Transaction"
              value={formatINR(kpis.average_transaction_value ?? 0)}
              growth={kpis.atv_growth_pct}
              color={BRAND_COLORS.cyan}
            />
            <KpiCard
              label="Units Sold"
              value={formatNumber(kpis.units_sold ?? 0)}
              growth={kpis.units_growth_pct}
              color={BRAND_COLORS.emerald}
            />
            <KpiCard
              label="Revenue Growth"
              value={kpis.revenue_growth_pct != null ? `${kpis.revenue_growth_pct}%` : 'N/A'}
              color={BRAND_COLORS.amber}
            />
            <KpiCard
              label="Orders Growth"
              value={kpis.orders_growth_pct != null ? `${kpis.orders_growth_pct}%` : 'N/A'}
              color={BRAND_COLORS.coral}
            />
            <KpiCard
              label="Comparison"
              value={kpis.has_previous_period ? 'Available' : 'No baseline'}
              color={BRAND_COLORS.orange}
            />
          </div>

          {/* Store Revenue Comparison Bar Chart */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <ChartCard title="Store Revenue Comparison" chartRef={revBarRef}>
              <ResponsiveContainer width="100%" height={320}>
                <BarChart data={rankings} margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
                  <XAxis
                    dataKey="store_name"
                    tick={{ fill: chartTheme.tickFill, fontSize: 11 }}
                    axisLine={{ stroke: chartTheme.axisStroke }}
                  />
                  <YAxis
                    tickFormatter={formatCompactINR}
                    tick={{ fill: chartTheme.tickFill, fontSize: 11 }}
                    axisLine={{ stroke: chartTheme.axisStroke }}
                  />
                  <Tooltip content={<CustomTooltip theme={chartTheme} />} />
                  <Bar dataKey="revenue" name="Current Revenue" radius={[4, 4, 0, 0]}>
                    {rankings.map((_, idx) => (
                      <Cell key={idx} fill={VIBRANT_PALETTE[idx % VIBRANT_PALETTE.length]} />
                    ))}
                  </Bar>
                  {kpis.has_previous_period && (
                    <Bar
                      dataKey="prev_revenue"
                      name="Previous Revenue"
                      fill={chartTheme.gridStroke}
                      opacity={0.5}
                      radius={[4, 4, 0, 0]}
                    />
                  )}
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

            {/* Revenue Contribution Donut */}
            <ChartCard title="Revenue Contribution" chartRef={donutRef}>
              <ResponsiveContainer width="100%" height={300}>
                <PieChart>
                  <Pie
                    data={donutData}
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={82}
                    dataKey="value"
                    paddingAngle={3}
                    label={({ name, pct }) => `${name} (${pct}%)`}
                  >
                    {donutData.map((_, idx) => (
                      <Cell key={idx} fill={VIBRANT_PALETTE[idx % VIBRANT_PALETTE.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val) => formatINR(val)}
                    contentStyle={{
                      backgroundColor: chartTheme.tooltipBg,
                      borderColor: chartTheme.tooltipBorder,
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>

          {/* Revenue Trend by Store */}
          {trend.length > 0 && (
            <ChartCard title="Revenue Trend by Store" chartRef={trendRef}>
              <ResponsiveContainer width="100%" height={340}>
                <LineChart data={trend} margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(v) => formatShortDate(v)}
                    tick={{ fill: chartTheme.tickFill, fontSize: 11 }}
                    axisLine={{ stroke: chartTheme.axisStroke }}
                  />
                  <YAxis
                    tickFormatter={formatCompactINR}
                    tick={{ fill: chartTheme.tickFill, fontSize: 11 }}
                    axisLine={{ stroke: chartTheme.axisStroke }}
                  />
                  <Tooltip content={<CustomTooltip theme={chartTheme} />} />
                  <Legend />
                  {stores.map((s, idx) => (
                    <Line
                      key={s.id}
                      type="monotone"
                      dataKey={`store_${s.id}`}
                      name={s.name}
                      stroke={VIBRANT_PALETTE[idx % VIBRANT_PALETTE.length]}
                      strokeWidth={2}
                      dot={false}
                      activeDot={{ r: 4 }}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </ChartCard>
          )}

          {/* Monthly Comparison */}
          {monthly.length > 0 && (
            <ChartCard title="Monthly Revenue Comparison" chartRef={monthlyRef}>
              <ResponsiveContainer width="100%" height={320}>
                <BarChart data={monthly} margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: chartTheme.tickFill, fontSize: 11 }}
                    axisLine={{ stroke: chartTheme.axisStroke }}
                  />
                  <YAxis
                    tickFormatter={formatCompactINR}
                    tick={{ fill: chartTheme.tickFill, fontSize: 11 }}
                    axisLine={{ stroke: chartTheme.axisStroke }}
                  />
                  <Tooltip content={<CustomTooltip theme={chartTheme} />} />
                  <Legend />
                  {stores.map((s, idx) => (
                    <Bar
                      key={s.id}
                      dataKey={`store_${s.id}`}
                      name={s.name}
                      fill={VIBRANT_PALETTE[idx % VIBRANT_PALETTE.length]}
                      radius={[3, 3, 0, 0]}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
          )}

          {/* Category Comparison */}
          {catComparison.length > 0 && (
            <ChartCard title="Category Revenue Comparison" chartRef={catRef}>
              <ResponsiveContainer width="100%" height={Math.max(280, catComparison.length * 40)}>
                <BarChart
                  data={catComparison}
                  layout="vertical"
                  margin={{ top: 5, right: 12, left: 4, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
                  <XAxis
                    type="number"
                    tickFormatter={formatCompactINR}
                    tick={{ fill: chartTheme.tickFill, fontSize: 11 }}
                    axisLine={{ stroke: chartTheme.axisStroke }}
                  />
                  <YAxis
                    type="category"
                    dataKey="category"
                    tick={{ fill: chartTheme.tickFill, fontSize: 11 }}
                    axisLine={{ stroke: chartTheme.axisStroke }}
                    width={84}
                  />
                  <Tooltip content={<CustomTooltip theme={chartTheme} />} />
                  <Legend />
                  {stores.map((s, idx) => (
                    <Bar
                      key={s.id}
                      dataKey={`store_${s.id}`}
                      name={s.name}
                      stackId="cat"
                      fill={VIBRANT_PALETTE[idx % VIBRANT_PALETTE.length]}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
          )}

          {/* Performance Ranking Table */}
          {sortedRankings.length > 0 && (
            <Card>
              <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                Store Performance Ranking
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-[#2e3446]">
                      <SortableHeader label="Rank" sortKey="rank" sortConfig={sortConfig} onSort={handleSort} />
                      <th className="px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Store
                      </th>
                      <SortableHeader label="Revenue" sortKey="revenue" sortConfig={sortConfig} onSort={handleSort} />
                      <SortableHeader label="Orders" sortKey="orders" sortConfig={sortConfig} onSort={handleSort} />
                      <SortableHeader label="ATV" sortKey="atv" sortConfig={sortConfig} onSort={handleSort} />
                      <SortableHeader label="Units" sortKey="units_sold" sortConfig={sortConfig} onSort={handleSort} />
                      <SortableHeader label="Share" sortKey="revenue_contribution_pct" sortConfig={sortConfig} onSort={handleSort} />
                      <SortableHeader label="Growth" sortKey="revenue_growth_pct" sortConfig={sortConfig} onSort={handleSort} />
                    </tr>
                  </thead>
                  <tbody>
                    {sortedRankings.map((r, idx) => (
                      <tr
                        key={r.store_id}
                        className={`border-b border-slate-100 transition-colors hover:bg-slate-50 dark:border-[#2e3446]/50 dark:hover:bg-[#222634] ${
                          idx % 2 === 0 ? '' : 'bg-slate-50/50 dark:bg-[#222634]/30'
                        }`}
                      >
                        <td className="px-3 py-2.5">
                          <span
                            className="inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold text-white"
                            style={{ backgroundColor: VIBRANT_PALETTE[(r.rank - 1) % VIBRANT_PALETTE.length] }}
                          >
                            {r.rank}
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-slate-900 dark:text-slate-100">{r.store_name}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {[r.location, r.region].filter(Boolean).join(' · ')}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                          {formatINR(r.revenue)}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300">
                          {formatNumber(r.orders)}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300">
                          {formatINR(r.atv)}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300">
                          {formatNumber(r.units_sold)}
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge variant="primary">{r.revenue_contribution_pct}%</Badge>
                        </td>
                        <td className="px-3 py-2.5">{growthBadge(r.revenue_growth_pct)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
