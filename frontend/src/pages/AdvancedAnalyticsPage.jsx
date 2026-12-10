import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { extractApiError } from '../api/client';
import {
  getAdvancedAnalyticsOverview,
  getAnalyticsDrilldown,
} from '../api/analyticsService';
import ExportMenu from '../components/common/ExportMenu';
import {
  CalendarIcon,
  CheckCircleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  LayersIcon,
  RefreshIcon,
  TrendingDownIcon,
  TrendingUpIcon,
} from '../components/common/Icons';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  MetricCard,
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
  formatPercent,
  formatShortDate,
  getAdvancedDateRangeParams,
} from '../utils/formatters';
import { formatRoleLabel, isAdminUser } from '../utils/roleUtils';
import { BRAND_COLORS, VIBRANT_PALETTE, useChartTheme } from '../utils/themeTokens';

const GRANULARITY_OPTIONS = [
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'quarterly', label: 'Quarterly' },
  { id: 'yearly', label: 'Yearly' },
];

function isAbortError(error) {
  return error?.name === 'CanceledError' || error?.code === 'ERR_CANCELED';
}

function GrowthText({ value }) {
  if (value == null) {
    return <span className="text-xs text-slate-400 dark:text-slate-500">N/A</span>;
  }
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
      {positive ? '▲' : neutral ? '—' : '▼'} {formatPercent(Math.abs(value))}
    </span>
  );
}

function StatCard({ label, value, sub, growth, accent = BRAND_COLORS.electricBlue }) {
  return (
    <MetricCard
      label={label}
      value={value}
      supporting={
        growth !== undefined ? <GrowthText value={growth} /> : sub
      }
      indicatorColor={accent}
    />
  );
}

function SeriesTooltip({ active, payload, label, theme }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  return (
    <div
      className="rounded-lg border px-3 py-2 text-xs shadow-lg"
      style={{ backgroundColor: theme.tooltipBg, borderColor: theme.tooltipBorder }}
    >
      <p className="mb-1 font-semibold text-slate-800 dark:text-slate-100">
        {row?.label || label}
      </p>
      <p className="text-slate-600 dark:text-slate-300">
        Revenue:{' '}
        <span className="font-semibold text-slate-900 dark:text-slate-50">
          {formatINR(row?.revenue ?? 0)}
        </span>
      </p>
      <p className="text-slate-600 dark:text-slate-300">
        Orders:{' '}
        <span className="font-semibold text-slate-900 dark:text-slate-50">
          {formatNumber(row?.orders ?? 0)}
        </span>
      </p>
      {row?.units_sold != null && (
        <p className="text-slate-600 dark:text-slate-300">
          Units:{' '}
          <span className="font-semibold text-slate-900 dark:text-slate-50">
            {formatNumber(row.units_sold)}
          </span>
        </p>
      )}
    </div>
  );
}

