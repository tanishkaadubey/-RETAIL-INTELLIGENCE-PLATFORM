import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
import {
  detectAnomalies,
  getAnomalies,
  getAnomalyDetail,
  updateAnomalyWorkflow,
} from '../api/analyticsService';
import ExportMenu from '../components/common/ExportMenu';
import {
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  RadarIcon,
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
  formatINR,
  formatNumber,
  formatShortDate,
  getAdvancedDateRangeParams,
} from '../utils/formatters';
import { formatRoleLabel, isAdminUser } from '../utils/roleUtils';
import { BRAND_COLORS, VIBRANT_PALETTE, useChartTheme } from '../utils/themeTokens';

const SEVERITY_BADGE = {
  high: 'danger',
  medium: 'warning',
  low: 'cyan',
};

const SEVERITY_COLORS = {
  high: BRAND_COLORS.coral,
  medium: BRAND_COLORS.amber,
  low: BRAND_COLORS.cyan,
};

const STATUS_BADGE = {
  open: 'danger',
  reviewed: 'primary',
  investigating: 'warning',
  resolved: 'success',
};

const ANOMALY_TYPE_OPTIONS = [
  { value: '', label: 'All Pattern Types' },
  { value: 'revenue_spike', label: 'Daily Revenue Spike' },
  { value: 'revenue_drop', label: 'Daily Revenue Drop' },
  { value: 'high_transaction', label: 'Unusually High Transaction' },
  { value: 'low_transaction', label: 'Unusually Low Transaction' },
  { value: 'quantity_surge', label: 'Quantity Surge' },
  { value: 'product_anomaly', label: 'Product Performance Anomaly' },
  { value: 'store_pattern', label: 'Store Pattern Shift' },
];

const STATUS_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'open', label: 'Open' },
  { value: 'reviewed', label: 'Reviewed' },
  { value: 'investigating', label: 'Investigating' },
  { value: 'resolved', label: 'Resolved' },
];

function isAbortError(error) {
  return error?.name === 'CanceledError' || error?.code === 'ERR_CANCELED';
}

function formatMetricValue(row) {
  if (row.anomaly_type === 'quantity_surge') {
    return `${formatNumber(row.actual_value)} units`;
  }
  return formatINR(row.actual_value);
}

function formatExpectedValue(row) {
  if (row.anomaly_type === 'quantity_surge') {
    return `${Number(row.expected_value).toFixed(1)} units`;
  }
  return formatINR(row.expected_value);
}

