import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { extractApiError } from '../api/client';
import {
  getDailySales,
  getDashboardSummary,
  getTopCategories,
  getTopProducts,
} from '../api/dashboardService';
import ExportMenu from '../components/common/ExportMenu';
import { CalendarIcon, LockIcon, RefreshIcon } from '../components/common/Icons';
import { Alert, Badge, Button, PageHeader } from '../components/common/UI';
import CategoryDonutChart from '../components/dashboard/CategoryDonutChart';
import DailySalesChart from '../components/dashboard/DailySalesChart';
import KpiCards from '../components/dashboard/KpiCards';
import StoreComparisonSection from '../components/dashboard/StoreComparisonSection';
import TopProductsChart from '../components/dashboard/TopProductsChart';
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
  DATE_RANGE_OPTIONS,
  formatINR,
  formatNumber,
  formatShortDate,
  getDateRangeParams,
} from '../utils/formatters';
import { formatRoleLabel, isAdminUser } from '../utils/roleUtils';

const INITIAL_SECTION_STATE = {
  data: null,
  loading: true,
  error: null,
};

function isAbortError(error) {
  return error?.name === 'CanceledError' || error?.code === 'ERR_CANCELED';
}

export default function DashboardPage() {
  const user = useAuthStore((state) => state.user);
  const stores = useAuthStore((state) => state.stores);
  const selectedStoreId = useAuthStore((state) => state.selectedStoreId);
  const storesLoading = useAuthStore((state) => state.storesLoading);
  const storesError = useAuthStore((state) => state.storesError);
  const setSelectedStoreId = useAuthStore((state) => state.setSelectedStoreId);
  const refreshStores = useAuthStore((state) => state.refreshStores);

  const [datePreset, setDatePreset] = useState('all');
  const [exportStatus, setExportStatus] = useState(null);

  const dailyChartRef = useRef(null);
  const productsChartRef = useRef(null);
  const categoriesChartRef = useRef(null);
  const comparisonChartRef = useRef(null);

  const [summaryState, setSummaryState] = useState(INITIAL_SECTION_STATE);
  const [dailyState, setDailyState] = useState(INITIAL_SECTION_STATE);
  const [productsState, setProductsState] = useState(INITIAL_SECTION_STATE);
  const [categoriesState, setCategoriesState] = useState(INITIAL_SECTION_STATE);
  const [comparisonState, setComparisonState] = useState({
    data: [],
    loading: false,
    error: null,
  });

  const isAdmin = isAdminUser(user);
  const roleLabel = formatRoleLabel(user?.role);

  const activeStore = useMemo(() => {
    if (isAdmin) {
      return stores.find((store) => store.id === selectedStoreId) || null;
    }
    return (
      stores.find((store) => store.id === user?.store_id) || stores[0] || null
    );
  }, [isAdmin, stores, selectedStoreId, user?.store_id]);

  const activeScopeLabel = isAdmin
    ? activeStore
      ? activeStore.name
      : 'All Stores'
    : activeStore?.name || user?.store_name || 'No Store Assigned';

  const dateRange = useMemo(() => getDateRangeParams(datePreset), [datePreset]);

  const queryFilters = useMemo(
    () => ({
      storeId: isAdmin ? selectedStoreId : (user?.store_id ?? undefined),
      startDate: dateRange.start_date,
      endDate: dateRange.end_date,
    }),
    [isAdmin, selectedStoreId, user?.store_id, dateRange]
  );

  const runSectionFetch = useCallback(
    async (fetcher, setState, signal) => {
      setState((prev) => ({ ...prev, loading: true, error: null }));
      try {
        const result = await fetcher(queryFilters, { signal });
        if (signal?.aborted) return;
        setState({ data: result, loading: false, error: null });
      } catch (error) {
        if (isAbortError(error) || signal?.aborted) return;
        setState((prev) => ({
          ...prev,
          loading: false,
          error: extractApiError(error, 'Failed to load analytics data.'),
        }));
      }
    },
    [queryFilters]
  );

  const fetchAllAnalytics = useCallback(
    (signal) => {
      runSectionFetch(getDashboardSummary, setSummaryState, signal);
      runSectionFetch(getDailySales, setDailyState, signal);
      runSectionFetch(getTopProducts, setProductsState, signal);
      runSectionFetch(getTopCategories, setCategoriesState, signal);
    },
    [runSectionFetch]
  );

  useEffect(() => {
    if (!user) return undefined;
    const controller = new AbortController();
    fetchAllAnalytics(controller.signal);
    return () => controller.abort();
  }, [user, fetchAllAnalytics]);

  const fetchStoreComparison = useCallback(
    async (signal) => {
      if (!isAdmin) return;
      if (storesLoading && stores.length === 0) {
        setComparisonState((prev) => ({ ...prev, loading: true, error: null }));
        return;
      }
      if (storesError && stores.length === 0) {
        setComparisonState({
          data: [],
          loading: false,
          error: storesError,
        });
        return;
      }
      if (stores.length === 0) {
        setComparisonState({ data: [], loading: false, error: null });
        return;
      }

      setComparisonState((prev) => ({ ...prev, loading: true, error: null }));
      try {
        const summaries = await Promise.all(
          stores.map(async (store) => {
            const summary = await getDashboardSummary(
              {
                storeId: store.id,
                startDate: dateRange.start_date,
                endDate: dateRange.end_date,
              },
              { signal }
            );
            return {
              storeId: store.id,
              storeName: store.name,
              location: [store.location, store.region]
                .filter(Boolean)
                .join(' · '),
              ...summary,
            };
          })
        );
        if (signal?.aborted) return;
        setComparisonState({ data: summaries, loading: false, error: null });
      } catch (error) {
        if (isAbortError(error) || signal?.aborted) return;
        setComparisonState((prev) => ({
          ...prev,
          loading: false,
          error: extractApiError(
            error,
            'Failed to load per-store comparison metrics.'
          ),
        }));
      }
    },
    [isAdmin, stores, storesLoading, storesError, dateRange]
  );

  useEffect(() => {
    if (!user || !isAdmin) return undefined;
    const controller = new AbortController();
    fetchStoreComparison(controller.signal);
    return () => controller.abort();
  }, [user, isAdmin, fetchStoreComparison]);

  const handleRefreshAll = () => {
    fetchAllAnalytics();
    if (isAdmin) {
      if (storesError) {
        refreshStores();
      } else {
        fetchStoreComparison();
      }
    }
  };

  const anyLoading =
    summaryState.loading ||
    dailyState.loading ||
    productsState.loading ||
    categoriesState.loading ||
    (isAdmin && comparisonState.loading);

  const dateWindowLabel =
    dateRange.start_date && dateRange.end_date
      ? `${formatShortDate(dateRange.start_date, { includeYear: true })} – ${formatShortDate(dateRange.end_date, { includeYear: true })}`
      : 'All recorded dates';

  const hasExportableData =
    Boolean(summaryState.data) ||
    (Array.isArray(dailyState.data) && dailyState.data.length > 0) ||
    (Array.isArray(productsState.data) && productsState.data.length > 0) ||
    (Array.isArray(categoriesState.data) && categoriesState.data.length > 0);

  const handleExportExcel = () => {
    const summary = summaryState.data || {};
    const sheets = [
      {
        name: 'Summary KPIs',
        columns: [
          { key: 'metric', label: 'Metric' },
          { key: 'value', label: 'Value' },
          { key: 'scope', label: 'Store Scope' },
          { key: 'window', label: 'Date Range' },
        ],
        rows: [
          {
            metric: 'Total Revenue',
            value: formatINR(summary.total_sales ?? 0, { alwaysDecimals: true }),
            scope: activeScopeLabel,
            window: dateWindowLabel,
          },
          {
            metric: 'Total Orders',
            value: formatNumber(summary.order_count ?? 0),
            scope: activeScopeLabel,
            window: dateWindowLabel,
          },
          {
            metric: 'Average Transaction Value',
            value: formatINR(summary.average_transaction_value ?? 0, { alwaysDecimals: true }),
            scope: activeScopeLabel,
            window: dateWindowLabel,
          },
          {
            metric: 'Units Sold',
            value: formatNumber(summary.total_items_sold ?? 0),
            scope: activeScopeLabel,
            window: dateWindowLabel,
          },
        ],
      },
      {
        name: 'Daily Sales',
        columns: [
          { key: 'date', label: 'Date' },
          { key: 'total_sales', label: 'Revenue (INR)' },
          { key: 'order_count', label: 'Orders' },
          { key: 'items_sold', label: 'Units Sold' },
        ],
        rows: Array.isArray(dailyState.data) ? dailyState.data : [],
      },
      {
        name: 'Top Products',
        columns: [
          { key: 'product_name', label: 'Product' },
          { key: 'category', label: 'Category' },
          { key: 'total_sales', label: 'Revenue (INR)' },
          { key: 'quantity_sold', label: 'Units Sold' },
          { key: 'order_count', label: 'Orders' },
        ],
        rows: Array.isArray(productsState.data) ? productsState.data : [],
      },
      {
        name: 'Top Categories',
        columns: [
          { key: 'category', label: 'Category' },
          { key: 'total_sales', label: 'Revenue (INR)' },
          { key: 'quantity_sold', label: 'Units Sold' },
          { key: 'order_count', label: 'Orders' },
        ],
        rows: Array.isArray(categoriesState.data) ? categoriesState.data : [],
      },
    ];

    if (isAdmin && Array.isArray(comparisonState.data) && comparisonState.data.length > 0) {
      sheets.push({
        name: 'Store Comparison',
        columns: [
          { key: 'storeName', label: 'Store' },
          { key: 'location', label: 'Location' },
          { key: 'total_sales', label: 'Revenue (INR)' },
          { key: 'order_count', label: 'Orders' },
          { key: 'average_transaction_value', label: 'Average Ticket (INR)' },
          { key: 'total_items_sold', label: 'Units Sold' },
        ],
        rows: comparisonState.data,
      });
    }

    return exportToExcel({
      filename: buildExportFilename('retail_dashboard', activeScopeLabel, 'xlsx'),
      sheets,
    });
  };

  const handleExportCsv = () => {
    const dailyRows = Array.isArray(dailyState.data) ? dailyState.data : [];
    const fallbackRows = Array.isArray(productsState.data) ? productsState.data : [];
    if (dailyRows.length > 0) {
      return exportToCsv({
        filename: buildExportFilename('retail_dashboard_daily', activeScopeLabel, 'csv'),
        columns: [
          { key: 'date', label: 'Date' },
          { key: 'total_sales', label: 'Revenue (INR)' },
          { key: 'order_count', label: 'Orders' },
          { key: 'items_sold', label: 'Units Sold' },
        ],
        rows: dailyRows,
      });
    }
    return exportToCsv({
      filename: buildExportFilename('retail_dashboard_products', activeScopeLabel, 'csv'),
      columns: [
        { key: 'product_name', label: 'Product' },
        { key: 'category', label: 'Category' },
        { key: 'total_sales', label: 'Revenue (INR)' },
        { key: 'quantity_sold', label: 'Units Sold' },
        { key: 'order_count', label: 'Orders' },
      ],
      rows: fallbackRows,
    });
  };

  const handleExportPdf = async () => {
    const summary = summaryState.data || {};
    const sections = [];

    if (Array.isArray(productsState.data) && productsState.data.length > 0) {
      sections.push({
        title: 'Top Products',
        columns: [
          { key: 'product_name', label: 'Product' },
          { key: 'category', label: 'Category' },
          { label: 'Revenue', value: (r) => formatINR(r.total_sales, { alwaysDecimals: true }) },
          { label: 'Units', value: (r) => formatNumber(r.quantity_sold) },
          { label: 'Orders', value: (r) => formatNumber(r.order_count) },
        ],
        rows: productsState.data.slice(0, 10),
      });
    }

    if (Array.isArray(categoriesState.data) && categoriesState.data.length > 0) {
      sections.push({
        title: 'Sales by Category',
        columns: [
          { key: 'category', label: 'Category' },
          { label: 'Revenue', value: (r) => formatINR(r.total_sales, { alwaysDecimals: true }) },
          { label: 'Units', value: (r) => formatNumber(r.quantity_sold) },
          { label: 'Orders', value: (r) => formatNumber(r.order_count) },
        ],
        rows: categoriesState.data,
      });
    }

    if (isAdmin && Array.isArray(comparisonState.data) && comparisonState.data.length > 0) {
      sections.push({
        title: 'Store Performance Comparison',
        columns: [
          { key: 'storeName', label: 'Store' },
          { label: 'Revenue', value: (r) => formatINR(r.total_sales, { alwaysDecimals: true }) },
          { label: 'Orders', value: (r) => formatNumber(r.order_count) },
          { label: 'Avg Ticket', value: (r) => formatINR(r.average_transaction_value, { alwaysDecimals: true }) },
          { label: 'Units', value: (r) => formatNumber(r.total_items_sold) },
        ],
        rows: comparisonState.data,
      });
    }

    return exportToPdf({
      filename: buildExportFilename('retail_dashboard', activeScopeLabel, 'pdf'),
      title: 'Retail Analytics Dashboard Report',
      subtitle: `Performance summary for ${activeScopeLabel}`,
      metadata: [
        { label: 'Store Scope', value: activeScopeLabel },
        { label: 'Date Range', value: dateWindowLabel },
        { label: 'Generated', value: getExportDateStamp() },
        { label: 'Role', value: roleLabel },
      ],
      kpis: [
        { label: 'Total Revenue', value: formatINR(summary.total_sales ?? 0, { alwaysDecimals: false }) },
        { label: 'Total Orders', value: formatNumber(summary.order_count ?? 0) },
        { label: 'Avg Ticket', value: formatINR(summary.average_transaction_value ?? 0, { alwaysDecimals: true }) },
        { label: 'Units Sold', value: formatNumber(summary.total_items_sold ?? 0) },
      ],
      charts: [
        { title: 'Daily Sales Trend', ref: dailyChartRef },
        { title: 'Top 10 Products', ref: productsChartRef },
        { title: 'Sales by Category', ref: categoriesChartRef },
        ...(isAdmin ? [{ title: 'Store Performance Comparison', ref: comparisonChartRef }] : []),
      ],
      sections,
    });
  };

  return (
    <div className="space-y-6">
      <div className="print-only border-b border-slate-300 pb-3">
        <h1 className="text-lg font-bold text-slate-900">
          Retail Intelligence Platform — Analytics Report
        </h1>
        <p className="text-xs text-slate-600">
          Scope: {activeScopeLabel} · Period: {dateWindowLabel} · Printed: {getExportDateStamp()}
        </p>
      </div>

      <PageHeader
        title="Retail Analytics Dashboard"
        description={`Real-time sales performance for ${activeScopeLabel} (${dateWindowLabel}).`}
        badge={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={isAdmin ? 'primary' : 'neutral'}>
              {roleLabel}
            </Badge>
            <Badge variant="success">
              {!isAdmin && <LockIcon className="h-3 w-3" />}
              Scope: {activeScopeLabel}
            </Badge>
          </div>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Date range filter"
              className="inline-flex flex-wrap items-center rounded-xl border border-slate-200 bg-white p-1 shadow-xs dark:border-[#2e3446] dark:bg-[#1a1d27]"
            >
              <span className="hidden items-center px-2 text-slate-400 dark:text-slate-500 sm:inline-flex">
                <CalendarIcon className="h-3.5 w-3.5" />
              </span>
              {DATE_RANGE_OPTIONS.map((option) => {
                const active = datePreset === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setDatePreset(option.id)}
                    aria-pressed={active}
                    className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#222634] dark:hover:text-slate-100'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            <ExportMenu
              onExportExcel={handleExportExcel}
              onExportCsv={handleExportCsv}
              onExportPdf={handleExportPdf}
              onPrint={triggerPrintReport}
              disabled={anyLoading || !hasExportableData}
              onStatus={setExportStatus}
            />

            <Button
              variant="secondary"
              size="sm"
              onClick={handleRefreshAll}
              disabled={anyLoading}
              aria-label="Refresh dashboard data"
            >
              <RefreshIcon
                className={`h-3.5 w-3.5 ${anyLoading ? 'animate-spin' : ''}`}
              />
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

      {/* 4 KPI Summary Cards */}
      <KpiCards
        data={summaryState.data}
        loading={summaryState.loading}
        error={summaryState.error}
        onRetry={() => runSectionFetch(getDashboardSummary, setSummaryState)}
      />

      {/* Full-width Daily Sales Trend */}
      <DailySalesChart
        data={dailyState.data}
        loading={dailyState.loading}
        error={dailyState.error}
        onRetry={() => runSectionFetch(getDailySales, setDailyState)}
        scopeLabel={activeScopeLabel}
        chartRef={dailyChartRef}
      />

      {/* Top 10 Products & Sales by Category */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <TopProductsChart
          data={productsState.data}
          loading={productsState.loading}
          error={productsState.error}
          onRetry={() => runSectionFetch(getTopProducts, setProductsState)}
          chartRef={productsChartRef}
        />

        <CategoryDonutChart
          data={categoriesState.data}
          loading={categoriesState.loading}
          error={categoriesState.error}
          onRetry={() => runSectionFetch(getTopCategories, setCategoriesState)}
          chartRef={categoriesChartRef}
        />
      </div>

      {/* Store Performance Comparison (Admin Only) */}
      {isAdmin && (
        <StoreComparisonSection
          rows={comparisonState.data}
          loading={comparisonState.loading}
          error={comparisonState.error}
          onRetry={() => {
            if (storesError) {
              refreshStores();
            } else {
              fetchStoreComparison();
            }
          }}
          selectedStoreId={selectedStoreId}
          onSelectStore={setSelectedStoreId}
          chartRef={comparisonChartRef}
        />
      )}
    </div>
  );
}
