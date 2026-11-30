import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatCompactINR,
  formatINR,
  formatNumber,
} from '../../utils/formatters';
import { useChartTheme, VIBRANT_PALETTE } from '../../utils/themeTokens';
import { BarChartIcon, RefreshIcon } from '../common/Icons';
import { Alert, Badge, Button, Card, EmptyState, Spinner } from '../common/UI';

function truncateProductName(name, maxLen = 20) {
  if (!name) return '';
  return name.length > maxLen ? `${name.slice(0, maxLen - 1)}…` : name;
}

function TopProductsTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;

  return (
    <div className="max-w-xs rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-lg dark:border-[#2e3446] dark:bg-[#1a1d27]">
      <p className="font-semibold text-slate-900 dark:text-slate-50">{item.product_name}</p>
      <p className="text-[11px] text-slate-500 dark:text-slate-400">{item.category}</p>
      <div className="mt-2 space-y-1">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Revenue</span>
          <span className="font-semibold text-blue-600 dark:text-blue-400">
            {formatINR(item.total_sales, { alwaysDecimals: true })}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Units Sold</span>
          <span className="font-medium text-slate-800 dark:text-slate-200">
            {formatNumber(item.quantity_sold)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Orders</span>
          <span className="font-medium text-slate-800 dark:text-slate-200">
            {formatNumber(item.order_count)}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function TopProductsChart({ data, loading, error, onRetry, chartRef }) {
  const products = Array.isArray(data) ? data.slice(0, 10) : [];
  const chartTheme = useChartTheme();

  return (
    <Card className="print-break-inside-avoid flex flex-col">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
            Top 10 Products
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Highest-revenue products ranked by total sales.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {loading && <Spinner size="sm" className="text-blue-600 dark:text-blue-400" />}
          {products.length > 0 && (
            <Badge variant="neutral">Top {products.length}</Badge>
          )}
        </div>
      </div>

      {error ? (
        <Alert
          variant="error"
          title="Unable to load top products"
          action={
            <Button variant="secondary" size="sm" onClick={onRetry}>
              <RefreshIcon className="h-3.5 w-3.5" />
              Retry
            </Button>
          }
        >
          {error}
        </Alert>
      ) : loading && products.length === 0 ? (
        <div className="flex h-80 items-center justify-center gap-2.5 text-sm text-slate-500 dark:text-slate-400">
          <Spinner size="md" className="text-blue-600 dark:text-blue-400" />
          <span>Loading top products...</span>
        </div>
      ) : products.length === 0 ? (
        <EmptyState
          icon={BarChartIcon}
          title="No product sales found"
          description="No product transactions match the active store and date filters."
          className="h-80"
        />
      ) : (
        <div ref={chartRef} className="h-72 w-full min-w-0 sm:h-80">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={products}
              layout="vertical"
              margin={{ top: 4, right: 12, left: 0, bottom: 4 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke={chartTheme.gridStroke}
                horizontal={false}
              />
              <XAxis
                type="number"
                tickFormatter={formatCompactINR}
                tick={{ fill: chartTheme.tickFill, fontSize: 11 }}
                axisLine={{ stroke: chartTheme.axisStroke }}
                tickLine={false}
              />
              <YAxis
                type="category"
                dataKey="product_name"
                width={108}
                tickFormatter={(name) => truncateProductName(name, 14)}
                tick={{ fill: chartTheme.labelFill, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: chartTheme.cursorFill }}
                content={<TopProductsTooltip />}
              />
              <Bar dataKey="total_sales" radius={[0, 6, 6, 0]} barSize={20}>
                {products.map((entry, idx) => (
                  <Cell
                    key={entry.product_id}
                    fill={VIBRANT_PALETTE[idx % VIBRANT_PALETTE.length]}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