export default function AnomalyDetectionPage() {
  const user = useAuthStore((s) => s.user);
  const stores = useAuthStore((s) => s.stores);
  const isAdmin = isAdminUser(user);
  const roleLabel = formatRoleLabel(user?.role);

  /* Filters & Pagination */
  const [datePreset, setDatePreset] = useState('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [storeFilter, setStoreFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  /* Data */
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [detecting, setDetecting] = useState(false);
  const [error, setError] = useState(null);
  const [actionAlert, setActionAlert] = useState(null);
  const [exportStatus, setExportStatus] = useState(null);

  /* Detail / Investigation Modal */
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [workflowStatus, setWorkflowStatus] = useState('open');
  const [workflowNotes, setWorkflowNotes] = useState('');
  const [savingWorkflow, setSavingWorkflow] = useState(false);

  /* Chart Refs */
  const trendRef = useRef(null);
  const severityRef = useRef(null);
  const storeRef = useRef(null);

  const chartTheme = useChartTheme();

  const queryParams = useMemo(() => {
    const dateParams = getAdvancedDateRangeParams(datePreset, customStart, customEnd);
    return {
      ...dateParams,
      page,
      page_size: 15,
      ...(isAdmin && storeFilter ? { store_id: storeFilter } : {}),
      ...(severityFilter ? { severity: severityFilter } : {}),
      ...(typeFilter ? { anomaly_type: typeFilter } : {}),
      ...(statusFilter ? { status: statusFilter } : {}),
    };
  }, [
    datePreset,
    customStart,
    customEnd,
    page,
    isAdmin,
    storeFilter,
    severityFilter,
    typeFilter,
    statusFilter,
  ]);

  const fetchAnomalies = useCallback(
    async (signal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await getAnomalies(queryParams, { signal });
        if (signal?.aborted) return;
        setData(res);
      } catch (err) {
        if (isAbortError(err) || signal?.aborted) return;
        setError(extractApiError(err, 'Failed to load sales anomalies.'));
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [queryParams]
  );

  useEffect(() => {
    if (!user) return undefined;
    const controller = new AbortController();
    fetchAnomalies(controller.signal);
    return () => controller.abort();
  }, [user, fetchAnomalies]);

  const handleRunDetection = async () => {
    setDetecting(true);
    setActionAlert(null);
    try {
      const payload = isAdmin && storeFilter ? { store_id: storeFilter } : {};
      const res = await detectAnomalies(payload);
      setActionAlert({
        type: 'success',
        message: `Analyzed ${res.stores_analyzed} store(s): ${res.anomalies_detected} unusual patterns identified (${res.created} new, ${res.updated} updated).`,
      });
      setPage(1);
      await fetchAnomalies();
    } catch (err) {
      setActionAlert({
        type: 'error',
        message: extractApiError(err, 'Failed to run anomaly detection.'),
      });
    } finally {
      setDetecting(false);
    }
  };

  const openDetailModal = async (anomalyId) => {
    setSelectedId(anomalyId);
    setDetail(null);
    setDetailLoading(true);
    try {
      const res = await getAnomalyDetail(anomalyId);
      setDetail(res);
      setWorkflowStatus(res.status || 'open');
      setWorkflowNotes(res.notes || '');
    } catch (err) {
      setActionAlert({
        type: 'error',
        message: extractApiError(err, 'Failed to load anomaly details.'),
      });
      setSelectedId(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSaveWorkflow = async (e) => {
    e.preventDefault();
    if (!selectedId || !isAdmin) return;
    setSavingWorkflow(true);
    try {
      const updated = await updateAnomalyWorkflow(selectedId, {
        status: workflowStatus,
        notes: workflowNotes,
      });
      setDetail(updated);
      setActionAlert({
        type: 'success',
        message: `Anomaly #${selectedId} marked as "${updated.status}".`,
      });
      await fetchAnomalies();
    } catch (err) {
      setActionAlert({
        type: 'error',
        message: extractApiError(err, 'Failed to update investigation status.'),
      });
    } finally {
      setSavingWorkflow(false);
    }
  };

  const scopeLabel = useMemo(() => {
    if (!isAdmin) return user?.store_name || 'Assigned Store';
    if (!storeFilter) return 'All Stores';
    return stores.find((s) => String(s.id) === String(storeFilter))?.name || 'Selected Store';
  }, [isAdmin, user?.store_name, storeFilter, stores]);

  const kpis = data?.kpis || {};
  const results = data?.results || [];
  const totalPages = data?.total_pages || 1;

  /* Export Columns */
  const exportCols = [
    { key: 'detection_date', label: 'Date' },
    { key: 'store_name', label: 'Store' },
    { label: 'Target', value: (r) => r.product_name || r.transaction_id || 'Store Daily' },
    { key: 'anomaly_type_label', label: 'Pattern Type' },
    { key: 'actual_value', label: 'Actual Value' },
    { key: 'expected_value', label: 'Expected Baseline' },
    { label: 'Deviation %', value: (r) => `${r.deviation_pct >= 0 ? '+' : ''}${r.deviation_pct}%` },
    { key: 'severity', label: 'Severity' },
    { key: 'detection_method', label: 'Detection Method' },
    { key: 'status', label: 'Investigation Status' },
  ];

  const handleExportExcel = () =>
    exportToExcel({
      filename: buildExportFilename('sales_anomalies', scopeLabel, 'xlsx'),
      sheets: [
        {
          name: 'Detected Anomalies',
          columns: exportCols,
          rows: results,
        },
      ],
    });

  const handleExportCsv = () =>
    exportToCsv({
      filename: buildExportFilename('sales_anomalies', scopeLabel, 'csv'),
      columns: exportCols,
      rows: results,
    });

  const handleExportPdf = () =>
    exportToPdf({
      filename: buildExportFilename('sales_anomalies', scopeLabel, 'pdf'),
      title: 'Sales Anomaly Detection Report',
      subtitle: `Statistical outlier & unusual pattern report — ${scopeLabel}`,
      metadata: [
        { label: 'Scope', value: scopeLabel },
        { label: 'Generated', value: getExportDateStamp() },
        { label: 'Role', value: roleLabel },
        { label: 'Total Matching', value: formatNumber(kpis.total ?? 0) },
      ],
      kpis: [
        { label: 'Total Patterns', value: formatNumber(kpis.total ?? 0) },
        { label: 'High Severity', value: formatNumber(kpis.high ?? 0) },
        { label: 'Medium Severity', value: formatNumber(kpis.medium ?? 0) },
        { label: 'Stores Affected', value: formatNumber(kpis.stores_affected ?? 0) },
      ],
      charts: [
        { title: 'Anomaly Frequency Trend', ref: trendRef },
        { title: 'Severity Distribution', ref: severityRef },
        { title: 'Anomalies by Store', ref: storeRef },
      ],
      sections: [
        {
          title: 'Detected Unusual Patterns (Current Page)',
          columns: exportCols,
          rows: results,
        },
      ],
    });

  return (
    <div className="space-y-6">
      <div className="print-only border-b border-slate-300 pb-3">
        <h1 className="text-lg font-bold text-slate-900">
          Retail Intelligence Platform — Sales Anomaly Report
        </h1>
        <p className="text-xs text-slate-600">
          Scope: {scopeLabel} · Printed: {getExportDateStamp()}
        </p>
      </div>

      <PageHeader
        title="Sales Anomaly Detection"
        description="Statistical detection (Z-Score, IQR, Rolling Averages) of unusual sales patterns requiring investigation."
        badge={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={isAdmin ? 'primary' : 'neutral'}>{roleLabel}</Badge>
            <Badge variant="warning">{scopeLabel}</Badge>
          </div>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={handleRunDetection}
              loading={detecting}
              disabled={detecting}
            >
              <RadarIcon className="h-3.5 w-3.5" />
              Run Detection
            </Button>
            <ExportMenu
              onExportExcel={handleExportExcel}
              onExportCsv={handleExportCsv}
              onExportPdf={handleExportPdf}
              onPrint={triggerPrintReport}
              disabled={loading || results.length === 0}
              onStatus={setExportStatus}
            />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => fetchAnomalies()}
              disabled={loading}
            >
              <RefreshIcon className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        }
      />

      {actionAlert && (
        <Alert
          variant={actionAlert.type === 'error' ? 'error' : 'success'}
          className="no-print"
        >
          {actionAlert.message}
        </Alert>
      )}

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
              onChange={(e) => {
                setDatePreset(e.target.value);
                setPage(1);
              }}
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
                  onChange={(e) => {
                    setCustomStart(e.target.value);
                    setPage(1);
                  }}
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
                  onChange={(e) => {
                    setCustomEnd(e.target.value);
                    setPage(1);
                  }}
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
                onChange={(e) => {
                  setStoreFilter(e.target.value);
                  setPage(1);
                }}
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
              Severity
            </label>
            <select
              value={severityFilter}
              onChange={(e) => {
                setSeverityFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 shadow-xs dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-200"
            >
              <option value="">All Severities</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Pattern Type
            </label>
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 shadow-xs dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-200"
            >
              {ANOMALY_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Status
            </label>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 shadow-xs dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-200"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Card>

      {loading && (
        <div className="flex items-center justify-center py-20">
          <Spinner size="lg" className="text-blue-600" />
        </div>
      )}

      {!loading && error && (
        <Alert
          variant="error"
          title="Failed to load anomalies"
          action={
            <Button variant="secondary" size="sm" onClick={() => fetchAnomalies()}>
              Retry
            </Button>
          }
        >
          {error}
        </Alert>
      )}

      {!loading && !error && data && (
        <>
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
            <Card padding="p-4">
              <span className="text-xs font-medium uppercase text-slate-500 dark:text-slate-400">
                Total Patterns
              </span>
              <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-50">
                {formatNumber(kpis.total ?? 0)}
              </p>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {formatNumber(kpis.open_count ?? 0)} open · {formatNumber(kpis.resolved_count ?? 0)} resolved
              </span>
            </Card>
            <Card padding="p-4">
              <span className="text-xs font-medium uppercase text-rose-600 dark:text-rose-400">
                High Severity
              </span>
              <p className="mt-1 text-2xl font-bold text-rose-600 dark:text-rose-400">
                {formatNumber(kpis.high ?? 0)}
              </p>
              <span className="text-xs text-slate-500 dark:text-slate-400">Immediate review</span>
            </Card>
            <Card padding="p-4">
              <span className="text-xs font-medium uppercase text-amber-600 dark:text-amber-400">
                Medium Severity
              </span>
              <p className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">
                {formatNumber(kpis.medium ?? 0)}
              </p>
              <span className="text-xs text-slate-500 dark:text-slate-400">Notable deviation</span>
            </Card>
            <Card padding="p-4">
              <span className="text-xs font-medium uppercase text-cyan-600 dark:text-cyan-400">
                Low Severity
              </span>
              <p className="mt-1 text-2xl font-bold text-cyan-600 dark:text-cyan-400">
                {formatNumber(kpis.low ?? 0)}
              </p>
              <span className="text-xs text-slate-500 dark:text-slate-400">Minor outlier</span>
            </Card>
            <Card padding="p-4">
              <span className="text-xs font-medium uppercase text-slate-500 dark:text-slate-400">
                Stores Affected
              </span>
              <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-50">
                {formatNumber(kpis.stores_affected ?? 0)}
              </p>
              <span className="text-xs text-slate-500 dark:text-slate-400">Within active scope</span>
            </Card>
          </div>

          {results.length === 0 ? (
            <EmptyState
              icon={RadarIcon}
              title="No unusual patterns found"
              description="Click 'Run Detection' to analyze sales transactions and daily revenue for statistical anomalies, or adjust your active filters."
              action={
                <Button variant="primary" size="sm" onClick={handleRunDetection} loading={detecting}>
                  Run Detection Now
                </Button>
              }
            />
          ) : (
            <>
              {/* Distribution Charts */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                <Card>
                  <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Anomaly Trend Over Time
                  </h3>
                  <div ref={trendRef} className="w-full min-w-0">
                    <ResponsiveContainer width="100%" height={240}>
                      <LineChart data={data.trend || []}>
                        <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
                        <XAxis
                          dataKey="date"
                          tickFormatter={(v) => formatShortDate(v)}
                          tick={{ fill: chartTheme.tickFill, fontSize: 11 }}
                        />
                        <YAxis allowDecimals={false} tick={{ fill: chartTheme.tickFill, fontSize: 11 }} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: chartTheme.tooltipBg,
                            borderColor: chartTheme.tooltipBorder,
                            borderRadius: 8,
                            fontSize: 12,
                          }}
                        />
                        <Line
                          type="monotone"
                          dataKey="count"
                          name="Anomalies"
                          stroke={BRAND_COLORS.coral}
                          strokeWidth={2}
                          dot={{ r: 3 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </Card>

                <Card>
                  <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Severity Distribution
                  </h3>
                  <div ref={severityRef} className="w-full min-w-0">
                    <ResponsiveContainer width="100%" height={240}>
                      <PieChart>
                        <Pie
                          data={(data.by_severity || []).filter((s) => s.count > 0)}
                          dataKey="count"
                          nameKey="label"
                          cx="50%"
                          cy="50%"
                          innerRadius={44}
                          outerRadius={72}
                          paddingAngle={3}
                          label={({ label, count }) => `${label}: ${count}`}
                        >
                          {(data.by_severity || [])
                            .filter((s) => s.count > 0)
                            .map((s) => (
                              <Cell key={s.severity} fill={SEVERITY_COLORS[s.severity] || BRAND_COLORS.electricBlue} />
                            ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{
                            backgroundColor: chartTheme.tooltipBg,
                            borderColor: chartTheme.tooltipBorder,
                            borderRadius: 8,
                            fontSize: 12,
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </Card>

                <Card>
                  <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Anomalies by Store
                  </h3>
                  <div ref={storeRef} className="w-full min-w-0">
                    <ResponsiveContainer width="100%" height={240}>
                      <BarChart data={data.by_store || []}>
                        <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
                        <XAxis dataKey="store_name" tick={{ fill: chartTheme.tickFill, fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fill: chartTheme.tickFill, fontSize: 11 }} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: chartTheme.tooltipBg,
                            borderColor: chartTheme.tooltipBorder,
                            borderRadius: 8,
                            fontSize: 12,
                          }}
                        />
                        <Bar dataKey="count" name="Patterns" radius={[4, 4, 0, 0]}>
                          {(data.by_store || []).map((entry, idx) => (
                            <Cell key={entry.store_id} fill={VIBRANT_PALETTE[idx % VIBRANT_PALETTE.length]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
              </div>

              {/* Paginated Anomaly Table */}
              <Card>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Detected Unusual Patterns
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Click any row to inspect statistical context{isAdmin ? ' and update investigation status' : ''}.
                    </p>
                  </div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Page {data.page} of {totalPages} ({formatNumber(data.count)} total)
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-[#2e3446]">
                        <th className="px-3 py-2 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Date</th>
                        <th className="px-3 py-2 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Store</th>
                        <th className="px-3 py-2 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Pattern</th>
                        <th className="px-3 py-2 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Target</th>
                        <th className="px-3 py-2 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Actual</th>
                        <th className="px-3 py-2 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Expected</th>
                        <th className="px-3 py-2 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Deviation</th>
                        <th className="px-3 py-2 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Severity</th>
                        <th className="px-3 py-2 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Method</th>
                        <th className="px-3 py-2 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {results.map((row) => (
                        <tr
                          key={row.id}
                          onClick={() => openDetailModal(row.id)}
                          className="cursor-pointer border-b border-slate-100 transition-colors hover:bg-blue-50/60 dark:border-[#2e3446]/50 dark:hover:bg-blue-500/10"
                        >
                          <td className="whitespace-nowrap px-3 py-2.5 text-xs text-slate-700 dark:text-slate-300">
                            {formatShortDate(row.detection_date, { includeYear: true })}
                          </td>
                          <td className="px-3 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                            {row.store_name}
                          </td>
                          <td className="px-3 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200">
                            {row.anomaly_type_label}
                          </td>
                          <td className="px-3 py-2.5 text-xs text-slate-600 dark:text-slate-400">
                            {row.product_name || row.transaction_id || 'Store Daily'}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                            {formatMetricValue(row)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-xs text-slate-600 dark:text-slate-400">
                            {formatExpectedValue(row)}
                          </td>
                          <td
                            className={`whitespace-nowrap px-3 py-2.5 text-xs font-semibold ${
                              row.deviation_pct >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {row.deviation_pct >= 0 ? '+' : ''}
                            {row.deviation_pct.toFixed(1)}%
                          </td>
                          <td className="px-3 py-2.5">
                            <Badge variant={SEVERITY_BADGE[row.severity] || 'neutral'}>
                              {row.severity}
                            </Badge>
                          </td>
                          <td className="px-3 py-2.5 text-xs text-slate-600 dark:text-slate-400">
                            {row.detection_method}
                          </td>
                          <td className="px-3 py-2.5">
                            <Badge variant={STATUS_BADGE[row.status] || 'neutral'}>
                              {row.status}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Controls */}
                {totalPages > 1 && (
                  <div className="no-print mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-[#2e3446]">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeftIcon className="h-3.5 w-3.5" />
                      Previous
                    </Button>
                    <span className="text-xs text-slate-600 dark:text-slate-400">
                      Page {data.page} of {totalPages}
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Next
                      <ChevronRightIcon className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}
              </Card>
            </>
          )}
        </>
      )}

      {/* Anomaly Detail & Investigation Modal */}
      {selectedId != null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Anomaly investigation details"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl dark:border-[#2e3446] dark:bg-[#1a1d27] sm:p-6">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
                  {detail?.anomaly_type_label || 'Pattern Details'}
                </h3>
                {detail && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {detail.store_name} · {formatShortDate(detail.detection_date, { includeYear: true })} · {detail.detection_method}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#222634] dark:hover:text-slate-200"
                aria-label="Close modal"
              >
                <CloseIcon className="h-5 w-5" />
              </button>
            </div>

            {detailLoading ? (
              <div className="flex items-center justify-center py-12">
                <Spinner size="lg" className="text-blue-600" />
              </div>
            ) : detail ? (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <Badge variant={SEVERITY_BADGE[detail.severity] || 'neutral'}>
                    Severity: {detail.severity}
                  </Badge>
                  <Badge variant={STATUS_BADGE[detail.status] || 'neutral'}>
                    Status: {detail.status}
                  </Badge>
                  {detail.product_name && (
                    <Badge variant="violet">Product: {detail.product_name}</Badge>
                  )}
                  {detail.transaction_id && (
                    <Badge variant="primary">Txn: {detail.transaction_id}</Badge>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-[#2e3446] dark:bg-[#222634] sm:grid-cols-3">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Actual Value</span>
                    <p className="mt-0.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                      {formatMetricValue(detail)}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Expected Baseline</span>
                    <p className="mt-0.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
                      {formatExpectedValue(detail)}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Deviation</span>
                    <p className="mt-0.5 text-sm font-bold text-rose-600 dark:text-rose-400">
                      {detail.deviation_pct >= 0 ? '+' : ''}
                      {detail.deviation_pct.toFixed(1)}%
                    </p>
                  </div>
                </div>

                <div className="space-y-2 text-sm">
                  <div>
                    <h4 className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                      Statistical Explanation
                    </h4>
                    <p className="mt-1 text-slate-700 dark:text-slate-200">{detail.explanation}</p>
                  </div>
                  {detail.historical_context && (
                    <div>
                      <h4 className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                        Historical Baseline Context
                      </h4>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                        {detail.historical_context}
                      </p>
                    </div>
                  )}
                </div>

                {isAdmin && (
                  <form
                    onSubmit={handleSaveWorkflow}
                    className="space-y-3 border-t border-slate-200 pt-4 dark:border-[#2e3446]"
                  >
                    <h4 className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                      Investigation Workflow (Admin)
                    </h4>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                          Status
                        </label>
                        <select
                          value={workflowStatus}
                          onChange={(e) => setWorkflowStatus(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
                        >
                          <option value="open">Open</option>
                          <option value="reviewed">Reviewed</option>
                          <option value="investigating">Investigating</option>
                          <option value="resolved">Resolved</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                        Investigation Notes
                      </label>
                      <textarea
                        rows={3}
                        value={workflowNotes}
                        onChange={(e) => setWorkflowNotes(e.target.value)}
                        placeholder="Record verification findings, promotional context, or follow-up actions..."
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button variant="secondary" size="sm" onClick={() => setSelectedId(null)}>
                        Close
                      </Button>
                      <Button type="submit" variant="primary" size="sm" loading={savingWorkflow}>
                        Save Status
                      </Button>
                    </div>
                  </form>
                )}

                {Array.isArray(detail.audit_logs) && detail.audit_logs.length > 0 && (
                  <div className="border-t border-slate-200 pt-3 dark:border-[#2e3446]">
                    <h4 className="mb-2 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                      Audit History
                    </h4>
                    <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                      {detail.audit_logs.map((log) => (
                        <li
                          key={log.id}
                          className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-[#222634]"
                        >
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            {log.changed_by}
                          </span>{' '}
                          changed status from <code>{log.previous_status}</code> to{' '}
                          <code>{log.new_status}</code>
                          {log.notes ? ` — "${log.notes}"` : ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
