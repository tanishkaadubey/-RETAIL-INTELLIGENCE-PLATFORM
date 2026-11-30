import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  generateAlerts,
  getAlertDetail,
  getAlerts,
  markAllAlertsRead,
  updateAlertStatus,
} from '../api/alertsService';
import { extractApiError } from '../api/client';
import ExportMenu from '../components/common/ExportMenu';
import {
  BellIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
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
  formatINR,
  formatNumber,
  formatShortDate,
} from '../utils/formatters';
import { formatRoleLabel, isAdminUser } from '../utils/roleUtils';

const SEVERITY_BADGE = {
  critical: 'danger',
  high: 'warning',
  medium: 'primary',
  low: 'cyan',
};

const STATUS_BADGE = {
  open: 'danger',
  reviewed: 'primary',
  resolved: 'success',
};

const ALERT_TYPE_OPTIONS = [
  { value: '', label: 'All Alert Types' },
  { value: 'revenue_drop', label: 'Revenue Drop' },
  { value: 'revenue_spike', label: 'Revenue Spike' },
  { value: 'low_performing_product', label: 'Low-Performing Product' },
  { value: 'unusual_sales_pattern', label: 'Unusual Sales Pattern' },
  { value: 'forecast_demand_change', label: 'Forecast Demand Change' },
  { value: 'store_performance_decline', label: 'Store Performance Decline' },
];

const SEVERITY_OPTIONS = [
  { value: '', label: 'All Severities' },
  { value: 'critical', label: 'Critical' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

const STATUS_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'open', label: 'Open' },
  { value: 'reviewed', label: 'Reviewed' },
  { value: 'resolved', label: 'Resolved' },
];

function isAbortError(error) {
  return error?.name === 'CanceledError' || error?.code === 'ERR_CANCELED';
}

