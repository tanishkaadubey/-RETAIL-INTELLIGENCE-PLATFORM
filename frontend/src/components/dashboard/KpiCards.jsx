import {
  formatINR,
  formatNumber,
} from '../../utils/formatters';
import {
  PackageIcon,
  RefreshIcon,
  RupeeIcon,
  ShoppingBagIcon,
  TrendingUpIcon,
} from '../common/Icons';
import { Alert, Badge, Button, Card, MetricCard } from '../common/UI';

const KPI_CONFIG = [
  {
    key: 'total_sales',
    label: 'Total Revenue',
    icon: RupeeIcon,
    iconBg: 'bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400',
    accentBorder: 'border-t-2 border-t-[#2563EB]',
    format: (val) => formatINR(val, { alwaysDecimals: false }),
    sublabel: 'Gross sales revenue',
  },
  {
    key: 'order_count',
    label: 'Total Orders',
    icon: ShoppingBagIcon,
    iconBg: 'bg-cyan-50 text-cyan-600 dark:bg-cyan-500/15 dark:text-cyan-400',
    accentBorder: 'border-t-2 border-t-[#06B6D4]',
    format: (val) => formatNumber(val),
    sublabel: 'Distinct transactions',
  },
  {
    key: 'average_transaction_value',
    label: 'Average Transaction Value',
    icon: TrendingUpIcon,
    iconBg: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400',
    accentBorder: 'border-t-2 border-t-[#10B981]',
    format: (val) => formatINR(val, { alwaysDecimals: true }),
    sublabel: 'Revenue per order',
  },
  {
    key: 'total_items_sold',
    label: 'Units Sold',
    icon: PackageIcon,
    iconBg: 'bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400',
    accentBorder: 'border-t-2 border-t-[#8B5CF6]',
    format: (val) => formatNumber(val),
    sublabel: 'Total item quantity',
  },
];

export default function KpiCards({ data, loading, error, onRetry }) {
  if (error) {
    return (
      <Alert
        variant="error"
        title="Unable to load KPI summary"
        action={
          <Button variant="secondary" size="sm" onClick={onRetry}>
            <RefreshIcon className="h-3.5 w-3.5" />
            Retry
          </Button>
        }
      >
        {error}
      </Alert>
    );
  }

  if (loading && !data) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {KPI_CONFIG.map((item) => (
          <Card key={item.key} className="min-h-[132px] animate-pulse space-y-3">
            <div className="flex items-center justify-between">
              <div className="h-3.5 w-28 rounded bg-slate-200 dark:bg-[#222634]" />
              <div className="h-9 w-9 rounded-lg bg-slate-100 dark:bg-[#222634]" />
            </div>
            <div className="h-7 w-32 rounded bg-slate-200 dark:bg-[#222634]" />
            <div className="h-3 w-24 rounded bg-slate-100 dark:bg-[#222634]" />
          </Card>
        ))}
      </div>
    );
  }

  const summary = data || {
    total_sales: 0,
    order_count: 0,
    average_transaction_value: 0,
    total_items_sold: 0,
  };
  const isEmpty = !loading && summary.order_count === 0 && summary.total_sales === 0;

  return (
    <div className="space-y-3">
      {isEmpty && (
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600 dark:border-[#2e3446] dark:bg-[#1a1d27] dark:text-slate-300">
          <span>No transactions recorded for the selected store and date range.</span>
          <Badge variant="neutral">Empty Period</Badge>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {KPI_CONFIG.map((item) => {
          const Icon = item.icon;
          const rawValue = summary[item.key] ?? 0;

          return (
            <MetricCard
              key={item.key}
              label={item.label}
              value={item.format(rawValue)}
              supporting={item.sublabel}
              icon={Icon}
              iconClassName={`rounded-xl ${item.iconBg}`}
              className={`print-break-inside-avoid transition-shadow hover:shadow-sm ${item.accentBorder} ${
                loading ? 'opacity-70' : ''
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}
