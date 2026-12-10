import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import {
  formatCompactINR,
  formatINR,
  formatNumber,
  formatPercent,
} from '../../utils/formatters';
import { VIBRANT_PALETTE } from '../../utils/themeTokens';
import { PieChartIcon, RefreshIcon } from '../common/Icons';
import { Alert, Badge, Button, Card, EmptyState, Spinner } from '../common/UI';

function CategoryTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-lg dark:border-[#2e3446] dark:bg-[#1a1d27]">
      <p className="font-semibold text-slate-900 dark:text-slate-50">{item.category}</p>
      <div className="mt-1.5 space-y-1">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Revenue</span>
          <span className="font-semibold text-blue-600 dark:text-blue-400">
            {formatINR(item.total_sales, { alwaysDecimals: true })}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Share</span>
          <span className="font-medium tabular-nums text-slate-800 dark:text-slate-200">{formatPercent(item.sharePct)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Units Sold</span>
          <span className="font-medium text-slate-800 dark:text-slate-200">
            {formatNumber(item.quantity_sold)}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function CategoryDonutChart({ data, loading, error, onRetry, chartRef }) {
  const rawCategories = Array.isArray(data) ? data : [];
  const totalCategoryRevenue = rawCategories.reduce(
    (sum, item) => sum + (Number(item.total_sales) || 0),
    0
  );

  const categories = rawCategories.map((item, idx) => ({
    ...item,
    color: VIBRANT_PALETTE[idx % VIBRANT_PALETTE.length],
    sharePct:
      totalCategoryRevenue > 0
        ? ((Number(item.total_sales) / totalCategoryRevenue) * 100).toFixed(1)
        : '0.0',
  }));

  return (
    <Card className="print-break-inside-avoid flex flex-col">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
            Sales by Category
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Revenue distribution across product categories.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {loading && <Spinner size="sm" className="text-blue-600 dark:text-blue-400" />}
          {categories.length > 0 && (
            <Badge variant="neutral">{categories.length} categories</Badge>
          )}
        </div>
      </div>

      {error ? (
        <Alert
          variant="error"
          title="Unable to load category breakdown"
          action={
            <Button variant="secondary" size="sm" onClick={onRetry}>
              <RefreshIcon className="h-3.5 w-3.5" />
              Retry
            </Button>
          }
        >
          {error}
        </Alert>
      ) : loading && categories.length === 0 ? (
        <div className="flex h-80 items-center justify-center gap-2.5 text-sm text-slate-500 dark:text-slate-400">
          <Spinner size="md" className="text-blue-600 dark:text-blue-400" />
          <span>Loading category distribution...</span>
        </div>
      ) : categories.length === 0 ? (
        <EmptyState
          icon={PieChartIcon}
          title="No category sales found"
          description="Category breakdown will appear when sales exist in the selected range."
          className="h-80"
        />
      ) : (
        <div className="grid grid-cols-1 items-center gap-5 sm:grid-cols-5">
          <div ref={chartRef} className="relative h-64 w-full min-w-0 sm:col-span-2 sm:h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={categories}
                  dataKey="total_sales"
                  nameKey="category"
                  cx="50%"
                  cy="50%"
                  innerRadius={58}
                  outerRadius={88}
                  paddingAngle={2.5}
                >
                  {categories.map((entry) => (
                    <Cell key={entry.category} fill={entry.color} stroke="none" />
                  ))}
                </Pie>
                <Tooltip content={<CategoryTooltip />} />
              </PieChart>
            </ResponsiveContainer>

            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Total
              </span>
              <span className="text-sm font-bold text-slate-900 dark:text-slate-50">
                {formatCompactINR(totalCategoryRevenue)}
              </span>
            </div>
          </div>

          <div className="max-h-72 space-y-2 overflow-y-auto pr-1 sm:col-span-3">
            {categories.map((item) => (
              <div
                key={item.category}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs dark:border-[#2e3446] dark:bg-[#222634]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900 dark:text-slate-50">
                      {item.category}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {formatNumber(item.quantity_sold)} units ·{' '}
                      {formatNumber(item.order_count)} orders
                    </p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-semibold text-slate-900 dark:text-slate-50">
                    {formatINR(item.total_sales)}
                  </p>
                  <p className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">{formatPercent(item.sharePct)}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
