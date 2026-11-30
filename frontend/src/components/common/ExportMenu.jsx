import { useEffect, useRef, useState } from 'react';
import {
  ChevronDownIcon,
  DownloadIcon,
  FileCsvIcon,
  PrinterIcon,
} from './Icons';
import { Spinner } from './UI';

export default function ExportMenu({
  onExportExcel,
  onExportCsv,
  onExportPdf,
  onPrint,
  disabled = false,
  label = 'Export',
  onStatus,
}) {
  const [open, setOpen] = useState(false);
  const [busyAction, setBusyAction] = useState(null);
  const menuRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEscape = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const runAction = async (actionKey, fn, successText) => {
    if (!fn || busyAction) return;
    setBusyAction(actionKey);
    setOpen(false);
    try {
      const result = await fn();
      if (onStatus) {
        onStatus({
          type: 'success',
          message: result?.filename
            ? `${successText} (${result.filename})`
            : successText,
        });
      }
    } catch (error) {
      if (onStatus) {
        onStatus({
          type: 'error',
          message: error?.message || 'Export failed. Please try again.',
        });
      }
    } finally {
      setBusyAction(null);
    }
  };

  const isDisabled = disabled || Boolean(busyAction);

  return (
    <div className="no-print relative inline-block" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        disabled={isDisabled}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition-colors hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-200 dark:hover:border-blue-500/40 dark:hover:bg-blue-500/10 dark:hover:text-blue-300"
      >
        {busyAction ? (
          <Spinner size="sm" className="h-3.5 w-3.5 text-blue-600" />
        ) : (
          <DownloadIcon className="h-3.5 w-3.5" />
        )}
        <span>{busyAction ? 'Exporting…' : label}</span>
        <ChevronDownIcon className="h-3.5 w-3.5 opacity-70" />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Export options"
          className="absolute left-0 z-40 mt-2 w-52 origin-top-left rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl ring-1 ring-slate-900/5 dark:border-[#2e3446] dark:bg-[#1a1d27] sm:left-auto sm:right-0 sm:origin-top-right"
        >
          {onExportExcel && (
            <button
              type="button"
              role="menuitem"
              onClick={() =>
                runAction('excel', onExportExcel, 'Excel workbook downloaded')
              }
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-emerald-50 hover:text-emerald-700 dark:text-slate-200 dark:hover:bg-emerald-500/15 dark:hover:text-emerald-300"
            >
              <FileCsvIcon className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>Export Excel (.xlsx)</span>
            </button>
          )}

          {onExportCsv && (
            <button
              type="button"
              role="menuitem"
              onClick={() =>
                runAction('csv', onExportCsv, 'CSV file downloaded')
              }
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-cyan-50 hover:text-cyan-700 dark:text-slate-200 dark:hover:bg-cyan-500/15 dark:hover:text-cyan-300"
            >
              <FileCsvIcon className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
              <span>Export CSV (.csv)</span>
            </button>
          )}

          {onExportPdf && (
            <button
              type="button"
              role="menuitem"
              onClick={() =>
                runAction('pdf', onExportPdf, 'PDF report downloaded')
              }
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-violet-50 hover:text-violet-700 dark:text-slate-200 dark:hover:bg-violet-500/15 dark:hover:text-violet-300"
            >
              <DownloadIcon className="h-4 w-4 text-violet-600 dark:text-violet-400" />
              <span>Export PDF (.pdf)</span>
            </button>
          )}

          {onPrint && (
            <div className="mt-1 border-t border-slate-100 pt-1 dark:border-[#2e3446]">
              <button
                type="button"
                role="menuitem"
                onClick={() =>
                  runAction('print', onPrint, 'Print dialog opened')
                }
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700 dark:text-slate-200 dark:hover:bg-blue-500/15 dark:hover:text-blue-300"
              >
                <PrinterIcon className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <span>Print Report</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
