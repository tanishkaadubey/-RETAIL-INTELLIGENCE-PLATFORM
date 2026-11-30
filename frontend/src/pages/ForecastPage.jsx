import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { extractApiError } from '../api/client';
import { generateForecast, getForecast } from '../api/forecastService';
import ExportMenu from '../components/common/ExportMenu';
import {
  CalendarIcon,
  ForecastIcon,
  RefreshIcon,
  RupeeIcon,
  StoreIcon,
  TrendingUpIcon,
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
import { formatCompactINR, formatINR, formatShortDate } from '../utils/formatters';
import { isAdminUser } from '../utils/roleUtils';
import { BRAND_COLORS, useChartTheme } from '../utils/themeTokens';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const FORECAST_DAYS = 30;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function computeStats(forecast) {
  if (!forecast || forecast.length === 0) return null;

  const total = forecast.reduce((sum, d) => sum + (d.predicted_revenue ?? 0), 0);
  const best = forecast.reduce((b, d) =>
    d.predicted_revenue > b.predicted_revenue ? d : b
  );
  const lowest = forecast.reduce((l, d) =>
    d.predicted_revenue < l.predicted_revenue ? d : l
  );

  return { total, best, lowest };
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

/** Stat card used in the summary row */
function StatCard({ icon: Icon, label, value, sub, accent = false }) {
  return (
    <Card className={`print-break-inside-avoid ${accent ? 'border-t-2 border-t-[#2563EB]' : ''}`}>
      <div className="flex items-start gap-4">
        <div
          className={`flex-shrink-0 rounded-lg p-2.5 ${
            accent
              ? 'bg-blue-50 dark:bg-blue-500/15'
              : 'bg-slate-100 dark:bg-[#222634]'
          }`}
        >
          <Icon
            className={`h-5 w-5 ${
              accent
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {label}
          </p>
          <p
            className={`mt-1 truncate text-xl font-bold ${
              accent
                ? 'text-blue-700 dark:text-blue-300'
                : 'text-slate-900 dark:text-slate-50'
            }`}
          >
            {value}
          </p>
          {sub && (
            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
              {sub}
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}

/** Custom recharts tooltip */
function ForecastTooltip({ active, payload, label }) {
  if (!active || !payload || payload.length === 0) return null;

  const predicted = payload.find((p) => p.dataKey === 'predicted_revenue');
  const upper = payload.find((p) => p.dataKey === 'upper_bound');
  const lower = payload.find((p) => p.dataKey === 'lower_bound');

  return (
    <div className="min-w-[200px] rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-xl dark:border-[#2e3446] dark:bg-[#1a1d27]">
      <p className="mb-2 font-semibold text-slate-800 dark:text-slate-100">
        {formatShortDate(label, { includeYear: true })}
      </p>
      {predicted && (
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Predicted</span>
          <span className="font-bold text-blue-600 dark:text-blue-400">
            {formatINR(predicted.value)}
          </span>
        </div>
      )}
      {upper && lower && (
        <div className="mt-1 flex items-center justify-between gap-4 border-t border-slate-100 pt-1 dark:border-[#2e3446]">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Confidence range
          </span>
          <span className="text-xs text-slate-600 dark:text-slate-300">
            {formatCompactINR(lower.value)} – {formatCompactINR(upper.value)}
          </span>
        </div>
      )}
    </div>
  );
}

/** The recharts forecast chart */
function ForecastChart({ data, chartRef }) {
  const chartTheme = useChartTheme();
  if (!data || data.length === 0) return null;

  const hasConfidenceBand = data.some(
    (d) => d.lower_bound != null && d.upper_bound != null
  );

  return (
    <div ref={chartRef} className="h-[340px] w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 10, right: 20, left: 10, bottom: 0 }}>
          <defs>
            <linearGradient id="bandGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={BRAND_COLORS.electricBlue} stopOpacity={0.22} />
              <stop offset="95%" stopColor={BRAND_COLORS.electricBlue} stopOpacity={0.05} />
            </linearGradient>
          </defs>

          <CartesianGrid
            strokeDasharray="3 3"
            stroke={chartTheme.gridStroke}
            vertical={false}
          />

          <XAxis
            dataKey="date"
            tickFormatter={(d) => formatShortDate(d)}
            tick={{ fontSize: 11, fill: chartTheme.tickFill }}
            tickLine={false}
            axisLine={{ stroke: chartTheme.axisStroke }}
            interval="preserveStartEnd"
          />

          <YAxis
            tickFormatter={(v) => formatCompactINR(v)}
            tick={{ fontSize: 11, fill: chartTheme.tickFill }}
            tickLine={false}
            axisLine={false}
            width={70}
          />

          <Tooltip content={<ForecastTooltip />} />

          {/* Confidence band — upper area first (wider fill) */}
          {hasConfidenceBand && (
            <Area
              type="monotone"
              dataKey="upper_bound"
              stroke="none"
              fill="url(#bandGradient)"
              fillOpacity={1}
              legendType="none"
              isAnimationActive={false}
            />
          )}

          {/* Lower bound area */}
          {hasConfidenceBand && (
            <Area
              type="monotone"
              dataKey="lower_bound"
              stroke="none"
              fill={chartTheme.maskFill}
              fillOpacity={0}
              legendType="none"
              isAnimationActive={false}
            />
          )}

          {/* Main predicted revenue line */}
          <Line
            type="monotone"
            dataKey="predicted_revenue"
            stroke={BRAND_COLORS.electricBlue}
            strokeWidth={2.5}
            dot={false}
            activeDot={{ r: 5, strokeWidth: 2, stroke: chartTheme.maskFill, fill: BRAND_COLORS.electricBlue }}
            isAnimationActive={true}
            animationDuration={800}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------
export default function ForecastPage() {
  const user = useAuthStore((state) => state.user);
  const stores = useAuthStore((state) => state.stores);

  const isAdmin = isAdminUser(user);

  // For Admin: local store selection (forecast requires a specific store).
  // Store Manager: automatically uses user.store_id.
  const [adminStoreId, setAdminStoreId] = useState(null);

  // Initialise adminStoreId once stores are available
  const initialisedRef = useRef(false);
  useEffect(() => {
    if (isAdmin && !initialisedRef.current && stores.length > 0) {
      initialisedRef.current = true;
      setAdminStoreId(stores[0].id);
    }
  }, [isAdmin, stores]);

  const activeStoreId = isAdmin ? adminStoreId : user?.store_id ?? null;
  const activeStore = stores.find((s) => s.id === activeStoreId) ?? null;
  const activeStoreName = activeStore?.name ?? (isAdmin ? 'Select a Store' : user?.store_name ?? 'Your Store');

  // Data state
  const [forecastState, setForecastState] = useState({
    data: null,
    loading: false,
    error: null,
  });
  const [generateState, setGenerateState] = useState({
    loading: false,
    error: null,
    success: false,
  });

  const abortRef = useRef(null);
  const forecastChartRef = useRef(null);
  const [exportStatus, setExportStatus] = useState(null);

  // ----- Fetch forecast -----
  const fetchForecast = useCallback(
    async (storeId, { signal } = {}) => {
      if (!storeId) return;

      setForecastState({ data: null, loading: true, error: null });
      setGenerateState((prev) => ({ ...prev, success: false, error: null }));

      return getForecast(storeId, { days: FORECAST_DAYS, signal })
        .then((data) => {
          setForecastState({ data, loading: false, error: null });
        })
        .catch((err) => {
          if (err.name === 'CanceledError' || err.name === 'AbortError') return;
          const msg =
            err.response?.status === 503
              ? 'Forecast service is not available. Please try again later.'
              : extractApiError(err, 'Failed to load forecast data.');
          setForecastState({ data: null, loading: false, error: msg });
        });
    },
    []
  );

  // Refetch when active store changes
  useEffect(() => {
    if (!activeStoreId) return;

    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    // Kick off as a floating promise — state updates happen asynchronously inside fetchForecast
    void fetchForecast(activeStoreId, { signal: controller.signal });

    return () => {
      controller.abort();
    };
  }, [activeStoreId, fetchForecast]);

  // ----- Generate forecast -----
  const handleGenerate = async () => {
    if (!activeStoreId || generateState.loading) return;

    setGenerateState({ loading: true, error: null, success: false });
    try {
      await generateForecast(activeStoreId, { days: FORECAST_DAYS });
      setGenerateState({ loading: false, error: null, success: true });
      // Re-fetch the freshly generated forecast
      await fetchForecast(activeStoreId);
    } catch (err) {
      const msg =
        err.response?.status === 503
          ? 'Forecast service is not available. Please try again later.'
          : extractApiError(err, 'Failed to generate forecast.');
      setGenerateState({ loading: false, error: msg, success: false });
    }
  };

  // ----- Derived display values -----
  const forecastItems = forecastState.data?.forecast ?? [];
  const accuracyMape = forecastState.data?.accuracy_mape ?? null;
  const stats = computeStats(forecastItems);

  const handleExportExcel = () =>
    exportToExcel({
      filename: buildExportFilename('demand_forecast', activeStoreName, 'xlsx'),
      sheets: [
        {
          name: 'Summary',
          columns: [
            { key: 'metric', label: 'Metric' },
            { key: 'value', label: 'Value' },
          ],
          rows: [
            { metric: 'Store', value: activeStoreName },
            { metric: 'Forecast Window', value: `Next ${FORECAST_DAYS} Days` },
            ...(stats
              ? [
                  { metric: 'Total Predicted Revenue', value: formatINR(stats.total) },
                  {
                    metric: 'Best Forecast Day',
                    value: `${formatShortDate(stats.best.date, { includeYear: true })} (${formatINR(stats.best.predicted_revenue)})`,
                  },
                  {
                    metric: 'Lowest Forecast Day',
                    value: `${formatShortDate(stats.lowest.date, { includeYear: true })} (${formatINR(stats.lowest.predicted_revenue)})`,
                  },
                ]
              : []),
            ...(accuracyMape != null
              ? [{ metric: 'MAPE (Error Metric)', value: `${Number(accuracyMape).toFixed(2)}%` }]
              : []),
          ],
        },
        {
          name: 'Daily Forecast',
          columns: [
            { key: 'date', label: 'Date' },
            { key: 'predicted_revenue', label: 'Predicted Revenue (INR)' },
            { key: 'lower_bound', label: 'Lower Bound (INR)' },
            { key: 'upper_bound', label: 'Upper Bound (INR)' },
          ],
          rows: forecastItems,
        },
      ],
    });

  const handleExportCsv = () =>
    exportToCsv({
      filename: buildExportFilename('demand_forecast', activeStoreName, 'csv'),
      columns: [
        { key: 'date', label: 'Date' },
        { key: 'predicted_revenue', label: 'Predicted Revenue (INR)' },
        { key: 'lower_bound', label: 'Lower Bound (INR)' },
        { key: 'upper_bound', label: 'Upper Bound (INR)' },
      ],
      rows: forecastItems,
    });

  const handleExportPdf = () =>
    exportToPdf({
      filename: buildExportFilename('demand_forecast', activeStoreName, 'pdf'),
      title: 'Demand Forecast Report',
      subtitle: `${FORECAST_DAYS}-day estimated revenue forecast for ${activeStoreName}`,
      metadata: [
        { label: 'Store', value: activeStoreName },
        { label: 'Forecast Period', value: `Next ${FORECAST_DAYS} Days` },
        { label: 'Generated', value: getExportDateStamp() },
        ...(accuracyMape != null
          ? [{ label: 'MAPE (Error)', value: `${Number(accuracyMape).toFixed(2)}%` }]
          : []),
      ],
      kpis: stats
        ? [
            { label: 'Total Predicted', value: formatINR(stats.total) },
            { label: 'Best Day', value: formatINR(stats.best.predicted_revenue) },
            { label: 'Lowest Day', value: formatINR(stats.lowest.predicted_revenue) },
          ]
        : [],
      charts: [{ title: `${FORECAST_DAYS}-Day Revenue Forecast`, ref: forecastChartRef }],
      sections: [
        {
          title: 'Daily Forecast Breakdown',
          columns: [
            { label: 'Date', value: (r) => formatShortDate(r.date, { includeYear: true }) },
            { label: 'Predicted Revenue', value: (r) => formatINR(r.predicted_revenue) },
            { label: 'Lower Bound', value: (r) => (r.lower_bound != null ? formatINR(r.lower_bound) : '—') },
            { label: 'Upper Bound', value: (r) => (r.upper_bound != null ? formatINR(r.upper_bound) : '—') },
          ],
          rows: forecastItems,
        },
      ],
    });

  // ----- Render: no store selected yet (Admin before stores load) -----
  if (isAdmin && !activeStoreId) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Demand Forecast"
          description="Estimated future revenue projections."
        />
        <Card>
          <div className="flex items-center justify-center py-16">
            <Spinner className="h-8 w-8 text-blue-600 dark:text-blue-400" />
            <span className="ml-3 text-slate-500 dark:text-slate-400">
              Loading stores…
            </span>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="print-only border-b border-slate-300 pb-3">
        <h1 className="text-lg font-bold text-slate-900">
          Retail Intelligence Platform — Demand Forecast Report
        </h1>
        <p className="text-xs text-slate-600">
          Store: {activeStoreName} · Period: Next {FORECAST_DAYS} Days · Printed: {getExportDateStamp()}
        </p>
      </div>

      {/* ----------------------------------------------------------------- */}
      {/* Page Header                                                        */}
      {/* ----------------------------------------------------------------- */}
      <PageHeader
        title="Demand Forecast"
        description={`Estimated future revenue projections for ${activeStoreName}.`}
        badge={
          <Badge variant="primary" className="flex items-center gap-1.5">
            <CalendarIcon className="h-3 w-3" />
            Next {FORECAST_DAYS} Days
          </Badge>
        }
        actions={
          <ExportMenu
            onExportExcel={handleExportExcel}
            onExportCsv={handleExportCsv}
            onExportPdf={handleExportPdf}
            onPrint={triggerPrintReport}
            disabled={forecastState.loading || forecastItems.length === 0}
            onStatus={setExportStatus}
          />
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

      {/* ----------------------------------------------------------------- */}
      {/* Controls row                                                       */}
      {/* ----------------------------------------------------------------- */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        {/* Admin store selector */}
        {isAdmin && (
          <div className="flex items-center gap-2">
            <StoreIcon className="h-4 w-4 flex-shrink-0 text-slate-400 dark:text-slate-500" />
            <label
              htmlFor="forecast-store-select"
              className="text-sm font-medium text-slate-600 dark:text-slate-300"
            >
              Store
            </label>
            <select
              id="forecast-store-select"
              value={adminStoreId ?? ''}
              onChange={(e) => {
                const val = e.target.value;
                setAdminStoreId(val ? val : null);
              }}
              className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-200"
              disabled={stores.length === 0}
            >
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Store Manager: show store name as a badge */}
        {!isAdmin && (
          <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <StoreIcon className="h-4 w-4 text-slate-400 dark:text-slate-500" />
            <span className="font-medium">{activeStoreName}</span>
          </div>
        )}

        {/* Generate Forecast button */}
        <Button
          onClick={handleGenerate}
          disabled={generateState.loading || forecastState.loading || !activeStoreId}
          variant="primary"
          className="flex items-center gap-2"
        >
          {generateState.loading ? (
            <Spinner className="h-4 w-4" />
          ) : (
            <RefreshIcon className="h-4 w-4" />
          )}
          {generateState.loading ? 'Generating…' : 'Generate Forecast'}
        </Button>
      </div>

      {/* Generate notifications */}
      {generateState.success && (
        <Alert variant="success">
          Forecast successfully generated for {activeStoreName}. Displaying latest
          projections below.
        </Alert>
      )}
      {generateState.error && !generateState.loading && (
        <Alert variant="error">{generateState.error}</Alert>
      )}

      {/* ----------------------------------------------------------------- */}
      {/* Loading state                                                      */}
      {/* ----------------------------------------------------------------- */}
      {forecastState.loading && (
        <Card>
          <div className="flex flex-col items-center justify-center gap-4 py-20">
            <Spinner className="h-10 w-10 text-blue-600 dark:text-blue-400" />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Loading forecast for {activeStoreName}…
            </p>
          </div>
        </Card>
      )}

      {/* ----------------------------------------------------------------- */}
      {/* Error state                                                        */}
      {/* ----------------------------------------------------------------- */}
      {!forecastState.loading && forecastState.error && (
        <Card>
          <div className="flex flex-col items-center justify-center gap-4 py-16">
            <Alert variant="error" className="max-w-lg">
              {forecastState.error}
            </Alert>
            <Button
              variant="secondary"
              onClick={() => fetchForecast(activeStoreId)}
              className="mt-2 flex items-center gap-2"
            >
              <RefreshIcon className="h-4 w-4" />
              Retry
            </Button>
          </div>
        </Card>
      )}

      {/* ----------------------------------------------------------------- */}
      {/* Empty state — no forecast data yet                                */}
      {/* ----------------------------------------------------------------- */}
      {!forecastState.loading &&
        !forecastState.error &&
        forecastItems.length === 0 && (
          <Card>
            <EmptyState
              icon={ForecastIcon}
              title="No Forecast Data Available"
              description={`No forecast has been generated yet for ${activeStoreName}. Click "Generate Forecast" to run the AI forecasting model.`}
              action={
                <Button
                  onClick={handleGenerate}
                  disabled={generateState.loading}
                  variant="primary"
                  className="flex items-center gap-2"
                >
                  {generateState.loading ? (
                    <Spinner className="h-4 w-4" />
                  ) : (
                    <RefreshIcon className="h-4 w-4" />
                  )}
                  {generateState.loading ? 'Generating…' : 'Generate Forecast'}
                </Button>
              }
            />
          </Card>
        )}

      {/* ----------------------------------------------------------------- */}
      {/* Data — Summary Stats + Chart                                      */}
      {/* ----------------------------------------------------------------- */}
      {!forecastState.loading && !forecastState.error && forecastItems.length > 0 && (
        <>
          {/* KPI summary cards */}
          {stats && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <StatCard
                icon={RupeeIcon}
                label="Total Predicted Revenue"
                value={formatINR(stats.total)}
                sub={`Over the next ${FORECAST_DAYS} days`}
                accent
              />
              <StatCard
                icon={TrendingUpIcon}
                label="Best Forecast Day"
                value={formatINR(stats.best.predicted_revenue)}
                sub={formatShortDate(stats.best.date, { includeYear: true })}
              />
              <StatCard
                icon={CalendarIcon}
                label="Lowest Forecast Day"
                value={formatINR(stats.lowest.predicted_revenue)}
                sub={formatShortDate(stats.lowest.date, { includeYear: true })}
              />
            </div>
          )}

          {/* MAPE metric — displayed only when present, with clear explanation */}
          {accuracyMape != null && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-slate-600 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-slate-300">
              <span className="flex-shrink-0 font-semibold text-amber-500">ⓘ</span>
              <span>
                <span className="font-medium text-amber-700 dark:text-amber-400">
                  MAPE: {Number(accuracyMape).toFixed(2)}%
                </span>{' '}
                — Mean Absolute Percentage Error. This is an{' '}
                <em>error</em> metric: lower values indicate more accurate
                forecasts. It is not an accuracy percentage.
              </span>
            </div>
          )}

          {/* Main chart card */}
          <Card className="print-break-inside-avoid">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                  30-Day Revenue Forecast
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Predicted revenue with confidence range ·{' '}
                  <span className="text-slate-500 dark:text-slate-400">
                    {activeStoreName}
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-6 rounded-full bg-blue-600" />
                  Predicted Revenue
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-3 w-6 rounded bg-blue-200 opacity-70 dark:bg-blue-500/30" />
                  Confidence Range
                </span>
              </div>
            </div>

            <ForecastChart data={forecastItems} chartRef={forecastChartRef} />
          </Card>

          {/* Raw data table */}
          <Card>
            <h3 className="mb-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
              Daily Breakdown
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500 dark:border-[#2e3446] dark:text-slate-400">
                    <th className="pb-2 pr-4 text-left font-medium">Date</th>
                    <th className="pb-2 pr-4 text-right font-medium">Predicted Revenue</th>
                    <th className="pb-2 pr-4 text-right font-medium">Lower Bound</th>
                    <th className="pb-2 text-right font-medium">Upper Bound</th>
                  </tr>
                </thead>
                <tbody>
                  {forecastItems.map((row, i) => (
                    <tr
                      key={row.date}
                      className={`border-b last:border-0 ${
                        i % 2 === 0
                          ? 'border-slate-100 dark:border-[#2e3446]/60'
                          : 'border-slate-100 bg-slate-50/50 dark:border-[#2e3446]/60 dark:bg-[#222634]/50'
                      }`}
                    >
                      <td className="py-2 pr-4 text-slate-700 dark:text-slate-300">
                        {formatShortDate(row.date, { includeYear: true })}
                      </td>
                      <td className="py-2 pr-4 text-right font-medium text-blue-600 dark:text-blue-400">
                        {formatINR(row.predicted_revenue)}
                      </td>
                      <td className="py-2 pr-4 text-right text-slate-500 dark:text-slate-400">
                        {row.lower_bound != null ? formatINR(row.lower_bound) : '—'}
                      </td>
                      <td className="py-2 text-right text-slate-500 dark:text-slate-400">
                        {row.upper_bound != null ? formatINR(row.upper_bound) : '—'}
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