export default function AlertsPage() {
  const user = useAuthStore((state) => state.user);
  const stores = useAuthStore((state) => state.stores);
  const selectedStoreId = useAuthStore((state) => state.selectedStoreId);
  const isAdmin = isAdminUser(user);

  const [storeFilter, setStoreFilter] = useState('');
  const [alertTypeFilter, setAlertTypeFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [readFilter, setReadFilter] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [markingRead, setMarkingRead] = useState(false);
  const [error, setError] = useState(null);
  const [statusMessage, setStatusMessage] = useState(null);

  // Detail modal state
  const [selectedAlert, setSelectedAlert] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [modalStatus, setModalStatus] = useState('open');
  const [modalIsRead, setModalIsRead] = useState(true);
  const [modalNotes, setModalNotes] = useState('');
  const [savingDetail, setSavingDetail] = useState(false);

  const abortRef = useRef(null);

  const effectiveStoreId = isAdmin
    ? storeFilter || (selectedStoreId != null ? String(selectedStoreId) : '')
    : user?.store_id != null
      ? String(user.store_id)
      : '';

  const fetchAlerts = useCallback(async () => {
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const res = await getAlerts(
        {
          store_id: effectiveStoreId,
          alert_type: alertTypeFilter,
          severity: severityFilter,
          status: statusFilter,
          is_read: readFilter,
          search: searchTerm.trim(),
          page,
          page_size: 15,
        },
        { signal: controller.signal }
      );
      setData(res);
    } catch (err) {
      if (isAbortError(err)) return;
      setError(extractApiError(err, 'Failed to load business alerts.'));
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }, [
    effectiveStoreId,
    alertTypeFilter,
    severityFilter,
    statusFilter,
    readFilter,
    searchTerm,
    page,
  ]);

  useEffect(() => {
    fetchAlerts();
    return () => abortRef.current?.abort();
  }, [fetchAlerts]);

  const handleGenerate = async () => {
    setGenerating(true);
    setError(null);
    try {
      const res = await generateAlerts(effectiveStoreId ? { store_id: effectiveStoreId } : {});
      setStatusMessage({
        type: 'success',
        message: `Analyzed ${res.stores_analyzed} store(s): ${res.created} new alert(s) created, ${res.updated} updated.`,
      });
      setPage(1);
      await fetchAlerts();
    } catch (err) {
      setError(extractApiError(err, 'Failed to generate business alerts.'));
    } finally {
      setGenerating(false);
    }
  };

  const handleMarkAllRead = async () => {
    setMarkingRead(true);
    setError(null);
    try {
      const res = await markAllAlertsRead();
      setStatusMessage({
        type: 'success',
        message: `${res.marked_read || 0} alert(s) marked as read.`,
      });
      await fetchAlerts();
    } catch (err) {
      setError(extractApiError(err, 'Failed to mark alerts as read.'));
    } finally {
      setMarkingRead(false);
    }
  };

  const openAlertModal = async (alertRow) => {
    setSelectedAlert(alertRow);
    setDetailLoading(true);
    setModalStatus(alertRow.status || 'open');
    setModalIsRead(true);
    setModalNotes(alertRow.notes || '');
    try {
      const detail = await getAlertDetail(alertRow.id);
      setSelectedAlert(detail);
      setModalStatus(detail.status || 'open');
      setModalIsRead(detail.is_read ?? true);
      setModalNotes(detail.notes || '');
      // Auto-mark as read on open if unread
      if (!detail.is_read) {
        const updated = await updateAlertStatus(detail.id, { is_read: true });
        setSelectedAlert(updated);
        setModalIsRead(true);
        fetchAlerts();
      }
    } catch (err) {
      setError(extractApiError(err, 'Failed to load alert details.'));
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSaveModal = async () => {
    if (!selectedAlert) return;
    setSavingDetail(true);
    try {
      const updated = await updateAlertStatus(selectedAlert.id, {
        status: modalStatus,
        is_read: modalIsRead,
        notes: modalNotes,
      });
      setSelectedAlert(updated);
      setStatusMessage({ type: 'success', message: 'Alert updated successfully.' });
      await fetchAlerts();
    } catch (err) {
      setError(extractApiError(err, 'Failed to update alert.'));
    } finally {
      setSavingDetail(false);
    }
  };

  const kpis = data?.kpis || {};
  const results = useMemo(() => data?.results || [], [data]);
  const totalPages = data?.total_pages || 1;
  const totalCount = data?.count || 0;

  const scopeLabel = useMemo(() => {
    if (!effectiveStoreId) return isAdmin ? 'all_stores' : user?.store_name || 'store';
    const found = stores.find((s) => String(s.id) === String(effectiveStoreId));
    return found?.name || 'store';
  }, [effectiveStoreId, isAdmin, stores, user?.store_name]);

  const exportColumns = useMemo(
    () => [
      { key: 'detection_date', label: 'Detection Date' },
      { key: 'store_name', label: 'Store' },
      { key: 'title', label: 'Title' },
      { key: 'alert_type_label', label: 'Alert Type' },
      { key: 'severity', label: 'Severity' },
      { key: 'status', label: 'Status' },
      { key: 'actual_value', label: 'Actual Value' },
      { key: 'expected_value', label: 'Expected Value' },
      { key: 'deviation_pct', label: 'Deviation (%)' },
    ],
    []
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Business Alerts Center"
        description="Automated alerts from real sales anomalies, low-performing products, and forecast demand shifts."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge variant={isAdmin ? 'primary' : 'neutral'}>
              {formatRoleLabel(user?.role)}
            </Badge>
            <ExportMenu
              disabled={loading || results.length === 0}
              onExportCsv={() =>
                exportToCsv({
                  filename: buildExportFilename('business_alerts', scopeLabel, 'csv'),
                  columns: exportColumns,
                  rows: results,
                })
              }
              onExportExcel={() =>
                exportToExcel({
                  filename: buildExportFilename('business_alerts', scopeLabel, 'xlsx'),
                  sheets: [{ name: 'Alerts', columns: exportColumns, rows: results }],
                })
              }
              onExportPdf={() =>
                exportToPdf({
                  filename: buildExportFilename('business_alerts', scopeLabel, 'pdf'),
                  title: 'Business Alerts Report',
                  subtitle: `Scope: ${scopeLabel.replace(/_/g, ' ')} | Generated ${getExportDateStamp()}`,
                  kpis: [
                    { label: 'Total Alerts', value: formatNumber(kpis.total) },
                    { label: 'Unread', value: formatNumber(kpis.unread_count) },
                    { label: 'Critical / High', value: formatNumber((kpis.critical || 0) + (kpis.high || 0)) },
                    { label: 'Open', value: formatNumber(kpis.open_count) },
                  ],
                  table: { title: 'Active Business Alerts', columns: exportColumns, rows: results },
                })
              }
              onPrint={() => triggerPrintReport()}
              onStatus={setStatusMessage}
            />
            <Button
              variant="secondary"
              size="sm"
              onClick={handleMarkAllRead}
              disabled={markingRead || (kpis.unread_count || 0) === 0}
            >
              {markingRead ? 'Marking…' : 'Mark All Read'}
            </Button>
            <Button variant="primary" size="sm" onClick={handleGenerate} disabled={generating}>
              <RefreshIcon className={`h-4 w-4 ${generating ? 'animate-spin' : ''}`} />
              {generating ? 'Generating…' : 'Generate Alerts'}
            </Button>
          </div>
        }
      />

      {statusMessage && (
        <Alert
          type={statusMessage.type}
          message={statusMessage.message}
          onClose={() => setStatusMessage(null)}
        />
      )}

      {error && <Alert type="error" message={error} onClose={() => setError(null)} />}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-[#2e3446] dark:bg-[#1a1d27]">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Total Alerts
          </p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-50">
            {formatNumber(kpis.total)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {formatNumber(kpis.unread_count)} unread
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-[#2e3446] dark:bg-[#1a1d27]">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Critical & High
          </p>
          <p className="mt-1.5 text-2xl font-bold text-rose-600 dark:text-rose-400">
            {formatNumber((kpis.critical || 0) + (kpis.high || 0))}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {kpis.critical || 0} critical, {kpis.high || 0} high
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-[#2e3446] dark:bg-[#1a1d27]">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Open Alerts
          </p>
          <p className="mt-1.5 text-2xl font-bold text-amber-600 dark:text-amber-400">
            {formatNumber(kpis.open_count)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {formatNumber(kpis.reviewed_count)} reviewed
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-[#2e3446] dark:bg-[#1a1d27]">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Resolved
          </p>
          <p className="mt-1.5 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {formatNumber(kpis.resolved_count)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Closed with audit trail</p>
        </div>
      </div>

      {/* Filters */}
      <Card title="Filter Alerts" subtitle="Filter by store, alert type, severity, status, or keyword">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          {isAdmin && (
            <select
              value={storeFilter}
              onChange={(e) => {
                setStoreFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-800 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
            >
              <option value="">All Stores</option>
              {stores.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.name}
                </option>
              ))}
            </select>
          )}

          <select
            value={alertTypeFilter}
            onChange={(e) => {
              setAlertTypeFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-800 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
          >
            {ALERT_TYPE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>

          <select
            value={severityFilter}
            onChange={(e) => {
              setSeverityFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-800 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
          >
            {SEVERITY_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-800 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
          >
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>

          <select
            value={readFilter}
            onChange={(e) => {
              setReadFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-800 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
          >
            <option value="">All Read States</option>
            <option value="false">Unread Only</option>
            <option value="true">Read Only</option>
          </select>

          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
            placeholder="Search alerts…"
            className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
          />
        </div>
      </Card>

      {/* Alerts Table */}
      <Card
        title="Alerts Feed"
        subtitle={`Showing ${results.length} of ${totalCount} alert(s)`}
      >
        {loading && !data ? (
          <div className="flex min-h-[240px] items-center justify-center">
            <Spinner size="lg" className="text-blue-600" />
          </div>
        ) : results.length === 0 ? (
          <EmptyState
            icon={BellIcon}
            title="No alerts match your filters"
            description='Click "Generate Alerts" to scan latest sales anomalies, product performance, and demand forecasts.'
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm dark:divide-[#2e3446]">
                <thead>
                  <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-4">Date</th>
                    <th className="py-2.5 pr-4">Store</th>
                    <th className="py-2.5 pr-4">Alert</th>
                    <th className="py-2.5 pr-4">Type</th>
                    <th className="py-2.5 pr-4">Severity</th>
                    <th className="py-2.5 pr-4 text-right">Actual / Expected</th>
                    <th className="py-2.5 pr-4 text-right">Deviation</th>
                    <th className="py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#252a38]">
                  {results.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => openAlertModal(item)}
                      className={`cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-[#222634] ${
                        !item.is_read ? 'bg-blue-50/40 dark:bg-blue-500/5' : ''
                      }`}
                    >
                      <td className="whitespace-nowrap py-3 pr-4 text-xs text-slate-600 dark:text-slate-300">
                        {formatShortDate(item.detection_date)}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4 font-medium text-slate-900 dark:text-slate-100">
                        {item.store_name}
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-2">
                          {!item.is_read && (
                            <span className="h-2 w-2 shrink-0 rounded-full bg-blue-600" />
                          )}
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {item.title}
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4 text-xs text-slate-500 dark:text-slate-400">
                        {item.alert_type_label}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4">
                        <Badge variant={SEVERITY_BADGE[item.severity] || 'neutral'}>
                          {item.severity}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4 text-right text-xs text-slate-700 dark:text-slate-300">
                        {item.actual_value != null ? formatINR(item.actual_value) : '—'}
                        <span className="mx-1 text-slate-400">/</span>
                        {item.expected_value != null ? formatINR(item.expected_value) : '—'}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4 text-right text-xs font-semibold">
                        {item.deviation_pct != null ? (
                          <span
                            className={
                              item.deviation_pct >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }
                          >
                            {item.deviation_pct > 0 ? '+' : ''}
                            {item.deviation_pct.toFixed(1)}%
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="whitespace-nowrap py-3">
                        <Badge variant={STATUS_BADGE[item.status] || 'neutral'}>
                          {item.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600 dark:border-[#2e3446] dark:text-slate-400">
              <span>
                Page {page} of {totalPages} ({totalCount} total)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeftIcon className="h-4 w-4" /> Prev
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next <ChevronRightIcon className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>

      {/* Alert Detail Modal */}
      {selectedAlert && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl dark:border-[#2e3446] dark:bg-[#1a1d27] sm:p-6">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-[#2e3446]">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={SEVERITY_BADGE[selectedAlert.severity] || 'neutral'}>
                    {selectedAlert.severity}
                  </Badge>
                  <Badge variant={STATUS_BADGE[selectedAlert.status] || 'neutral'}>
                    {selectedAlert.status}
                  </Badge>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {selectedAlert.store_name} · {formatShortDate(selectedAlert.detection_date)}
                  </span>
                </div>
                <h3 className="mt-2 text-lg font-semibold text-slate-900 dark:text-slate-50">
                  {selectedAlert.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAlert(null)}
                aria-label="Close alert detail"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#222634] dark:hover:text-slate-200"
              >
                <CloseIcon className="h-5 w-5" />
              </button>
            </div>

            {detailLoading ? (
              <div className="flex justify-center py-10">
                <Spinner size="md" className="text-blue-600" />
              </div>
            ) : (
              <div className="mt-4 space-y-5">
                <p className="text-sm text-slate-700 dark:text-slate-200">
                  {selectedAlert.description}
                </p>

                <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200/80 bg-slate-50 p-3.5 text-xs dark:border-[#2e3446] dark:bg-[#222634] sm:grid-cols-3">
                  <div>
                    <span className="block text-slate-500 dark:text-slate-400">Actual</span>
                    <span className="mt-0.5 block text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {selectedAlert.actual_value != null
                        ? formatINR(selectedAlert.actual_value)
                        : 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="block text-slate-500 dark:text-slate-400">Expected</span>
                    <span className="mt-0.5 block text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {selectedAlert.expected_value != null
                        ? formatINR(selectedAlert.expected_value)
                        : 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="block text-slate-500 dark:text-slate-400">Deviation</span>
                    <span className="mt-0.5 block text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {selectedAlert.deviation_pct != null
                        ? `${selectedAlert.deviation_pct > 0 ? '+' : ''}${selectedAlert.deviation_pct.toFixed(1)}%`
                        : 'N/A'}
                    </span>
                  </div>
                </div>

                {/* Status Management */}
                <div className="space-y-3 rounded-xl border border-slate-200/80 p-4 dark:border-[#2e3446]">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Manage Alert Status
                  </h4>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                        Status
                      </label>
                      <select
                        value={modalStatus}
                        onChange={(e) => setModalStatus(e.target.value)}
                        className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-800 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
                      >
                        <option value="open">Open</option>
                        <option value="reviewed">Reviewed</option>
                        <option value="resolved">Resolved</option>
                      </select>
                    </div>
                    <div className="flex items-end pb-1.5">
                      <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                        <input
                          type="checkbox"
                          checked={modalIsRead}
                          onChange={(e) => setModalIsRead(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600"
                        />
                        Mark as read
                      </label>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                      Resolution / Investigation Notes
                    </label>
                    <textarea
                      rows={3}
                      value={modalNotes}
                      onChange={(e) => setModalNotes(e.target.value)}
                      placeholder="Add investigation notes or action taken…"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-sm text-slate-800 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-100"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button variant="secondary" size="sm" onClick={() => setSelectedAlert(null)}>
                      Close
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={handleSaveModal}
                      disabled={savingDetail}
                    >
                      {savingDetail ? 'Saving…' : 'Save Changes'}
                    </Button>
                  </div>
                </div>

                {/* Audit History */}
                {selectedAlert.audit_logs?.length > 0 && (
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Audit History
                    </h4>
                    <div className="space-y-2">
                      {selectedAlert.audit_logs.map((log) => (
                        <div
                          key={log.id}
                          className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs dark:border-[#2e3446] dark:bg-[#222634]"
                        >
                          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                            <span className="font-medium text-slate-700 dark:text-slate-200">
                              {log.changed_by}
                            </span>
                            <span>{new Date(log.changed_at).toLocaleString()}</span>
                          </div>
                          <p className="mt-0.5 text-slate-700 dark:text-slate-300">
                            Status: {log.previous_status} → <strong>{log.new_status}</strong>
                            {log.notes ? ` — ${log.notes}` : ''}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
