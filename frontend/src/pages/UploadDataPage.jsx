import { useCallback, useRef, useState } from 'react';
import { extractApiError } from '../api/client';
import { uploadSalesCsv } from '../api/dataService';
import ExportMenu from '../components/common/ExportMenu';
import {
  AlertCircleIcon,
  AlertTriangleIcon,
  CheckCircleIcon,
  FileCsvIcon,
  RefreshIcon,
  TrashIcon,
  UploadIcon,
} from '../components/common/Icons';
import {
  Alert,
  Badge,
  Button,
  Card,
  PageHeader,
  Spinner,
} from '../components/common/UI';
import {
  buildExportFilename,
  exportToCsv,
  exportToExcel,
  exportToPdf,
  getExportDateStamp,
  triggerPrintReport,
} from '../utils/exportUtils';
import { formatFileSize, formatNumber } from '../utils/formatters';

// ─── Constants ────────────────────────────────────────────────────────────────

const REQUIRED_COLUMNS = [
  'transaction_id',
  'store',
  'product',
  'category',
  'quantity',
  'amount',
  'sale_date',
];

const MAX_FILE_SIZE_MB = 20;
const MAX_FILE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;

// ─── Sub-components ───────────────────────────────────────────────────────────

function SectionLabel({ children }) {
  return (
    <p className="mb-0.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
      {children}
    </p>
  );
}

function StatBox({ label, value, variant = 'neutral' }) {
  const styles = {
    neutral: 'bg-slate-50 border-slate-200 text-slate-700 dark:bg-[#222634] dark:border-[#2e3446] dark:text-slate-200',
    success: 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300',
    warning: 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-500/15 dark:border-amber-500/30 dark:text-amber-300',
    error: 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-300',
  };

  return (
    <div
      className={`flex flex-col items-center rounded-xl border px-4 py-3 text-center ${styles[variant] || styles.neutral}`}
    >
      <span className="text-2xl font-bold">{formatNumber(value)}</span>
      <span className="mt-0.5 text-xs font-medium">{label}</span>
    </div>
  );
}