export default function AdvancedAnalyticsPage() {
  const user = useAuthStore((s) => s.user);
  const stores = useAuthStore((s) => s.stores);
  const isAdmin = isAdminUser(user);
  const roleLabel = formatRoleLabel(user?.role);

  /* Filters */
  const [datePreset, setDatePreset] = useState('30d');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [storeFilter, setStoreFilter] = useState('');
  const [granularity, setGranularity] = useState('daily');

  /* Drill-down navigation state: overview | category | product */
  const [drillStack, setDrillStack] = useState([]);
  const currentDrill = drillStack.length > 0 ? drillStack[drillStack.length - 1] : null;

  /* Data state */
  const [overviewData, setOverviewData] = useState(null);
  const [drillData, setDrillData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [exportStatus, setExportStatus] = useState(null);
  const [productTab, setProductTab] = useState('top');

  /* Chart refs */
  const timeSeriesRef = useRef(null);
  const weekdayRef = useRef(null);
  const drillSeriesRef = useRef(null);

  const chartTheme = useChartTheme();

  const baseParams = useMemo(() => {
    const dateParams = getAdvancedDateRangeParams(datePreset, customStart, customEnd);
    return {
      ...dateParams,
      granularity,
      ...(isAdmin && storeFilter ? { store_id: storeFilter } : {}),
    };
  }, [datePreset, customStart, customEnd, granularity, isAdmin, storeFilter]);

  const fetchCurrentView = useCallback(
    async (signal) => {
      setLoading(true);
      setError(null);
      try {
        if (!currentDrill) {
          const result = await getAdvancedAnalyticsOverview(baseParams, { signal });
          if (signal?.aborted) return;
          setOverviewData(result);
          setDrillData(null);
        } else if (currentDrill.level === 'category') {
          const result = await getAnalyticsDrilldown(
            { ...baseParams, level: 'category', category: currentDrill.category },
            { signal }
          );
          if (signal?.aborted) return;
          setDrillData(result);
        } else if (currentDrill.level === 'product') {
          const result = await getAnalyticsDrilldown(
            { ...baseParams, level: 'product', product_id: currentDrill.productId },
            { signal }
          );
          if (signal?.aborted) return;
          setDrillData(result);
        }
      } catch (err) {
        if (isAbortError(err) || signal?.aborted) return;
        setError(extractApiError(err, 'Failed to load advanced analytics data.'));
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [baseParams, currentDrill]
  );

  useEffect(() => {
    if (!user) return undefined;
    const controller = new AbortController();
    fetchCurrentView(controller.signal);
    return () => controller.abort();
  }, [user, fetchCurrentView]);

  const openCategoryDrilldown = (categoryName) => {
    setDrillStack([{ level: 'category', category: categoryName, label: categoryName }]);
  };

  const openProductDrilldown = (productId, productName, categoryName = null) => {
    setDrillStack((prev) => {
      if (prev.length > 0 && prev[0].level === 'category') {
        return [
          prev[0],
          { level: 'product', productId, label: productName },
        ];
      }
      if (categoryName) {
        return [
          { level: 'category', category: categoryName, label: categoryName },
          { level: 'product', productId, label: productName },
        ];
      }
      return [{ level: 'product', productId, label: productName }];
    });
  };

  const scopeLabel = useMemo(() => {
    if (!isAdmin) return user?.store_name || 'Assigned Store';
    if (!storeFilter) return 'All Stores';
    return stores.find((s) => String(s.id) === String(storeFilter))?.name || 'Selected Store';
  }, [isAdmin, user?.store_name, storeFilter, stores]);

  const dateWindowLabel = useMemo(() => {
    const p = getAdvancedDateRangeParams(datePreset, customStart, customEnd);
    if (p.start_date && p.end_date) {
      return `${formatShortDate(p.start_date, { includeYear: true })} – ${formatShortDate(p.end_date, { includeYear: true })}`;
    }
    return 'All recorded dates';
  }, [datePreset, customStart, customEnd]);

  /* Export Handlers */
  const handleExportExcel = () => {
    if (currentDrill?.level === 'category' && drillData) {
      return exportToExcel({
        filename: buildExportFilename(`analytics_category_${currentDrill.category}`, scopeLabel, 'xlsx'),
        sheets: [
          {
            name: 'Category Products',
            columns: [
              { key: 'rank', label: 'Rank' },
              { key: 'product_name', label: 'Product' },
              { label: 'Revenue', value: (r) => r.revenue },
              { key: 'units_sold', label: 'Units Sold' },
              { key: 'order_count', label: 'Orders' },
              { label: 'ATV', value: (r) => r.atv },
              { label: 'Share %', value: (r) => formatPercent(r.revenue_contribution_pct) },
            ],
            rows: drillData.products || [],
          },
        ],
      });
    }

    if (currentDrill?.level === 'product' && drillData) {
      return exportToExcel({
        filename: buildExportFilename(`analytics_product_${currentDrill.label}`, scopeLabel, 'xlsx'),
        sheets: [
          {
            name: 'Store Breakdown',
            columns: [
              { key: 'store_name', label: 'Store' },
              { key: 'revenue', label: 'Revenue (INR)' },
              { key: 'units_sold', label: 'Units Sold' },
              { key: 'orders', label: 'Orders' },
            ],
            rows: drillData.store_breakdown || [],
          },
        ],
      });
    }

    const categories = overviewData?.categories || [];
    const topProducts = overviewData?.top_products || [];
    return exportToExcel({
      filename: buildExportFilename('advanced_analytics', scopeLabel, 'xlsx'),
      sheets: [
        {
          name: 'Categories',
          columns: [
            { key: 'category', label: 'Category' },
            { key: 'revenue', label: 'Revenue (INR)' },
            { key: 'units_sold', label: 'Units Sold' },
            { key: 'order_count', label: 'Orders' },
            { key: 'atv', label: 'ATV (INR)' },
            { label: 'Share %', value: (r) => formatPercent(r.revenue_contribution_pct) },
            { label: 'Growth %', value: (r) => formatPercent(r.growth_pct) },
          ],
          rows: categories,
        },
        {
          name: 'Top Products',
          columns: [
            { key: 'rank', label: 'Rank' },
            { key: 'product_name', label: 'Product' },
            { key: 'category', label: 'Category' },
            { key: 'revenue', label: 'Revenue (INR)' },
            { key: 'units_sold', label: 'Units Sold' },
            { key: 'order_count', label: 'Orders' },
            { label: 'Share %', value: (r) => formatPercent(r.revenue_contribution_pct) },
          ],
          rows: topProducts,
        },
      ],
    });
  };

  const handleExportCsv = () => {
    if (currentDrill?.level === 'category' && drillData) {
      return exportToCsv({
        filename: buildExportFilename(`analytics_${currentDrill.category}`, scopeLabel, 'csv'),
        columns: [
          { key: 'rank', label: 'Rank' },
          { key: 'product_name', label: 'Product' },
          { key: 'revenue', label: 'Revenue (INR)' },
          { key: 'units_sold', label: 'Units Sold' },
          { key: 'order_count', label: 'Orders' },
        ],
        rows: drillData.products || [],
      });
    }
    return exportToCsv({
      filename: buildExportFilename('advanced_analytics_products', scopeLabel, 'csv'),
      columns: [
        { key: 'rank', label: 'Rank' },
        { key: 'product_name', label: 'Product' },
        { key: 'category', label: 'Category' },
        { key: 'revenue', label: 'Revenue (INR)' },
        { key: 'units_sold', label: 'Units Sold' },
        { key: 'order_count', label: 'Orders' },
        { label: 'Share %', value: (r) => formatPercent(r.revenue_contribution_pct) },
      ],
      rows: overviewData?.top_products || [],
    });
  };

  const handleExportPdf = () => {
    const kpis = overviewData?.kpis || {};
    return exportToPdf({
      filename: buildExportFilename('advanced_analytics', scopeLabel, 'pdf'),
      title: currentDrill ? `Analytics Drill-Down: ${currentDrill.label}` : 'Advanced Retail Analytics',
      subtitle: `${scopeLabel} · ${dateWindowLabel}`,
      metadata: [
        { label: 'Scope', value: scopeLabel },
        { label: 'Date Range', value: dateWindowLabel },
        { label: 'Granularity', value: granularity },
        { label: 'Role', value: roleLabel },
      ],
      kpis: !currentDrill
        ? [
            { label: 'Total Revenue', value: formatINR(kpis.total_revenue ?? 0) },
            { label: 'Avg Daily Rev', value: formatINR(kpis.average_daily_revenue ?? 0) },
            { label: 'Avg Order Val', value: formatINR(kpis.average_order_value ?? 0, { alwaysDecimals: true }) },
            { label: 'Total Orders', value: formatNumber(kpis.total_orders ?? 0) },
          ]
        : [],
      charts: currentDrill
        ? [{ title: `${currentDrill.label} Trend`, ref: drillSeriesRef }]
        : [
            { title: `Revenue Trend (${granularity})`, ref: timeSeriesRef },
            { title: 'Day of Week Performance', ref: weekdayRef },
          ],
      sections: !currentDrill
        ? [
            {
              title: 'Category Analytics',
              columns: [
                { key: 'category', label: 'Category' },
                { label: 'Revenue', value: (r) => formatINR(r.revenue) },
                { label: 'Units', value: (r) => formatNumber(r.units_sold) },
                { label: 'Orders', value: (r) => formatNumber(r.order_count) },
                { label: 'Share', value: (r) => formatPercent(r.revenue_contribution_pct) },
              ],
              rows: overviewData?.categories || [],
            },
            {
              title: 'Top Products',
              columns: [
                { key: 'rank', label: '#' },
                { key: 'product_name', label: 'Product' },
                { key: 'category', label: 'Category' },
                { label: 'Revenue', value: (r) => formatINR(r.revenue) },
                { label: 'Units', value: (r) => formatNumber(r.units_sold) },
              ],
              rows: (overviewData?.top_products || []).slice(0, 10),
            },
          ]
        : [],
    });
  };

  const kpis = overviewData?.kpis || {};
  const wv = overviewData?.weekday_vs_weekend || {};
  const productRows =
    productTab === 'top'
      ? overviewData?.top_products || []
      : overviewData?.lowest_products || [];

  return (
    <div className="space-y-6">
      <div className="print-only border-b border-slate-300 pb-3">
        <h1 className="text-lg font-bold text-slate-900">
          Retail Intelligence Platform — Advanced Analytics Report
        </h1>
        <p className="text-xs text-slate-600">
          Scope: {scopeLabel} · Period: {dateWindowLabel} · Printed: {getExportDateStamp()}
        </p>
      </div>

      <PageHeader
        title="Advanced Analytics & Drill-Down"
        description={`Deep time-series, category, and product intelligence for ${scopeLabel} (${dateWindowLabel}).`}
        badge={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={isAdmin ? 'primary' : 'neutral'}>{roleLabel}</Badge>
            <Badge variant="cyan">{scopeLabel}</Badge>
          </div>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ExportMenu
              onExportExcel={handleExportExcel}
              onExportCsv={handleExportCsv}
              onExportPdf={handleExportPdf}
              onPrint={triggerPrintReport}
              disabled={loading || (!overviewData && !drillData)}
              onStatus={setExportStatus}
            />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => fetchCurrentView()}
              disabled={loading}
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
          <div>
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

          {isAdmin && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Store
              </label>
              <select
                value={storeFilter}
                onChange={(e) => setStoreFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 shadow-xs dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-200"
              >
                <option value="">All Stores</option>
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Time Granularity
            </label>
            <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-[#2e3446] dark:bg-[#222634]">
              {GRANULARITY_OPTIONS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGranularity(g.id)}
                  className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    granularity === g.id
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </Card>

      {/* Drill-down Breadcrumb */}
      {drillStack.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-2.5 dark:border-blue-500/30 dark:bg-blue-500/10">
          <nav aria-label="Drill-down breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setDrillStack([])}
              className="cursor-pointer text-blue-700 hover:underline dark:text-blue-300"
            >
              Analytics Overview
            </button>
            {drillStack.map((crumb, idx) => {
              const isLast = idx === drillStack.length - 1;
              return (
                <span key={`${crumb.level}-${crumb.label}`} className="flex items-center gap-1.5">
                  <ChevronRightIcon className="h-3.5 w-3.5 text-slate-400" />
                  {isLast ? (
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {crumb.level === 'category' ? `Category: ${crumb.label}` : `Product: ${crumb.label}`}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setDrillStack(drillStack.slice(0, idx + 1))}
                      className="cursor-pointer text-blue-700 hover:underline dark:text-blue-300"
                    >
                      {crumb.label}
                    </button>
                  )}
                </span>
              );
            })}
          </nav>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setDrillStack((prev) => prev.slice(0, -1))}
          >
            <ChevronLeftIcon className="h-3.5 w-3.5" />
            Back
          </Button>
        </div>
      )}

      {loading && (
        <div className="flex items-center justify-center py-20">
          <Spinner size="lg" className="text-blue-600" />
        </div>
      )}

      {!loading && error && (
        <Alert
          variant="error"
          title="Failed to load analytics"
          action={
            <Button variant="secondary" size="sm" onClick={() => fetchCurrentView()}>
              Retry
            </Button>
          }
        >
          {error}
        </Alert>
      )}

      {/* DRILL-DOWN: CATEGORY */}
      {!loading && !error && currentDrill?.level === 'category' && drillData && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
            <StatCard
              label="Category"
              value={drillData.category?.name}
              accent={BRAND_COLORS.violet}
            />
            <StatCard
              label="Revenue"
              value={formatINR(drillData.category?.revenue ?? 0)}
              growth={drillData.category?.growth_pct}
              accent={BRAND_COLORS.electricBlue}
            />
            <StatCard
              label="Orders"
              value={formatNumber(drillData.category?.orders ?? 0)}
              accent={BRAND_COLORS.cyan}
            />
            <StatCard
              label="Units Sold"
              value={formatNumber(drillData.category?.units_sold ?? 0)}
              accent={BRAND_COLORS.emerald}
            />
            <StatCard
              label="Avg Ticket"
              value={formatINR(drillData.category?.atv ?? 0, { alwaysDecimals: true })}
              accent={BRAND_COLORS.amber}
            />
          </div>

          <Card>
            <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {drillData.category?.name} Revenue Trend ({granularity})
            </h3>
            <div ref={drillSeriesRef} className="w-full min-w-0">
              <ResponsiveContainer width="100%" height={300}>
                <AreaChart data={drillData.time_series || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
                  <XAxis dataKey="label" tick={{ fill: chartTheme.tickFill, fontSize: 11 }} />
                  <YAxis tickFormatter={formatCompactINR} tick={{ fill: chartTheme.tickFill, fontSize: 11 }} />
                  <Tooltip content={<SeriesTooltip theme={chartTheme} />} />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke={BRAND_COLORS.violet}
                    fill={BRAND_COLORS.violet}
                    fillOpacity={0.18}
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card>
            <h3 className="mb-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
              Products in {drillData.category?.name}
            </h3>
            <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
              Click any product to inspect store breakdown and time-series performance.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#2e3446]">
                    <th className="px-3 py-2 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">#</th>
                    <th className="px-3 py-2 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Product</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Revenue</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Units</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Orders</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">ATV</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Category Share</th>
                  </tr>
                </thead>
                <tbody>
                  {(drillData.products || []).map((p) => (
                    <tr
                      key={p.product_id}
                      onClick={() => openProductDrilldown(p.product_id, p.product_name, p.category)}
                      className="cursor-pointer border-b border-slate-100 transition-colors hover:bg-blue-50/60 dark:border-[#2e3446]/50 dark:hover:bg-blue-500/10"
                    >
                      <td className="px-3 py-2 text-xs text-slate-500">{p.rank}</td>
                      <td className="px-3 py-2 font-medium text-blue-600 dark:text-blue-400">
                        {p.product_name}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatINR(p.revenue)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                        {formatNumber(p.units_sold)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                        {formatNumber(p.order_count)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                        {formatINR(p.atv, { alwaysDecimals: true })}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        <Badge variant="violet">{formatPercent(p.revenue_contribution_pct)}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* DRILL-DOWN: PRODUCT */}
      {!loading && !error && currentDrill?.level === 'product' && drillData && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 md:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-6">
            <StatCard
              label="Revenue"
              value={formatINR(drillData.product?.revenue ?? 0)}
              growth={drillData.product?.growth_pct}
              accent={BRAND_COLORS.electricBlue}
            />
            <StatCard
              label="Units Sold"
              value={formatNumber(drillData.product?.units_sold ?? 0)}
              accent={BRAND_COLORS.emerald}
            />
            <StatCard
              label="Orders"
              value={formatNumber(drillData.product?.orders ?? 0)}
              accent={BRAND_COLORS.cyan}
            />
            <StatCard
              label="Catalog Price"
              value={formatINR(drillData.product?.catalog_price ?? 0)}
              accent={BRAND_COLORS.violet}
            />
            <StatCard
              label="Avg Unit Price"
              value={formatINR(drillData.product?.avg_unit_price ?? 0, { alwaysDecimals: true })}
              accent={BRAND_COLORS.amber}
            />
            <StatCard
              label="Scope Share"
              value={formatPercent(drillData.product?.contribution_pct ?? 0)}
              accent={BRAND_COLORS.orange}
            />
          </div>

          <Card>
            <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {drillData.product?.product_name} Sales Trend ({granularity})
            </h3>
            <div ref={drillSeriesRef} className="w-full min-w-0">
              <ResponsiveContainer width="100%" height={300}>
                <AreaChart data={drillData.time_series || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
                  <XAxis dataKey="label" tick={{ fill: chartTheme.tickFill, fontSize: 11 }} />
                  <YAxis tickFormatter={formatCompactINR} tick={{ fill: chartTheme.tickFill, fontSize: 11 }} />
                  <Tooltip content={<SeriesTooltip theme={chartTheme} />} />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke={BRAND_COLORS.cyan}
                    fill={BRAND_COLORS.cyan}
                    fillOpacity={0.18}
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card>
            <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
              Store Breakdown
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#2e3446]">
                    <th className="px-3 py-2 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Store</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Revenue</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Units Sold</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Orders</th>
                  </tr>
                </thead>
                <tbody>
                  {(drillData.store_breakdown || []).map((sb) => (
                    <tr
                      key={sb.store_id}
                      className="border-b border-slate-100 dark:border-[#2e3446]/50"
                    >
                      <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                        {sb.store_name}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatINR(sb.revenue)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                        {formatNumber(sb.units_sold)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                        {formatNumber(sb.orders)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* OVERVIEW MODE */}
      {!loading && !error && !currentDrill && (!overviewData || kpis.total_orders === 0) && (
        <EmptyState
          icon={LayersIcon}
          title="No analytics data found"
          description="No sales transactions match the selected date range or store filter."
        />
      )}

      {!loading && !error && !currentDrill && overviewData && kpis.total_orders > 0 && (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 md:grid-cols-4 2xl:grid-cols-4">
            <StatCard
              label="Total Revenue"
              value={formatINR(kpis.total_revenue)}
              growth={kpis.revenue_growth_pct}
              accent={BRAND_COLORS.electricBlue}
            />
            <StatCard
              label="Avg Daily Rev"
              value={formatINR(kpis.average_daily_revenue, { alwaysDecimals: true })}
              sub={`${kpis.active_days} active days`}
              accent={BRAND_COLORS.violet}
            />
            <StatCard
              label="Avg Order Value"
              value={formatINR(kpis.average_order_value, { alwaysDecimals: true })}
              accent={BRAND_COLORS.cyan}
            />
            <StatCard
              label="Units / Order"
              value={kpis.units_per_transaction}
              accent={BRAND_COLORS.emerald}
            />
            <StatCard
              label="Total Orders"
              value={formatNumber(kpis.total_orders)}
              accent={BRAND_COLORS.amber}
            />
            <StatCard
              label="Total Units"
              value={formatNumber(kpis.total_units)}
              accent={BRAND_COLORS.orange}
            />
            <StatCard
              label="Best Day"
              value={kpis.best_day ? formatINR(kpis.best_day.revenue) : 'N/A'}
              sub={kpis.best_day ? formatShortDate(kpis.best_day.date, { includeYear: true }) : ''}
              accent={BRAND_COLORS.emerald}
            />
            <StatCard
              label="Lowest Day"
              value={kpis.lowest_day ? formatINR(kpis.lowest_day.revenue) : 'N/A'}
              sub={kpis.lowest_day ? formatShortDate(kpis.lowest_day.date, { includeYear: true }) : ''}
              accent={BRAND_COLORS.coral}
            />
          </div>

          {/* Data Insights */}
          {Array.isArray(overviewData.insights) && overviewData.insights.length > 0 && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {overviewData.insights.map((ins) => {
                const icon =
                  ins.type === 'positive' ? (
                    <TrendingUpIcon className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  ) : ins.type === 'warning' ? (
                    <TrendingDownIcon className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  ) : (
                    <CheckCircleIcon className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  );
                return (
                  <Card key={ins.id} padding="p-4" className="flex items-start gap-3">
                    <div className="mt-0.5 shrink-0">{icon}</div>
                    <div>
                      <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {ins.title}
                      </h4>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                        {ins.detail}
                      </p>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}

          {/* Time Series & Day-of-Week */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                Revenue Trend ({granularity})
              </h3>
              <div ref={timeSeriesRef} className="w-full min-w-0">
                <ResponsiveContainer width="100%" height={320}>
                  <AreaChart data={overviewData.time_series || []}>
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
                    <Tooltip content={<SeriesTooltip theme={chartTheme} />} />
                    <Area
                      type="monotone"
                      dataKey="revenue"
                      stroke={BRAND_COLORS.electricBlue}
                      fill={BRAND_COLORS.electricBlue}
                      fillOpacity={0.16}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Day-of-Week Performance
                </h3>
              </div>
              <div ref={weekdayRef} className="w-full min-w-0">
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={overviewData.day_of_week || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
                    <XAxis dataKey="short" tick={{ fill: chartTheme.tickFill, fontSize: 11 }} />
                    <YAxis tickFormatter={formatCompactINR} tick={{ fill: chartTheme.tickFill, fontSize: 11 }} />
                    <Tooltip content={<SeriesTooltip theme={chartTheme} />} />
                    <Bar dataKey="revenue" radius={[4, 4, 0, 0]}>
                      {(overviewData.day_of_week || []).map((entry) => (
                        <Cell
                          key={entry.weekday}
                          fill={entry.is_weekend ? BRAND_COLORS.violet : BRAND_COLORS.electricBlue}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-xs dark:border-[#2e3446]">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Weekday Avg/Day</span>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    {formatINR(wv.weekday_avg_daily ?? 0)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Weekend Avg/Day</span>
                  <p className="font-semibold text-violet-600 dark:text-violet-400">
                    {formatINR(wv.weekend_avg_daily ?? 0)}
                  </p>
                </div>
              </div>
            </Card>
          </div>

          {/* Category Analytics (Clickable for Drill-Down) */}
          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Category Performance
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Click any category row to drill down into its products and trend.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#2e3446]">
                    <th className="px-3 py-2 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Category</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Revenue</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Orders</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Units</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">ATV</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Share</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Growth</th>
                    <th className="px-3 py-2 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Top Product</th>
                  </tr>
                </thead>
                <tbody>
                  {(overviewData.categories || []).map((cat, idx) => (
                    <tr
                      key={cat.category}
                      onClick={() => openCategoryDrilldown(cat.category)}
                      className="cursor-pointer border-b border-slate-100 transition-colors hover:bg-blue-50/60 dark:border-[#2e3446]/50 dark:hover:bg-blue-500/10"
                    >
                      <td className="px-3 py-2.5 font-medium text-blue-600 dark:text-blue-400">
                        <span
                          className="mr-2 inline-block h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: VIBRANT_PALETTE[idx % VIBRANT_PALETTE.length] }}
                        />
                        {cat.category}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatINR(cat.revenue)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300">
                        {formatNumber(cat.order_count)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300">
                        {formatNumber(cat.units_sold)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300">
                        {formatINR(cat.atv, { alwaysDecimals: true })}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        <Badge variant="primary">{formatPercent(cat.revenue_contribution_pct)}</Badge>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        <GrowthText value={cat.growth_pct} />
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                        {cat.top_product ? cat.top_product.product_name : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Product Analytics (Top vs Lowest, Clickable for Drill-Down) */}
          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Product Analytics
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Click any product to open detailed product drill-down.
                </p>
              </div>
              <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-[#2e3446] dark:bg-[#222634]">
                <button
                  type="button"
                  onClick={() => setProductTab('top')}
                  className={`cursor-pointer rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                    productTab === 'top'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  Top Performing ({overviewData.top_products?.length || 0})
                </button>
                <button
                  type="button"
                  onClick={() => setProductTab('lowest')}
                  className={`cursor-pointer rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                    productTab === 'lowest'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  Lowest Performing ({overviewData.lowest_products?.length || 0})
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#2e3446]">
                    <th className="px-3 py-2 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Rank</th>
                    <th className="px-3 py-2 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Product</th>
                    <th className="px-3 py-2 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Category</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Revenue</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Units</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Orders</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Share</th>
                  </tr>
                </thead>
                <tbody>
                  {productRows.map((p) => (
                    <tr
                      key={p.product_id}
                      onClick={() => openProductDrilldown(p.product_id, p.product_name, p.category)}
                      className="cursor-pointer border-b border-slate-100 transition-colors hover:bg-blue-50/60 dark:border-[#2e3446]/50 dark:hover:bg-blue-500/10"
                    >
                      <td className="px-3 py-2 text-xs font-semibold text-slate-500">{p.rank}</td>
                      <td className="px-3 py-2 font-medium text-blue-600 dark:text-blue-400">
                        {p.product_name}
                      </td>
                      <td className="px-3 py-2 text-slate-600 dark:text-slate-300">{p.category}</td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatINR(p.revenue)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                        {formatNumber(p.units_sold)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                        {formatNumber(p.order_count)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        <Badge variant="cyan">{formatPercent(p.revenue_contribution_pct)}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
