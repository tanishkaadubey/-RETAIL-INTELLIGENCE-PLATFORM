import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatCompactINR,
  formatINR,
  formatNumber,
  formatShortDate,
} from '../../utils/formatters';
import { BRAND_COLORS, useChartTheme } from '../../utils/themeTokens';
import { RefreshIcon, TrendingUpIcon } from '../common/Icons';
import { Alert, Badge, Button, Card, EmptyState, Spinner } from '../common/UI';

function DailySalesTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-lg dark:border-[#2e3446] dark:bg-[#1a1d27]">
      <p className="font-semibold text-slate-900 dark:text-slate-50">
        {formatShortDate(label, { includeYear: true })}
      </p>
      <div className="mt-1.5 space-y-1">
        <div className="flex items-center justify-between gap-5">
          <span className="text-slate-500 dark:text-slate-400">Revenue</span>
          <span className="font-semibold text-blue-600 dark:text-blue-400">
            {formatINR(point.total_sales, { alwaysDecimals: true })}
          </span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span className="text-slate-500 dark:text-slate-400">Orders</span>
          <span className="font-medium text-slate-800 dark:text-slate-200">
            {formatNumber(point.order_count)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span className="text-slate-500 dark:text-slate-400">Units Sold</span>
          <span className="font-medium text-slate-800 dark:text-slate-200">
            {formatNumber(point.items_sold)}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function DailySalesChart({
  data,
  loading,
  error,
  onRetry,
  scopeLabel,
  chartRef,
}) {
  const series = Array.isArray(data) ? data : [];
  const chartTheme = useChartTheme();

  return (
    <Card className="print-break-inside-avoid">
      <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
            Daily Sales Trend
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Daily revenue trajectory across {scopeLabel}.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {loading && <Spinner size="sm" className="text-blue-600 dark:text-blue-400" />}
          {series.length > 0 && (
            <Badge variant="neutral">{series.length} days</Badge>
          )}
        </div>
      </div>

      {error ? (
        <Alert
          variant="error"
          title="Unable to load daily sales trend"
          action={
            <Button variant="secondary" size="sm" onClick={onRetry}>
              <RefreshIcon className="h-3.5 w-3.5" />
              Retry
            </Button>
          }
        >
          {error}
        </Alert>
      ) : loading && series.length === 0 ? (
        <div className="flex h-80 items-center justify-center gap-2.5 text-sm text-slate-500 dark:text-slate-400">
          <Spinner size="md" className="text-blue-600 dark:text-blue-400" />
          <span>Loading daily sales trend...</span>
        </div>
      ) : series.length === 0 ? (
        <EmptyState
          icon={TrendingUpIcon}
          title="No daily sales data available"
          description="No sales transactions were recorded for the selected store and date window."
          className="h-80"
        />
      ) : (
        <div ref={chartRef} className="h-64 w-full min-w-0 sm:h-80">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={series}
              margin={{ top: 10, right: 12, left: 0, bottom: 8 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke={chartTheme.gridStroke}
                vertical={false}
              />
              <XAxis
                dataKey="date"
                tickFormatter={(val) => formatShortDate(val)}
                tick={{ fill: chartTheme.tickFill, fontSize: 11 }}
                axisLine={{ stroke: chartTheme.axisStroke }}
                tickLine={false}
                minTickGap={24}
              />
              <YAxis
                tickFormatter={formatCompactINR}
                tick={{ fill: chartTheme.tickFill, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={56}
              />
              <Tooltip content={<DailySalesTooltip />} />
              <Line
                type="monotone"
                dataKey="total_sales"
                name="Revenue"
                stroke={BRAND_COLORS.electricBlue}
                strokeWidth={2.5}
                dot={series.length <= 31 ? { r: 3, fill: BRAND_COLORS.electricBlue, strokeWidth: 0 } : false}
                activeDot={{ r: 5, fill: BRAND_COLORS.electricBlue, stroke: chartTheme.maskFill, strokeWidth: 2 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