function IssueTable({ rows, variant }) {
  const isError = variant === 'error';
  const tableStyles = {
    header: isError
      ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
      : 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
    rowHover: isError
      ? 'hover:bg-rose-50/60 dark:hover:bg-rose-500/10'
      : 'hover:bg-amber-50/60 dark:hover:bg-amber-500/10',
    icon: isError ? 'text-rose-500 dark:text-rose-400' : 'text-amber-500 dark:text-amber-400',
    badge: isError
      ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
      : 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300',
  };

  const Icon = isError ? AlertCircleIcon : AlertTriangleIcon;

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-[#2e3446]">
      <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-[#2e3446]">
        <thead className={tableStyles.header}>
          <tr>
            <th className="whitespace-nowrap px-4 py-2.5 font-semibold uppercase tracking-wider">
              Row #
            </th>
            <th className="whitespace-nowrap px-4 py-2.5 font-semibold uppercase tracking-wider">
              Field
            </th>
            <th className="whitespace-nowrap px-4 py-2.5 font-semibold uppercase tracking-wider">
              Message
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white dark:divide-[#2e3446]/60 dark:bg-[#1a1d27]">
          {rows.map((item, idx) => (
            <tr
              key={`${item.row ?? idx}-${item.field}-${idx}`}
              className={`transition-colors ${tableStyles.rowHover}`}
            >
              <td className="whitespace-nowrap px-4 py-2.5">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 font-mono font-semibold ${tableStyles.badge}`}
                >
                  <Icon className={`h-3 w-3 ${tableStyles.icon}`} />
                  {item.row ?? '—'}
                </span>
              </td>
              <td className="whitespace-nowrap px-4 py-2.5">
                <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700 dark:bg-[#222634] dark:text-slate-300">
                  {item.field ?? '—'}
                </code>
              </td>
              <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">{item.message}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function UploadResults({ result, onReset }) {
  const [exportStatus, setExportStatus] = useState(null);
  const hasErrors = result.errors?.length > 0;
  const hasWarnings = result.warnings?.length > 0;
  const isSuccess = !hasErrors;

  const combinedIssues = [
    ...(result.errors || []).map((e) => ({ severity: 'Error', ...e })),
    ...(result.warnings || []).map((w) => ({ severity: 'Warning', ...w })),
  ];

  const handleExportExcel = () => {
    const sheets = [
      {
        name: 'Summary',
        columns: [
          { key: 'metric', label: 'Metric' },
          { key: 'value', label: 'Value' },
        ],
        rows: [
          { metric: 'Status', value: isSuccess ? 'Success' : 'Rejected' },
          { metric: 'Rows Read', value: result.rows_read ?? 0 },
          { metric: 'Inserted', value: result.inserted ?? 0 },
          { metric: 'Skipped Duplicates', value: result.skipped_duplicates ?? 0 },
          { metric: 'Errors', value: result.errors?.length ?? 0 },
          { metric: 'Warnings', value: result.warnings?.length ?? 0 },
        ],
      },
    ];
    if (hasErrors) {
      sheets.push({
        name: 'Errors',
        columns: [
          { key: 'row', label: 'Row #' },
          { key: 'field', label: 'Field' },
          { key: 'message', label: 'Message' },
        ],
        rows: result.errors,
      });
    }
    if (hasWarnings) {
      sheets.push({
        name: 'Warnings',
        columns: [
          { key: 'row', label: 'Row #' },
          { key: 'field', label: 'Field' },
          { key: 'message', label: 'Message' },
        ],
        rows: result.warnings,
      });
    }
    return exportToExcel({
      filename: buildExportFilename('upload_validation', 'report', 'xlsx'),
      sheets,
    });
  };

  const handleExportCsv = () =>
    exportToCsv({
      filename: buildExportFilename('upload_validation', 'errors', 'csv'),
      columns: [
        { key: 'severity', label: 'Severity' },
        { key: 'row', label: 'Row #' },
        { key: 'field', label: 'Field' },
        { key: 'message', label: 'Message' },
      ],
      rows: combinedIssues,
    });

  const handleExportPdf = () =>
    exportToPdf({
      filename: buildExportFilename('upload_validation', 'report', 'pdf'),
      title: 'CSV Upload Validation Report',
      subtitle: isSuccess ? 'Import completed' : 'Upload rejected due to validation errors',
      metadata: [
        { label: 'Status', value: isSuccess ? 'Success' : 'Rejected' },
        { label: 'Generated', value: getExportDateStamp() },
      ],
      kpis: [
        { label: 'Rows Read', value: formatNumber(result.rows_read ?? 0) },
        { label: 'Inserted', value: formatNumber(result.inserted ?? 0) },
        { label: 'Skipped', value: formatNumber(result.skipped_duplicates ?? 0) },
        { label: 'Errors', value: formatNumber(result.errors?.length ?? 0) },
      ],
      sections: [
        ...(hasErrors
          ? [
              {
                title: 'Validation Errors',
                columns: [
                  { key: 'row', label: 'Row #' },
                  { key: 'field', label: 'Field' },
                  { key: 'message', label: 'Message' },
                ],
                rows: result.errors,
              },
            ]
          : []),
        ...(hasWarnings
          ? [
              {
                title: 'Warnings',
                columns: [
                  { key: 'row', label: 'Row #' },
                  { key: 'field', label: 'Field' },
                  { key: 'message', label: 'Message' },
                ],
                rows: result.warnings,
              },
            ]
          : []),
      ],
    });

  return (
    <Card className="space-y-6">
      {/* Summary Stats */}
      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {isSuccess ? (
              <CheckCircleIcon className="h-5 w-5 text-emerald-500" />
            ) : (
              <AlertCircleIcon className="h-5 w-5 text-rose-500" />
            )}
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              {isSuccess ? 'Upload Complete' : 'Upload Rejected — Validation Errors'}
            </h3>
            <Badge variant={isSuccess ? 'success' : 'danger'}>
              {isSuccess ? 'Success' : `${result.errors.length} Errors`}
            </Badge>
          </div>
          <div className="flex items-center gap-2 no-print">
            <ExportMenu
              onExportExcel={handleExportExcel}
              onExportCsv={combinedIssues.length > 0 ? handleExportCsv : undefined}
              onExportPdf={handleExportPdf}
              onPrint={triggerPrintReport}
              onStatus={setExportStatus}
            />
            <Button variant="secondary" size="sm" onClick={onReset}>
              <RefreshIcon className="h-3.5 w-3.5" />
              Upload Another
            </Button>
          </div>
        </div>

        {exportStatus && (
          <Alert
            variant={exportStatus.type === 'error' ? 'error' : 'success'}
            className="mb-3 no-print"
          >
            {exportStatus.message}
          </Alert>
        )}

        {isSuccess ? (
          <Alert variant="success">
            {result.inserted > 0
              ? `Successfully imported ${formatNumber(result.inserted)} new sale record${result.inserted !== 1 ? 's' : ''} into the database.`
              : 'File processed with no errors. No new records were inserted (all rows already exist).'}
          </Alert>
        ) : (
          <Alert variant="error">
            The import was aborted — no records were saved. Fix all errors in
            your CSV and re-upload.
          </Alert>
        )}
      </div>

      <div className="grid grid-cols-3 gap-3">
        <StatBox label="Rows Read" value={result.rows_read ?? 0} />
        <StatBox
          label="Inserted"
          value={result.inserted ?? 0}
          variant={result.inserted > 0 ? 'success' : 'neutral'}
        />
        <StatBox
          label="Skipped (Duplicates)"
          value={result.skipped_duplicates ?? 0}
          variant={result.skipped_duplicates > 0 ? 'warning' : 'neutral'}
        />
      </div>

      {/* Errors Table */}
      {hasErrors && (
        <div>
          <div className="mb-2 flex items-center gap-2">
            <SectionLabel>Validation Errors</SectionLabel>
            <span className="inline-flex items-center rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
              {result.errors.length}
            </span>
          </div>
          <IssueTable rows={result.errors} variant="error" />
        </div>
      )}

      {/* Warnings Table */}
      {hasWarnings && (
        <div>
          <div className="mb-2 flex items-center gap-2">
            <SectionLabel>Warnings</SectionLabel>
            <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
              {result.warnings.length}
            </span>
          </div>
          <p className="mb-2 text-xs text-slate-500 dark:text-slate-400">
            Warnings do not prevent import — data was still saved with these
            notes.
          </p>
          <IssueTable rows={result.warnings} variant="warning" />
        </div>
      )}
    </Card>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function UploadDataPage() {
  const fileInputRef = useRef(null);

  const [selectedFile, setSelectedFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState('');

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [apiError, setApiError] = useState('');

  const [result, setResult] = useState(null);

  // ── File validation ──────────────────────────────────────────────────────

  const validateFile = useCallback((file) => {
    if (!file) return 'No file selected.';
    if (!file.name.toLowerCase().endsWith('.csv')) {
      return `"${file.name}" is not a CSV file. Only .csv files are accepted.`;
    }
    if (file.size === 0) {
      return 'The selected file is empty.';
    }
    if (file.size > MAX_FILE_BYTES) {
      return `File is too large (${formatFileSize(file.size)}). Maximum allowed size is ${MAX_FILE_SIZE_MB} MB.`;
    }
    return '';
  }, []);

  const handleFileSelect = useCallback(
    (file) => {
      if (!file) return;
      const error = validateFile(file);
      if (error) {
        setFileError(error);
        setSelectedFile(null);
        return;
      }
      setSelectedFile(file);
      setFileError('');
      setApiError('');
      setResult(null);
      setUploadProgress(0);
    },
    [validateFile]
  );

  // ── Drag & Drop handlers ─────────────────────────────────────────────────

  const handleDragEnter = useCallback((event) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(true);
  }, []);

  const handleDragOver = useCallback((event) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((event) => {
    event.preventDefault();
    event.stopPropagation();
    // Only leave if exiting the drop zone entirely
    if (!event.currentTarget.contains(event.relatedTarget)) {
      setIsDragging(false);
    }
  }, []);

  const handleDrop = useCallback(
    (event) => {
      event.preventDefault();
      event.stopPropagation();
      setIsDragging(false);
      const file = event.dataTransfer?.files?.[0];
      handleFileSelect(file);
    },
    [handleFileSelect]
  );

  const handleInputChange = useCallback(
    (event) => {
      const file = event.target.files?.[0];
      handleFileSelect(file);
      // Reset input so the same file can be re-selected after clearing
      event.target.value = '';
    },
    [handleFileSelect]
  );

  const handleRemoveFile = useCallback(() => {
    setSelectedFile(null);
    setFileError('');
    setApiError('');
    setResult(null);
    setUploadProgress(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  // ── Upload ───────────────────────────────────────────────────────────────

  const handleUpload = useCallback(async () => {
    if (!selectedFile || uploading) return;

    setUploading(true);
    setApiError('');
    setResult(null);
    setUploadProgress(0);

    try {
      const data = await uploadSalesCsv(selectedFile, {
        onProgress: (pct) => setUploadProgress(pct),
      });
      setResult(data);
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } catch (error) {
      if (error.response?.status === 400 && error.response?.data) {
        // Backend returned a structured validation failure
        setResult(error.response.data);
      } else {
        setApiError(
          extractApiError(
            error,
            'Upload failed. Check your network connection and try again.'
          )
        );
      }
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  }, [selectedFile, uploading]);

  const handleReset = useCallback(() => {
    setResult(null);
    setSelectedFile(null);
    setApiError('');
    setFileError('');
    setUploadProgress(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  // ── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      <PageHeader
        title="Upload Sales Data"
        description="Import retail sales records from a CSV batch file into the platform."
        badge={<Badge variant="primary">Admin Only</Badge>}
      />

      {/* Show results panel if we have a result, otherwise show the upload interface */}
      {result ? (
        <UploadResults result={result} onReset={handleReset} />
      ) : (
        <>
          {/* Global API error (non-400) */}
          {apiError && (
            <Alert variant="error" title="Upload failed">
              {apiError}
            </Alert>
          )}

          {/* Upload card */}
          <Card className="space-y-5">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Select Sales CSV
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Maximum file size: {MAX_FILE_SIZE_MB} MB. Only .csv files are
                accepted.
              </p>
            </div>

            {/* Drag-and-drop zone */}
            <div
              role="button"
              tabIndex={0}
              aria-label="Drop CSV file here or click to browse"
              onDragEnter={handleDragEnter}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => !selectedFile && fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !selectedFile) {
                  fileInputRef.current?.click();
                }
              }}
              className={`relative flex min-h-[180px] cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed transition-all ${
                isDragging
                  ? 'border-blue-500 bg-blue-50/70 ring-2 ring-blue-500/25 dark:bg-blue-500/10'
                  : selectedFile
                  ? 'border-emerald-400 bg-emerald-50/40 cursor-default dark:border-emerald-500/50 dark:bg-emerald-500/10'
                  : fileError
                  ? 'border-rose-400 bg-rose-50/40 dark:border-rose-500/50 dark:bg-rose-500/10'
                  : 'border-slate-300 bg-slate-50/60 hover:border-blue-400 hover:bg-blue-50/30 dark:border-[#2e3446] dark:bg-[#222634]/60 dark:hover:border-blue-500/50 dark:hover:bg-blue-500/10'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                onChange={handleInputChange}
                aria-hidden="true"
                className="sr-only"
                tabIndex={-1}
              />

              {selectedFile ? (
                /* ── Selected file display ── */
                <div className="flex w-full max-w-sm flex-col items-center gap-3 px-6">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400">
                    <FileCsvIcon className="h-6 w-6" />
                  </div>
                  <div className="w-full min-w-0 text-center">
                    <p
                      className="truncate text-sm font-semibold text-slate-900 dark:text-slate-50"
                      title={selectedFile.name}
                    >
                      {selectedFile.name}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {formatFileSize(selectedFile.size)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveFile();
                    }}
                    aria-label="Remove selected file"
                    className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 dark:border-rose-800/60 dark:bg-[#1a1d27] dark:text-rose-400 dark:hover:bg-rose-900/20"
                  >
                    <TrashIcon className="h-3.5 w-3.5" />
                    Remove file
                  </button>
                </div>
              ) : (
                /* ── Empty / drag state ── */
                <div className="flex flex-col items-center gap-3 px-6 text-center">
                  <div
                    className={`flex h-12 w-12 items-center justify-center rounded-xl transition-colors ${
                      isDragging
                        ? 'bg-blue-100 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400'
                        : fileError
                        ? 'bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400'
                        : 'bg-slate-200 text-slate-500 dark:bg-[#2e3446] dark:text-slate-400'
                    }`}
                  >
                    <UploadIcon className="h-6 w-6" />
                  </div>

                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                      {isDragging
                        ? 'Drop your CSV file here'
                        : 'Drag and drop your CSV file'}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      or{' '}
                      <span className="cursor-pointer font-medium text-blue-600 underline underline-offset-2 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300">
                        browse to select a file
                      </span>
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* File validation error */}
            {fileError && (
              <Alert variant="error">{fileError}</Alert>
            )}

            {/* Upload progress bar */}
            {uploading && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 text-blue-700 dark:text-blue-300">
                    <Spinner size="sm" className="text-blue-600 dark:text-blue-400" />
                    Uploading and validating…
                  </span>
                  <span className="font-semibold text-blue-700 dark:text-blue-300">
                    {uploadProgress}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#222634]">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all duration-300"
                    style={{ width: `${uploadProgress}%` }}
                    role="progressbar"
                    aria-valuenow={uploadProgress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  />
                </div>
              </div>
            )}

            {/* Upload button */}
            <div className="flex items-center justify-end gap-3">
              {selectedFile && !uploading && (
                <Button
                  variant="ghost"
                  size="md"
                  onClick={handleRemoveFile}
                >
                  Cancel
                </Button>
              )}
              <Button
                variant="primary"
                size="md"
                disabled={!selectedFile || uploading}
                loading={uploading}
                onClick={handleUpload}
              >
                {uploading ? 'Uploading…' : 'Upload CSV'}
              </Button>
            </div>
          </Card>

          {/* Required columns reference card */}
          <Card className="space-y-3">
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Required CSV Columns
              </h4>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Your CSV header row must contain exactly these column names
                (case-sensitive). Extra columns are ignored.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {REQUIRED_COLUMNS.map((col) => (
                <code
                  key={col}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-mono font-medium text-blue-700 dark:border-[#2e3446] dark:bg-[#222634] dark:text-blue-300"
                >
                  {col}
                </code>
              ))}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-[#2e3446] dark:bg-[#222634]">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Example CSV
              </p>
              <pre className="overflow-x-auto text-[11px] leading-relaxed text-slate-700 dark:text-slate-300">
                {`transaction_id,store,product,category,quantity,amount,sale_date
TXN1001,Indore,Samsung Galaxy S24,Phones,1,69999.00,2026-01-15
TXN1002,Bhopal,USB-C Cable 2m,Accessories,3,599.00,2026-01-15
TXN1003,Jabalpur,Sony WH-1000XM5,Audio,1,24990.00,2026-01-16`}
              </pre>
            </div>

            <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
              <p className="font-medium text-slate-800 dark:text-slate-200">Validation rules:</p>
              <ul className="list-inside list-disc space-y-1 text-slate-500 dark:text-slate-400">
                <li>
                  <code className="text-slate-700 dark:text-slate-300">transaction_id</code> —
                  Any non-empty string. Rows sharing a transaction_id belong
                  to the same basket.
                </li>
                <li>
                  <code className="text-slate-700 dark:text-slate-300">store</code> — Store name
                  (case-insensitive match against existing stores; new stores
                  are created automatically).
                </li>
                <li>
                  <code className="text-slate-700 dark:text-slate-300">amount</code> — Positive
                  decimal (₹). Values above ₹1,00,000 trigger a warning but
                  are still accepted.
                </li>
                <li>
                  <code className="text-slate-700 dark:text-slate-300">quantity</code> — Positive
                  integer.
                </li>
                <li>
                  <code className="text-slate-700 dark:text-slate-300">sale_date</code> — Format{' '}
                  <code className="text-slate-700 dark:text-slate-300">YYYY-MM-DD</code>. Future
                  dates are rejected.
                </li>
                <li>
                  Duplicate rows (same transaction_id + product) are silently
                  skipped on re-upload.
                </li>
              </ul>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
