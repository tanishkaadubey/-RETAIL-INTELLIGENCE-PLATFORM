import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getExecutiveReport } from '../api/alertsService';
import { extractApiError } from '../api/client';
import ExportMenu from '../components/common/ExportMenu';
import {
  CalendarIcon,
  FileTextIcon,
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

const REPORT_TYPES = [
  { value: 'sales_summary', label: 'Sales Summary' },
  { value: 'store_performance', label: 'Store Performance' },
  { value: 'product_performance', label: 'Product Performance' },
  { value: 'category_performance', label: 'Category Performance' },
  { value: 'monthly_performance', label: 'Monthly Performance' },
];

function isAbortError(error) {
  return error?.name === 'CanceledError' || error?.code === 'ERR_CANCELED';
}

function growthIndicator(value) {
  if (value == null) {
    return <span className="text-xs font-medium text-slate-400 dark:text-slate-500">N/A</span>;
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
      {positive ? '▲' : neutral ? '—' : '▼'} {Math.abs(value).toFixed(1)}%
    </span>
  );
}

export default function ReportsPage() {
  const user = useAuthStore((state) => state.user);
  const selectedStoreId = useAuthStore((state) => state.selectedStoreId);
  const chartTheme = useChartTheme();
  const isAdmin = isAdminUser(user);

  const [dateRangeKey, setDateRangeKey] = useState('30d');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [storeFilter, setStoreFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [productFilter, setProductFilter] = useState('');
  const [reportType, setReportType] = useState('sales_summary');

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [exportStatus, setExportStatus] = useState(null);

  const abortRef = useRef(null);
  const trendChartRef = useRef(null);

  const effectiveStoreId = isAdmin
    ? storeFilter || (selectedStoreId != null ? String(selectedStoreId) : '')
    : user?.store_id != null
      ? String(user.store_id)
      : '';

  const fetchReport = useCallback(async () => {
    if (dateRangeKey === 'custom' && (!customStart || !customEnd)) return;
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const dateParams = getAdvancedDateRangeParams(dateRangeKey, customStart, customEnd);
      const res = await getExecutiveReport(
        {
          ...dateParams,
          store_id: effectiveStoreId,
          category: categoryFilter,
          product_id: productFilter,
          report_type: reportType,
        },
        { signal: controller.signal }
      );
      setData(res);
    } catch (err) {
      if (isAbortError(err)) return;
      setError(extractApiError(err, 'Failed to load executive report data.'));
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }, [
    dateRangeKey,
    customStart,
    customEnd,
    effectiveStoreId,
    categoryFilter,
    productFilter,
    reportType,
  ]);

  useEffect(() => {
    fetchReport();
    return () => abortRef.current?.abort();
  }, [fetchReport]);

  const kpis = data?.executive_kpis || {};
  const stores = data?.stores || [];
  const categories = data?.available_categories || [];
  const products = data?.available_products || [];
  const storeContribution = useMemo(() => data?.store_contribution || [], [data]);
  const categoryPerf = useMemo(() => data?.category_performance || [], [data]);
  const topProducts = useMemo(() => data?.top_products || [], [data]);
  const lowestProducts = useMemo(() => data?.lowest_products || [], [data]);
  const productPerf = useMemo(() => data?.product_performance || [], [data]);
  const salesTrend = useMemo(() => data?.sales_trend || [], [data]);
  const monthlyPerf = useMemo(() => data?.monthly_performance || [], [data]);
  const insights = useMemo(() => data?.insights || [], [data]);

  const scopeLabel = useMemo(() => {
    if (!effectiveStoreId) return isAdmin ? 'all_stores' : user?.store_name || 'store';
    const found = stores.find((s) => String(s.id) === String(effectiveStoreId));
    return found?.name || 'store';
  }, [effectiveStoreId, isAdmin, stores, user?.store_name]);

  const activeExportConfig = useMemo(() => {
    if (reportType === 'store_performance') {
      return {
        title: 'Store Performance Report',
        columns: [
          { key: 'rank', label: 'Rank' },
          { key: 'store_name', label: 'Store' },
          { key: 'revenue', label: 'Revenue (INR)' },
          { key: 'orders', label: 'Orders' },
          { key: 'atv', label: 'ATV (INR)' },
          { key: 'units_sold', label: 'Units Sold' },
          { key: 'revenue_contribution_pct', label: 'Contribution (%)' },
          { key: 'revenue_growth_pct', label: 'Growth (%)' },
        ],
        rows: storeContribution,
      };
    }
    if (reportType === 'category_performance') {
      return {
        title: 'Category Performance Report',
        columns: [
          { key: 'category', label: 'Category' },
          { key: 'revenue', label: 'Revenue (INR)' },
          { key: 'units_sold', label: 'Units Sold' },
          { key: 'order_count', label: 'Orders' },
          { key: 'atv', label: 'ATV (INR)' },
          { key: 'revenue_contribution_pct', label: 'Contribution (%)' },
          { key: 'growth_pct', label: 'Growth (%)' },
        ],
        rows: categoryPerf,
      };
    }
    if (reportType === 'monthly_performance') {
      return {
        title: 'Monthly Performance Report',
        columns: [
          { key: 'label', label: 'Month' },
          { key: 'revenue', label: 'Revenue (INR)' },
          { key: 'orders', label: 'Orders' },
          { key: 'units_sold', label: 'Units Sold' },
          { key: 'atv', label: 'ATV (INR)' },
          { key: 'mom_growth_pct', label: 'MoM Growth (%)' },
        ],
        rows: monthlyPerf,
      };
    }
    if (reportType === 'product_performance') {
      return {
        title: 'Product Performance Report',
        columns: [
          { key: 'rank', label: 'Rank' },
          { key: 'product_name', label: 'Product' },
          { key: 'category', label: 'Category' },
          { key: 'revenue', label: 'Revenue (INR)' },
          { key: 'units_sold', label: 'Units Sold' },
          { key: 'order_count', label: 'Orders' },
          { key: 'atv', label: 'ATV (INR)' },
          { key: 'revenue_contribution_pct', label: 'Contribution (%)' },
        ],
        rows: productPerf,
      };
    }
    return {
      title: 'Executive Sales Summary',
      columns: [
        { key: 'rank', label: 'Rank' },
        { key: 'store_name', label: 'Store' },
        { key: 'revenue', label: 'Revenue (INR)' },
        { key: 'orders', label: 'Orders' },
        { key: 'atv', label: 'ATV (INR)' },
        { key: 'units_sold', label: 'Units Sold' },
        { key: 'revenue_contribution_pct', label: 'Contribution (%)' },
        { key: 'revenue_growth_pct', label: 'Growth (%)' },
      ],
      rows: storeContribution,
    };
  }, [reportType, storeContribution, categoryPerf, monthlyPerf, productPerf]);

  const handleExportCsv = () => {
    const filename = buildExportFilename(`report_${reportType}`, scopeLabel, 'csv');
    return exportToCsv({
      filename,
      columns: activeExportConfig.columns,
      rows: activeExportConfig.rows,
    });
  };

  const handleExportExcel = () => {
    const filename = buildExportFilename(`report_${reportType}`, scopeLabel, 'xlsx');
    return exportToExcel({
      filename,
      sheets: [
        {
          name: 'Executive KPIs',
          columns: [
            { key: 'metric', label: 'Metric' },
            { key: 'value', label: 'Value' },
          ],
          rows: [
            { metric: 'Total Revenue', value: kpis.total_revenue ?? 0 },
            { metric: 'Total Orders', value: kpis.total_orders ?? 0 },
            { metric: 'Average Transaction Value', value: kpis.average_transaction_value ?? 0 },
            { metric: 'Units Sold', value: kpis.units_sold ?? 0 },
            { metric: 'Revenue Growth (%)', value: kpis.revenue_growth_pct ?? 'N/A' },
            { metric: 'Order Growth (%)', value: kpis.orders_growth_pct ?? 'N/A' },
          ],
        },
        {
          name: 'Store Performance',
          columns: [
            { key: 'rank', label: 'Rank' },
            { key: 'store_name', label: 'Store' },
            { key: 'revenue', label: 'Revenue' },
            { key: 'orders', label: 'Orders' },
            { key: 'atv', label: 'ATV' },
            { key: 'units_sold', label: 'Units Sold' },
            { key: 'revenue_contribution_pct', label: 'Contribution %' },
          ],
          rows: storeContribution,
        },
        {
          name: 'Category Performance',
          columns: [
            { key: 'category', label: 'Category' },
            { key: 'revenue', label: 'Revenue' },
            { key: 'units_sold', label: 'Units Sold' },
            { key: 'order_count', label: 'Orders' },
            { key: 'revenue_contribution_pct', label: 'Contribution %' },
          ],
          rows: categoryPerf,
        },
        {
          name: 'Product Performance',
          columns: [
            { key: 'rank', label: 'Rank' },
            { key: 'product_name', label: 'Product' },
            { key: 'category', label: 'Category' },
            { key: 'revenue', label: 'Revenue' },
            { key: 'units_sold', label: 'Units Sold' },
            { key: 'order_count', label: 'Orders' },
          ],
          rows: productPerf,
        },
        {
          name: 'Monthly Performance',
          columns: [
            { key: 'label', label: 'Month' },
            { key: 'revenue', label: 'Revenue' },
            { key: 'orders', label: 'Orders' },
            { key: 'units_sold', label: 'Units Sold' },
            { key: 'mom_growth_pct', label: 'MoM Growth %' },
          ],
          rows: monthlyPerf,
        },
      ],
    });
  };

  const handleExportPdf = async () => {
    const filename = buildExportFilename(`report_${reportType}`, scopeLabel, 'pdf');
    return exportToPdf({
      filename,
      title: activeExportConfig.title,
      subtitle: `Scope: ${scopeLabel.replace(/_/g, ' ')} | Generated ${getExportDateStamp()}`,
      kpis: [
        { label: 'Total Revenue', value: formatINR(kpis.total_revenue) },
        { label: 'Total Orders', value: formatNumber(kpis.total_orders) },
        { label: 'Avg Transaction Value', value: formatINR(kpis.average_transaction_value) },
        { label: 'Units Sold', value: formatNumber(kpis.units_sold) },
      ],
      charts: trendChartRef.current
        ? [{ title: 'Sales Revenue Trend', element: trendChartRef.current }]
        : [],
      table: {
        title: activeExportConfig.title,
        columns: activeExportConfig.columns,
        rows: activeExportConfig.rows,
      },
    });
  };

  const handlePrint = () => {
    triggerPrintReport();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Executive Reports & Report Builder"
        description="Generate executive summaries and custom filtered business reports from real PostgreSQL sales data."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge variant={isAdmin ? 'primary' : 'neutral'}>
              {formatRoleLabel(user?.role)}
            </Badge>
            <ExportMenu
              disabled={loading || !data}
              onExportExcel={handleExportExcel}
              onExportCsv={handleExportCsv}
              onExportPdf={handleExportPdf}
              onPrint={handlePrint}
              onStatus={setExportStatus}
            />
            <Button variant="secondary" size="sm" onClick={fetchReport} disabled={loading}>
              <RefreshIcon className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        }
      />

      {exportStatus && (
        <Alert
          type={exportStatus.type}
          message={exportStatus.message}
          onClose={() => setExportStatus(null)}
        />
      )}

      {error && <Alert type="error" message={error} onClose={() => setError(null)} />}

      {/* Custom Report Builder Filters */}
      <Card title="Custom Report Builder" subtitle="Filter scope, report type, and export format">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Report Type
            </label>
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-800 focus:border-blue-500 focus:outline-none dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
            >
              {REPORT_TYPES.map((rt) => (
                <option key={rt.value} value={rt.value}>
                  {rt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400">
              <CalendarIcon className="h-3.5 w-3.5" /> Date Range
            </label>
            <select
              value={dateRangeKey}
              onChange={(e) => setDateRangeKey(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-800 focus:border-blue-500 focus:outline-none dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
            >
              {ADVANCED_DATE_RANGE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {isAdmin && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Store Scope
              </label>
              <select
                value={storeFilter}
                onChange={(e) => setStoreFilter(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-800 focus:border-blue-500 focus:outline-none dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
              >
                <option value="">All Stores (or Header Scope)</option>
                {stores.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Category
            </label>
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setProductFilter('');
              }}
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-800 focus:border-blue-500 focus:outline-none dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
            >
              <option value="">All Categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Product
            </label>
            <select
              value={productFilter}
              onChange={(e) => setProductFilter(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-800 focus:border-blue-500 focus:outline-none dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
            >
              <option value="">All Products</option>
              {products.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {dateRangeKey === 'custom' && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Start Date
              </label>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-800 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                End Date
              </label>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-800 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
              />
            </div>
          </div>
        )}
      </Card>

      {loading && !data ? (
        <div className="flex min-h-[320px] items-center justify-center rounded-2xl border border-slate-200/80 bg-white dark:border-[#2e3446] dark:bg-[#1a1d27]">
          <div className="flex flex-col items-center gap-3">
            <Spinner size="lg" className="text-blue-600" />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Compiling executive report from PostgreSQL…
            </p>
          </div>
        </div>
      ) : !data || (kpis.total_orders === 0 && storeContribution.length === 0) ? (
        <EmptyState
          icon={FileTextIcon}
          title="No report data for the selected filters"
          description="Try broadening your date range, category, or store filters to view executive metrics."
        />
      ) : (
        <>
          {/* Executive KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-[#2e3446] dark:bg-[#1a1d27] sm:p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Total Revenue
              </p>
              <p className="mt-2 truncate text-xl font-bold text-slate-900 dark:text-slate-50 sm:text-2xl">
                {formatINR(kpis.total_revenue)}
              </p>
              <div className="mt-2 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>vs previous period:</span>
                {growthIndicator(kpis.revenue_growth_pct)}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-[#2e3446] dark:bg-[#1a1d27] sm:p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Total Orders
              </p>
              <p className="mt-2 truncate text-xl font-bold text-slate-900 dark:text-slate-50 sm:text-2xl">
                {formatNumber(kpis.total_orders)}
              </p>
              <div className="mt-2 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>vs previous period:</span>
                {growthIndicator(kpis.orders_growth_pct)}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-[#2e3446] dark:bg-[#1a1d27] sm:p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Average Transaction Value
              </p>
              <p className="mt-2 truncate text-xl font-bold text-slate-900 dark:text-slate-50 sm:text-2xl">
                {formatINR(kpis.average_transaction_value)}
              </p>
              <div className="mt-2 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>Revenue / Orders</span>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-[#2e3446] dark:bg-[#1a1d27] sm:p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Units Sold
              </p>
              <p className="mt-2 truncate text-xl font-bold text-slate-900 dark:text-slate-50 sm:text-2xl">
                {formatNumber(kpis.units_sold)}
              </p>
              <div className="mt-2 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>Total quantity sold</span>
              </div>
            </div>
          </div>

          {/* Charts Row: Sales Trend + Store Contribution */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card
              title="Sales Revenue Trend"
              subtitle="Daily revenue across the selected reporting period"
              className="lg:col-span-2"
            >
              <div ref={trendChartRef} className="h-64 w-full min-w-0 sm:h-72">
                {salesTrend.length === 0 ? (
                  <EmptyState title="No trend points" description="No daily sales recorded in range." />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={salesTrend} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="reportRevGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={BRAND_COLORS.blue} stopOpacity={0.3} />
                          <stop offset="95%" stopColor={BRAND_COLORS.blue} stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridColor} />
                      <XAxis
                        dataKey="period"
                        tickFormatter={formatShortDate}
                        tick={{ fill: chartTheme.textColor, fontSize: 11 }}
                        stroke={chartTheme.axisColor}
                      />
                      <YAxis
                        tickFormatter={formatCompactINR}
                        tick={{ fill: chartTheme.textColor, fontSize: 11 }}
                        stroke={chartTheme.axisColor}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: chartTheme.tooltipBg,
                          borderColor: chartTheme.tooltipBorder,
                          color: chartTheme.tooltipText,
                          borderRadius: '10px',
                        }}
                        formatter={(val) => [formatINR(val), 'Revenue']}
                        labelFormatter={formatShortDate}
                      />
                      <Area
                        type="monotone"
                        dataKey="revenue"
                        stroke={BRAND_COLORS.blue}
                        strokeWidth={2.5}
                        fill="url(#reportRevGrad)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </Card>

            <Card title="Store Contribution" subtitle="Share of revenue by store">
              <div className="h-64 w-full min-w-0 sm:h-72">
                {storeContribution.length === 0 ? (
                  <EmptyState title="No store data" description="No store revenue in range." />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={storeContribution}
                        dataKey="revenue"
                        nameKey="store_name"
                        cx="50%"
                        cy="50%"
                        innerRadius={54}
                        outerRadius={88}
                        paddingAngle={3}
                      >
                        {storeContribution.map((entry, idx) => (
                          <Cell
                            key={entry.store_id}
                            fill={VIBRANT_PALETTE[idx % VIBRANT_PALETTE.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: chartTheme.tooltipBg,
                          borderColor: chartTheme.tooltipBorder,
                          color: chartTheme.tooltipText,
                          borderRadius: '10px',
                        }}
                        formatter={(val) => formatINR(val)}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
              <div className="mt-2 space-y-1.5">
                {storeContribution.map((s, idx) => (
                  <div key={s.store_id} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: VIBRANT_PALETTE[idx % VIBRANT_PALETTE.length] }}
                      />
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {s.store_name}
                      </span>
                    </div>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {s.revenue_contribution_pct?.toFixed(1)}%
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* Monthly Performance Chart & Table */}
          <Card title="Monthly Performance" subtitle="Monthly revenue, orders, and month-over-month growth">
            {monthlyPerf.length === 0 ? (
              <EmptyState title="No monthly data" description="No monthly records found for filters." />
            ) : (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="h-64 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={monthlyPerf}>
                      <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridColor} />
                      <XAxis dataKey="label" tick={{ fill: chartTheme.textColor, fontSize: 11 }} />
                      <YAxis
                        tickFormatter={formatCompactINR}
                        tick={{ fill: chartTheme.textColor, fontSize: 11 }}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: chartTheme.tooltipBg,
                          borderColor: chartTheme.tooltipBorder,
                          color: chartTheme.tooltipText,
                          borderRadius: '10px',
                        }}
                        formatter={(val) => [formatINR(val), 'Revenue']}
                      />
                      <Bar dataKey="revenue" fill={BRAND_COLORS.teal} radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-sm dark:divide-[#2e3446]">
                    <thead>
                      <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        <th className="py-2 pr-3">Month</th>
                        <th className="py-2 pr-3 text-right">Revenue</th>
                        <th className="py-2 pr-3 text-right">Orders</th>
                        <th className="py-2 pr-3 text-right">Units</th>
                        <th className="py-2 text-right">MoM</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[#252a38]">
                      {monthlyPerf.map((m) => (
                        <tr key={m.month}>
                          <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100">
                            {m.label}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-semibold text-slate-900 dark:text-slate-100">
                            {formatINR(m.revenue)}
                          </td>
                          <td className="py-2.5 pr-3 text-right text-slate-600 dark:text-slate-300">
                            {formatNumber(m.orders)}
                          </td>
                          <td className="py-2.5 pr-3 text-right text-slate-600 dark:text-slate-300">
                            {formatNumber(m.units_sold)}
                          </td>
                          <td className="py-2.5 text-right">{growthIndicator(m.mom_growth_pct)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </Card>

          {/* Top & Lowest Products + Category Performance */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card title="Top-Performing Products" subtitle="Highest revenue products in selected scope">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-sm dark:divide-[#2e3446]">
                  <thead>
                    <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-3">Product</th>
                      <th className="py-2 pr-3">Category</th>
                      <th className="py-2 pr-3 text-right">Units</th>
                      <th className="py-2 text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#252a38]">
                    {topProducts.slice(0, 8).map((p) => (
                      <tr key={p.product_id}>
                        <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100">
                          {p.product_name}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-500 dark:text-slate-400">
                          {p.category}
                        </td>
                        <td className="py-2.5 pr-3 text-right text-slate-600 dark:text-slate-300">
                          {formatNumber(p.units_sold)}
                        </td>
                        <td className="py-2.5 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                          {formatINR(p.revenue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card title="Lowest-Performing Products" subtitle="Products with lowest revenue in selected scope">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-sm dark:divide-[#2e3446]">
                  <thead>
                    <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-3">Product</th>
                      <th className="py-2 pr-3">Category</th>
                      <th className="py-2 pr-3 text-right">Units</th>
                      <th className="py-2 text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#252a38]">
                    {lowestProducts.slice(0, 8).map((p) => (
                      <tr key={p.product_id}>
                        <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100">
                          {p.product_name}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-500 dark:text-slate-400">
                          {p.category}
                        </td>
                        <td className="py-2.5 pr-3 text-right text-slate-600 dark:text-slate-300">
                          {formatNumber(p.units_sold)}
                        </td>
                        <td className="py-2.5 text-right font-semibold text-rose-600 dark:text-rose-400">
                          {formatINR(p.revenue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          {/* Category Performance Table */}
          <Card title="Category Performance" subtitle="Revenue, volume, contribution, and growth by category">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm dark:divide-[#2e3446]">
                <thead>
                  <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-4">Category</th>
                    <th className="py-2.5 pr-4 text-right">Revenue</th>
                    <th className="py-2.5 pr-4 text-right">Orders</th>
                    <th className="py-2.5 pr-4 text-right">Units</th>
                    <th className="py-2.5 pr-4 text-right">ATV</th>
                    <th className="py-2.5 pr-4 text-right">Contribution</th>
                    <th className="py-2.5 text-right">Growth</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#252a38]">
                  {categoryPerf.map((c) => (
                    <tr key={c.category}>
                      <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-slate-100">
                        {c.category}
                      </td>
                      <td className="py-2.5 pr-4 text-right font-semibold text-slate-900 dark:text-slate-100">
                        {formatINR(c.revenue)}
                      </td>
                      <td className="py-2.5 pr-4 text-right text-slate-600 dark:text-slate-300">
                        {formatNumber(c.order_count)}
                      </td>
                      <td className="py-2.5 pr-4 text-right text-slate-600 dark:text-slate-300">
                        {formatNumber(c.units_sold)}
                      </td>
                      <td className="py-2.5 pr-4 text-right text-slate-600 dark:text-slate-300">
                        {formatINR(c.atv)}
                      </td>
                      <td className="py-2.5 pr-4 text-right text-slate-600 dark:text-slate-300">
                        {c.revenue_contribution_pct?.toFixed(1)}%
                      </td>
                      <td className="py-2.5 text-right">{growthIndicator(c.growth_pct)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Key Executive Insights */}
          {insights.length > 0 && (
            <Card title="Executive Insights" subtitle="Automated observations from real sales metrics">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {insights.map((ins, i) => (
                  <div
                    key={`${ins.type || 'insight'}-${i}`}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-[#2e3446] dark:bg-[#222634]"
                  >
                    <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                      {ins.title || 'Observation'}
                    </p>
                    <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">{ins.detail}</p>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
