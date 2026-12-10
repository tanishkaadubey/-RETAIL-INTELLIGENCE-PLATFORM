const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const inrPreciseFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const numberFormatter = new Intl.NumberFormat('en-IN');

const percentFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const precisePercentFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const DATE_RANGE_OPTIONS = [
  { id: '30d', label: 'Last 30 Days', days: 30 },
  { id: '90d', label: 'Last 90 Days', days: 90 },
  { id: '1y', label: 'Last Year', days: 365 },
  { id: 'all', label: 'All Time', days: null },
];

export const ADVANCED_DATE_RANGE_OPTIONS = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: '7d', label: 'Last 7 Days' },
  { id: '30d', label: 'Last 30 Days' },
  { id: '90d', label: 'Last 90 Days' },
  { id: 'this_month', label: 'This Month' },
  { id: 'prev_month', label: 'Last Month' },
  { id: 'this_year', label: 'This Year' },
  { id: 'all', label: 'All Time' },
  { id: 'custom', label: 'Custom Range' },
];

/**
 * Format a numeric value as Indian Rupees (₹).
 */
export function formatINR(value, { alwaysDecimals = false } = {}) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '₹0';
  return alwaysDecimals
    ? inrPreciseFormatter.format(num)
    : inrFormatter.format(num);
}

/**
 * Format currency compactly for chart axis ticks (K, L, Cr).
 */
export function formatCompactINR(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num === 0) return '₹0';
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';

  if (abs >= 1e7) {
    return `${sign}₹${(abs / 1e7).toFixed(1).replace(/\.0$/, '')}Cr`;
  }
  if (abs >= 1e5) {
    return `${sign}₹${(abs / 1e5).toFixed(1).replace(/\.0$/, '')}L`;
  }
  if (abs >= 1e3) {
    return `${sign}₹${(abs / 1e3).toFixed(1).replace(/\.0$/, '')}K`;
  }
  return `${sign}₹${Math.round(abs)}`;
}

/**
 * Format an integer count using Indian number grouping.
 */
export function formatNumber(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return numberFormatter.format(num);
}

/**
 * Format a percentage value with consistent Indian grouping and precision.
 */
export function formatPercent(value, { decimals = 1 } = {}) {
  if (value == null || value === '') return '—';
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  const formatter = decimals === 2 ? precisePercentFormatter : percentFormatter;
  return `${formatter.format(num)}%`;
}

/**
 * Format a YYYY-MM-DD date string into a readable short label.
 */
export function formatShortDate(isoDate, { includeYear = false } = {}) {
  if (!isoDate) return '';
  const parts = String(isoDate).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return String(isoDate);
  const [year, month, day] = parts;
  const dateObj = new Date(year, month - 1, day);
  return dateObj.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    ...(includeYear ? { year: 'numeric' } : {}),
  });
}

/**
 * Convert a local Date into YYYY-MM-DD without UTC timezone drift.
 */
export function toLocalIsoDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Compute inclusive start_date and end_date query params for a date preset.
 */
export function getDateRangeParams(presetId) {
  const option = DATE_RANGE_OPTIONS.find((item) => item.id === presetId);
  if (!option || option.days == null) {
    return {};
  }

  const end = new Date();
  const start = new Date(end);
  start.setDate(end.getDate() - (option.days - 1));

  return {
    start_date: toLocalIsoDate(start),
    end_date: toLocalIsoDate(end),
  };
}

/**
 * Compute inclusive start_date and end_date for advanced analytics presets & custom range.
 */
export function getAdvancedDateRangeParams(presetId, customStart = '', customEnd = '') {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (presetId === 'custom') {
    const out = {};
    if (customStart) out.start_date = customStart;
    if (customEnd) out.end_date = customEnd;
    return out;
  }

  if (presetId === 'today') {
    const iso = toLocalIsoDate(today);
    return { start_date: iso, end_date: iso };
  }

  if (presetId === 'yesterday') {
    const yest = new Date(today);
    yest.setDate(today.getDate() - 1);
    const iso = toLocalIsoDate(yest);
    return { start_date: iso, end_date: iso };
  }

  if (presetId === '7d' || presetId === '30d' || presetId === '90d') {
    const days = presetId === '7d' ? 7 : presetId === '30d' ? 30 : 90;
    const start = new Date(today);
    start.setDate(today.getDate() - (days - 1));
    return {
      start_date: toLocalIsoDate(start),
      end_date: toLocalIsoDate(today),
    };
  }

  if (presetId === 'this_month') {
    const start = new Date(today.getFullYear(), today.getMonth(), 1);
    return {
      start_date: toLocalIsoDate(start),
      end_date: toLocalIsoDate(today),
    };
  }

  if (presetId === 'prev_month') {
    const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const end = new Date(today.getFullYear(), today.getMonth(), 0);
    return {
      start_date: toLocalIsoDate(start),
      end_date: toLocalIsoDate(end),
    };
  }

  if (presetId === 'this_year') {
    const start = new Date(today.getFullYear(), 0, 1);
    return {
      start_date: toLocalIsoDate(start),
      end_date: toLocalIsoDate(today),
    };
  }

  return {};
}

/**
 * Format a byte count into a human-readable file size string.
 */
export function formatFileSize(bytes) {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return '0 B';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}
