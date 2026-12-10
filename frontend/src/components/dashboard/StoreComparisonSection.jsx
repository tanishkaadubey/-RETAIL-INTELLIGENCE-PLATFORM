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
  formatPercent,
} from '../../utils/formatters';
import { useChartTheme, VIBRANT_PALETTE } from '../../utils/themeTokens';
import { RefreshIcon, StoreIcon } from '../common/Icons';
import { Alert, Badge, Button, Card, EmptyState, Spinner } from '../common/UI';

function StoreComparisonTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-lg dark:border-[#2e3446] dark:bg-[#1a1d27]">
      <p className="font-semibold text-slate-900 dark:text-slate-50">{row.storeName}</p>
      {row.location && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">{row.location}</p>
      )}
      <div className="mt-1.5 space-y-1">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Revenue</span>
          <span className="font-semibold text-blue-600 dark:text-blue-400">
            {formatINR(row.total_sales, { alwaysDecimals: true })}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Orders</span>
          <span className="font-medium text-slate-800 dark:text-slate-200">
            {formatNumber(row.order_count)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">ATV</span>
          <span className="font-medium text-slate-800 dark:text-slate-200">
            {formatINR(row.average_transaction_value, { alwaysDecimals: true })}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function StoreComparisonSection({
  rows,
  loading,
  error,
  onRetry,
  selectedStoreId,
  onSelectStore,
  chartRef,
}) {
  const chartTheme = useChartTheme();
  const storeRows = Array.isArray(rows) ? rows : [];
  const totalRevenue = storeRows.reduce(
    (sum, row) => sum + (Number(row.total_sales) || 0),
    0
  );

  const enrichedRows = [...storeRows]
    .sort((a, b) => (b.total_sales || 0) - (a.total_sales || 0))
    .map((row, idx) => ({
      ...row,
      color: VIBRANT_PALETTE[idx % VIBRANT_PALETTE.length],
      sharePct:
        totalRevenue > 0
          ? ((Number(row.total_sales) / totalRevenue) * 100).toFixed(1)
          : '0.0',
    }));

  return (
    <Card className="print-break-inside-avoid">
      <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Store Performance Comparison
            </h3>
            <Badge variant="primary">Admin Only</Badge>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Cross-store revenue, order volume, and average transaction value
            across accessible branches.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {loading && <Spinner size="sm" className="text-blue-600 dark:text-blue-400" />}
          {selectedStoreId !== null && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onSelectStore(null)}
            >
              Show All Stores
            </Button>
          )}
        </div>
      </div>

      {error ? (
        <Alert
          variant="error"
          title="Unable to load store comparison"
          action={
            <Button variant="secondary" size="sm" onClick={onRetry}>
              <RefreshIcon className="h-3.5 w-3.5" />
              Retry
            </Button>
          }
        >
          {error}
        </Alert>
      ) : loading && enrichedRows.length === 0 ? (
        <div className="flex h-64 items-center justify-center gap-2.5 text-sm text-slate-500 dark:text-slate-400">
          <Spinner size="md" className="text-blue-600 dark:text-blue-400" />
          <span>Comparing store performance...</span>
        </div>
      ) : enrichedRows.length === 0 ? (
        <EmptyState
          icon={StoreIcon}
          title="No store comparison data"
          description="No stores are available for comparison in the selected date window."
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
          <div ref={chartRef} className="h-72 w-full min-w-0 xl:col-span-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={enrichedRows}
                margin={{ top: 10, right: 12, left: 0, bottom: 8 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke={chartTheme.gridStroke}
                  vertical={false}
                />
                <XAxis
                  dataKey="storeName"
                  tick={{ fill: chartTheme.labelFill, fontSize: 12 }}
                  axisLine={{ stroke: chartTheme.axisStroke }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={formatCompactINR}
                  tick={{ fill: chartTheme.tickFill, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  width={64}
                />
                <Tooltip
                  cursor={{ fill: chartTheme.cursorFill }}
                  content={<StoreComparisonTooltip />}
                />
                <Bar dataKey="total_sales" radius={[6, 6, 0, 0]} maxBarSize={56}>
                  {enrichedRows.map((entry) => {
                    const isDimmed =
                      selectedStoreId !== null &&
                      selectedStoreId !== entry.storeId;
                    return (
                      <Cell
                        key={entry.storeId}
                        fill={entry.color}
                        fillOpacity={isDimmed ? 0.35 : 1}
                      />
                    );
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="overflow-x-auto xl:col-span-3">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-[#2e3446]">
              <thead>
                <tr className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-4">Store</th>
                  <th className="px-3 py-2.5 text-right">Revenue</th>
                  <th className="px-3 py-2.5 text-right">Orders</th>
                  <th className="px-3 py-2.5 text-right">Avg Ticket</th>
                  <th className="px-3 py-2.5 text-right">Units</th>
                  <th className="px-3 py-2.5 text-right">Share</th>
                  <th className="py-2.5 pl-3 text-right no-print">Scope</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#2e3446]/60">
                {enrichedRows.map((row) => {
                  const isFocused = selectedStoreId === row.storeId;
                  return (
                    <tr
                      key={row.storeId}
                      className={`transition-colors ${
                        isFocused
                          ? 'bg-blue-50/70 dark:bg-blue-900/20'
                          : 'hover:bg-slate-50 dark:hover:bg-[#222634]'
                      }`}
                    >
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: row.color }}
                          />
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-slate-50">
                              {row.storeName}
                            </p>
                            {row.location && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {row.location}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-semibold text-slate-900 dark:text-slate-50">
                        {formatINR(row.total_sales)}
                      </td>
                      <td className="px-3 py-3 text-right text-slate-700 dark:text-slate-300">
                        {formatNumber(row.order_count)}
                      </td>
                      <td className="px-3 py-3 text-right text-slate-700 dark:text-slate-300">
                        {formatINR(row.average_transaction_value, {
                          alwaysDecimals: true,
                        })}
                      </td>
                      <td className="px-3 py-3 text-right text-slate-700 dark:text-slate-300">
                        {formatNumber(row.total_items_sold)}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <div className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-slate-100 dark:bg-[#222634] sm:block">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.min(Number(row.sharePct), 100)}%`,
                                backgroundColor: row.color,
                              }}
                            />
                          </div>
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {formatPercent(row.sharePct)}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 pl-3 text-right no-print">
                        <button
                          type="button"
                          onClick={() =>
                            onSelectStore(isFocused ? null : row.storeId)
                          }
                          className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                            isFocused
                              ? 'bg-blue-600 text-white hover:bg-blue-700'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-[#222634] dark:text-slate-300 dark:hover:bg-[#2e3446]'
                          }`}
                        >
                          {isFocused ? 'Focused' : 'Focus'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Card>
  );
}
