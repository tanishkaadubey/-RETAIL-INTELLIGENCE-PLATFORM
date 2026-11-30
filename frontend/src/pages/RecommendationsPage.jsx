import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { extractApiError } from '../api/client';
import { getTopProducts } from '../api/dashboardService';
import {
  generateStoreRecommendations,
  getProductRecommendations,
  getStoreRecommendations,
} from '../api/recommendationsService';
import ExportMenu from '../components/common/ExportMenu';
import {
  PackageIcon,
  RecommendationsIcon,
  RefreshIcon,
  StoreIcon,
  TrendingUpIcon,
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
import { isAdminUser } from '../utils/roleUtils';

const SERVICE_UNAVAILABLE_MESSAGE =
  'Recommendation service is not available. Please try again later.';

/**
 * Format proportion metrics (support, confidence in 0..1) as percentages.
 */
function formatPercentMetric(value) {
  if (value == null || Number.isNaN(Number(value))) return '—';
  return `${(Number(value) * 100).toFixed(1)}%`;
}

/**
 * Format association lift multiplier consistently.
 */
function formatLiftMetric(value) {
  if (value == null || Number.isNaN(Number(value))) return '—';
  return `${Number(value).toFixed(2)}x`;
}

/**
 * Extract a user-friendly API error with explicit 503 and 404 handling.
 */
function getRecommendationErrorMessage(error, fallbackMessage, notFoundMessage) {
  if (error?.response?.status === 503) {
    return SERVICE_UNAVAILABLE_MESSAGE;
  }
  if (error?.response?.status === 404 && notFoundMessage) {
    return error?.response?.data?.detail || notFoundMessage;
  }
  return extractApiError(error, fallbackMessage);
}

/**
 * Build a deduplicated, alphabetically sorted product list from store rules
 * and store top-products data (never using hardcoded product IDs).
 */
function buildAvailableProducts(rules, topProducts) {
  const productMap = new Map();

  for (const rule of rules || []) {
    if (rule.antecedent_id != null && rule.antecedent) {
      productMap.set(String(rule.antecedent_id), {
        id: String(rule.antecedent_id),
        name: rule.antecedent,
      });
    }
    if (rule.consequent_id != null && rule.consequent) {
      productMap.set(String(rule.consequent_id), {
        id: String(rule.consequent_id),
        name: rule.consequent,
      });
    }
  }

  for (const item of topProducts || []) {
    if (item.product_id != null && item.product_name) {
      const key = String(item.product_id);
      if (!productMap.has(key)) {
        productMap.set(key, {
          id: key,
          name: item.product_name,
        });
      }
    }
  }

  return Array.from(productMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
}

function SummaryStatCard({ icon: Icon, label, value, sub, accent = false }) {
  return (
    <Card
      className={`print-break-inside-avoid ${accent ? 'border-t-2 border-t-[#2563EB]' : ''}`}
    >
      <div className="flex items-start gap-4">
        <div
          className={`shrink-0 rounded-lg p-2.5 ${
            accent
              ? 'bg-blue-50 dark:bg-blue-500/15'
              : 'bg-slate-100 dark:bg-[#222634]'
          }`}
        >
          <Icon
            className={`h-5 w-5 ${
              accent
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {label}
          </p>
          <p
            className={`mt-1 truncate text-xl font-bold ${
              accent
                ? 'text-blue-700 dark:text-blue-300'
                : 'text-slate-900 dark:text-slate-50'
            }`}
          >
            {value}
          </p>
          {sub && (
            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
              {sub}
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}

export default function RecommendationsPage() {
  const user = useAuthStore((state) => state.user);
  const stores = useAuthStore((state) => state.stores);
  const globalSelectedStoreId = useAuthStore((state) => state.selectedStoreId);

  const isAdmin = isAdminUser(user);

  // Admin selects a specific store (matching ForecastPage behavior).
  // Store Manager is locked to user.store_id.
  const [adminStoreId, setAdminStoreId] = useState(null);
  const initializedStoreRef = useRef(false);

  useEffect(() => {
    if (isAdmin && !initializedStoreRef.current && stores.length > 0) {
      initializedStoreRef.current = true;
      const matchingGlobal = stores.find(
        (store) => String(store.id) === String(globalSelectedStoreId)
      );
      setAdminStoreId(matchingGlobal ? matchingGlobal.id : stores[0].id);
    }
  }, [isAdmin, stores, globalSelectedStoreId]);

  const activeStoreId = isAdmin ? adminStoreId : user?.store_id ?? null;
  const activeStore =
    stores.find((store) => String(store.id) === String(activeStoreId)) || null;
  const activeStoreName =
    activeStore?.name ??
    (isAdmin ? 'Select a Store' : user?.store_name ?? 'Assigned Store');

  // Store-level recommendations state
  const [storeRecsState, setStoreRecsState] = useState({
    rules: [],
    loading: false,
    error: null,
    isNotFound: false,
  });

  // Top products for populating the product dropdown from real backend data
  const [topProductsState, setTopProductsState] = useState({
    items: [],
    loading: false,
  });

  // Generate recommendations action state
  const [generateState, setGenerateState] = useState({
    loading: false,
    error: null,
    successMessage: null,
  });

  // Product-specific lookup state
  const [selectedProductId, setSelectedProductId] = useState('');
  const [productRecsState, setProductRecsState] = useState({
    items: [],
    loading: false,
    error: null,
  });

  const storeAbortRef = useRef(null);
  const productAbortRef = useRef(null);
  const [exportStatus, setExportStatus] = useState(null);

  const loadStoreRecommendations = useCallback(async (storeId, { signal } = {}) => {
    if (!storeId) return;

    setStoreRecsState({
      rules: [],
      loading: true,
      error: null,
      isNotFound: false,
    });

    try {
      const data = await getStoreRecommendations(storeId, { signal });
      const rules = Array.isArray(data?.rules) ? data.rules : [];
      setStoreRecsState({
        rules,
        loading: false,
        error: null,
        isNotFound: false,
      });
    } catch (err) {
      if (err.name === 'CanceledError' || err.name === 'AbortError') return;
      const isNotFound = err?.response?.status === 404;
      setStoreRecsState({
        rules: [],
        loading: false,
        error: getRecommendationErrorMessage(
          err,
          'Failed to load store recommendations.',
          `No recommendations or sales data found for ${activeStoreName}.`
        ),
        isNotFound,
      });
    }
  }, [activeStoreName]);

  const loadStoreTopProducts = useCallback(async (storeId, { signal } = {}) => {
    if (!storeId) return;
    setTopProductsState({ items: [], loading: true });
    try {
      const data = await getTopProducts(
        { storeId, limit: 50 },
        { signal }
      );
      setTopProductsState({
        items: Array.isArray(data) ? data : [],
        loading: false,
      });
    } catch (err) {
      if (err.name === 'CanceledError' || err.name === 'AbortError') return;
      setTopProductsState({ items: [], loading: false });
    }
  }, []);

  // Refetch store rules & available products when activeStoreId changes
  useEffect(() => {
    if (!activeStoreId) return;

    if (storeAbortRef.current) storeAbortRef.current.abort();
    const controller = new AbortController();
    storeAbortRef.current = controller;

    setSelectedProductId('');
    setProductRecsState({ items: [], loading: false, error: null });
    setGenerateState({ loading: false, error: null, successMessage: null });

    void loadStoreRecommendations(activeStoreId, { signal: controller.signal });
    void loadStoreTopProducts(activeStoreId, { signal: controller.signal });

    return () => {
      controller.abort();
    };
  }, [activeStoreId, loadStoreRecommendations, loadStoreTopProducts]);

  // Sort rules by lift descending (tie-break by confidence descending)
  const sortedRules = useMemo(() => {
    return [...storeRecsState.rules].sort((a, b) => {
      const liftDiff = (Number(b.lift) || 0) - (Number(a.lift) || 0);
      if (liftDiff !== 0) return liftDiff;
      return (Number(b.confidence) || 0) - (Number(a.confidence) || 0);
    });
  }, [storeRecsState.rules]);

  // Merge products from rules + top-products endpoint
  const availableProducts = useMemo(
    () => buildAvailableProducts(sortedRules, topProductsState.items),
    [sortedRules, topProductsState.items]
  );

  // Fetch product-specific recommendations when user selects a product
  useEffect(() => {
    if (!selectedProductId) {
      setProductRecsState({ items: [], loading: false, error: null });
      return undefined;
    }

    if (productAbortRef.current) productAbortRef.current.abort();
    const controller = new AbortController();
    productAbortRef.current = controller;

    setProductRecsState({ items: [], loading: true, error: null });

    void getProductRecommendations(selectedProductId, {
      signal: controller.signal,
    })
      .then((data) => {
        const alsoBought = Array.isArray(data?.also_bought)
          ? [...data.also_bought].sort(
              (a, b) => (Number(b.lift) || 0) - (Number(a.lift) || 0)
            )
          : [];
        setProductRecsState({
          items: alsoBought,
          loading: false,
          error: null,
        });
      })
      .catch((err) => {
        if (err.name === 'CanceledError' || err.name === 'AbortError') return;
        setProductRecsState({
          items: [],
          loading: false,
          error: getRecommendationErrorMessage(
            err,
            'Failed to load product recommendations.',
            'No recommendations found for the selected product.'
          ),
        });
      });

    return () => {
      controller.abort();
    };
  }, [selectedProductId]);

  const handleGenerate = async () => {
    if (!activeStoreId || generateState.loading) return;

    setGenerateState({ loading: true, error: null, successMessage: null });

    try {
      const result = await generateStoreRecommendations(activeStoreId);
      const count = result?.rules_saved;
      const successMessage =
        count != null
          ? `Generated ${count} recommendation ${
              count === 1 ? 'rule' : 'rules'
            } for ${activeStoreName}.`
          : `Recommendations successfully generated for ${activeStoreName}.`;

      setGenerateState({ loading: false, error: null, successMessage });
      await loadStoreRecommendations(activeStoreId);

      // Refresh selected product recommendations if one is currently selected
      if (selectedProductId) {
        try {
          const productData = await getProductRecommendations(selectedProductId);
          const alsoBought = Array.isArray(productData?.also_bought)
            ? [...productData.also_bought].sort(
                (a, b) => (Number(b.lift) || 0) - (Number(a.lift) || 0)
              )
            : [];
          setProductRecsState({
            items: alsoBought,
            loading: false,
            error: null,
          });
        } catch {
          // Ignore secondary refresh errors; primary store rules already refreshed
        }
      }
    } catch (err) {
      setGenerateState({
        loading: false,
        error: getRecommendationErrorMessage(
          err,
          'Failed to generate recommendations.',
          `No sales data available to generate recommendations for ${activeStoreName}.`
        ),
        successMessage: null,
      });
    }
  };

  const selectedProduct = availableProducts.find(
    (p) => p.id === String(selectedProductId)
  );

  // Summary metrics derived from actual rules
  const topRule = sortedRules[0] || null;
  const averageConfidence = useMemo(() => {
    if (sortedRules.length === 0) return null;
    const sum = sortedRules.reduce(
      (acc, r) => acc + (Number(r.confidence) || 0),
      0
    );
    return sum / sortedRules.length;
  }, [sortedRules]);

  const hasExportableData =
    sortedRules.length > 0 || productRecsState.items.length > 0;

  const handleExportExcel = () => {
    const sheets = [];
    if (sortedRules.length > 0) {
      sheets.push({
        name: 'Store Affinity Rules',
        columns: [
          { key: 'antecedent', label: 'Antecedent Product' },
          { key: 'consequent', label: 'Recommended Product' },
          { label: 'Support', value: (r) => formatPercentMetric(r.support) },
          { label: 'Confidence', value: (r) => formatPercentMetric(r.confidence) },
          { label: 'Lift', value: (r) => formatLiftMetric(r.lift) },
        ],
        rows: sortedRules,
      });
    }
    if (selectedProduct && productRecsState.items.length > 0) {
      sheets.push({
        name: 'Product Cross-Sell',
        columns: [
          { label: 'Selected Product', value: () => selectedProduct.name },
          { key: 'name', label: 'Recommended Product' },
          { label: 'Confidence', value: (r) => formatPercentMetric(r.confidence) },
          { label: 'Lift', value: (r) => formatLiftMetric(r.lift) },
        ],
        rows: productRecsState.items,
      });
    }
    return exportToExcel({
      filename: buildExportFilename('recommendations', activeStoreName, 'xlsx'),
      sheets,
    });
  };

  const handleExportCsv = () => {
    if (sortedRules.length > 0) {
      return exportToCsv({
        filename: buildExportFilename('recommendations', activeStoreName, 'csv'),
        columns: [
          { key: 'antecedent', label: 'Antecedent Product' },
          { key: 'consequent', label: 'Recommended Product' },
          { label: 'Support', value: (r) => formatPercentMetric(r.support) },
          { label: 'Confidence', value: (r) => formatPercentMetric(r.confidence) },
          { label: 'Lift', value: (r) => formatLiftMetric(r.lift) },
        ],
        rows: sortedRules,
      });
    }
    return exportToCsv({
      filename: buildExportFilename(
        'product_recommendations',
        selectedProduct?.name || activeStoreName,
        'csv'
      ),
      columns: [
        { label: 'Selected Product', value: () => selectedProduct?.name || '' },
        { key: 'name', label: 'Recommended Product' },
        { label: 'Confidence', value: (r) => formatPercentMetric(r.confidence) },
        { label: 'Lift', value: (r) => formatLiftMetric(r.lift) },
      ],
      rows: productRecsState.items,
    });
  };

  const handleExportPdf = () =>
    exportToPdf({
      filename: buildExportFilename('recommendations', activeStoreName, 'pdf'),
      title: 'Product Recommendations Report',
      subtitle: `Market-basket affinity rules for ${activeStoreName}`,
      metadata: [
        { label: 'Store', value: activeStoreName },
        { label: 'Total Rules', value: String(sortedRules.length) },
        { label: 'Generated', value: getExportDateStamp() },
      ],
      kpis:
        sortedRules.length > 0
          ? [
              { label: 'Active Rules', value: String(sortedRules.length) },
              {
                label: 'Strongest Lift',
                value: topRule ? formatLiftMetric(topRule.lift) : '—',
              },
              {
                label: 'Avg Confidence',
                value: formatPercentMetric(averageConfidence),
              },
            ]
          : [],
      sections: [
        ...(sortedRules.length > 0
          ? [
              {
                title: 'Frequently Bought Together',
                columns: [
                  { key: 'antecedent', label: 'Antecedent' },
                  { key: 'consequent', label: 'Recommended' },
                  { label: 'Support', value: (r) => formatPercentMetric(r.support) },
                  { label: 'Confidence', value: (r) => formatPercentMetric(r.confidence) },
                  { label: 'Lift', value: (r) => formatLiftMetric(r.lift) },
                ],
                rows: sortedRules,
              },
            ]
          : []),
        ...(selectedProduct && productRecsState.items.length > 0
          ? [
              {
                title: `Cross-Sell for ${selectedProduct.name}`,
                columns: [
                  { key: 'name', label: 'Recommended Product' },
                  { label: 'Confidence', value: (r) => formatPercentMetric(r.confidence) },
                  { label: 'Lift', value: (r) => formatLiftMetric(r.lift) },
                ],
                rows: productRecsState.items,
              },
            ]
          : []),
      ],
    });

  if (isAdmin && !activeStoreId) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Product Recommendations"
          description="Market-basket affinity rules and cross-sell product pairings by store."
        />
        <Card>
          <div className="flex items-center justify-center py-16">
            <Spinner className="h-8 w-8 text-blue-600 dark:text-blue-400" />
            <span className="ml-3 text-sm text-slate-500 dark:text-slate-400">
              Loading stores…
            </span>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="print-only border-b border-slate-300 pb-3">
        <h1 className="text-lg font-bold text-slate-900">
          Retail Intelligence Platform — Product Recommendations
        </h1>
        <p className="text-xs text-slate-600">
          Store: {activeStoreName} · Rules: {sortedRules.length} · Printed: {getExportDateStamp()}
        </p>
      </div>

      {/* Page Header */}
      <PageHeader
        title="Product Recommendations"
        description={`Market-basket affinity rules and cross-sell pairings for ${activeStoreName}.`}
        badge={<Badge variant="primary">Store: {activeStoreName}</Badge>}
        actions={
          <ExportMenu
            onExportExcel={handleExportExcel}
            onExportCsv={handleExportCsv}
            onExportPdf={handleExportPdf}
            onPrint={triggerPrintReport}
            disabled={storeRecsState.loading || !hasExportableData}
            onStatus={setExportStatus}
          />
        }
      />

      {exportStatus && (
        <Alert
          variant={exportStatus.type === 'error' ? 'error' : 'success'}
          className="no-print"
        >
          {exportStatus.message}
        </Alert>
      )}

      {/* Controls Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        {isAdmin ? (
          <div className="flex items-center gap-2">
            <StoreIcon className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
            <label
              htmlFor="recommendations-store-select"
              className="text-sm font-medium text-slate-600 dark:text-slate-300"
            >
              Store
            </label>
            <select
              id="recommendations-store-select"
              value={adminStoreId ?? ''}
              onChange={(e) => {
                const val = e.target.value;
                setAdminStoreId(val || null);
              }}
              disabled={stores.length === 0}
              className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-200"
            >
              {stores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <StoreIcon className="h-4 w-4 text-slate-400 dark:text-slate-500" />
            <span className="font-medium">{activeStoreName}</span>
          </div>
        )}

        <Button
          onClick={handleGenerate}
          loading={generateState.loading}
          disabled={
            generateState.loading || storeRecsState.loading || !activeStoreId
          }
          variant="primary"
        >
          {!generateState.loading && <RefreshIcon className="h-4 w-4" />}
          {generateState.loading ? 'Generating…' : 'Generate Recommendations'}
        </Button>
      </div>

      {/* Generation Feedback Alerts */}
      {generateState.successMessage && (
        <Alert variant="success">{generateState.successMessage}</Alert>
      )}
      {generateState.error && !generateState.loading && (
        <Alert variant="error">{generateState.error}</Alert>
      )}

      {/* Summary KPI Row (shown when rules exist) */}
      {!storeRecsState.loading &&
        !storeRecsState.error &&
        sortedRules.length > 0 && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <SummaryStatCard
              icon={RecommendationsIcon}
              label="Active Affinity Rules"
              value={sortedRules.length}
              sub={`Sorted by lift for ${activeStoreName}`}
              accent
            />
            <SummaryStatCard
              icon={TrendingUpIcon}
              label="Strongest Lift"
              value={topRule ? formatLiftMetric(topRule.lift) : '—'}
              sub={
                topRule
                  ? `${topRule.antecedent} → ${topRule.consequent}`
                  : 'No rules'
              }
            />
            <SummaryStatCard
              icon={PackageIcon}
              label="Average Confidence"
              value={formatPercentMetric(averageConfidence)}
              sub="Across all store basket rules"
            />
          </div>
        )}

      {/* Product-Specific Recommendations Section */}
      <Card>
        <div className="flex flex-col gap-4 border-b border-slate-100 pb-4 dark:border-[#2e3446] sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Product-Specific Cross-Sell Lookup
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Select a product to view items customers frequently buy alongside it.
            </p>
          </div>

          <div className="w-full sm:w-72">
            <label htmlFor="product-recommendation-select" className="sr-only">
              Select Product
            </label>
            <select
              id="product-recommendation-select"
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              disabled={availableProducts.length === 0 || storeRecsState.loading}
              className="w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#2e3446] dark:bg-[#222634] dark:text-slate-200"
            >
              <option value="">
                {availableProducts.length === 0
                  ? topProductsState.loading || storeRecsState.loading
                    ? 'Loading products…'
                    : 'No products available'
                  : 'Select a product…'}
              </option>
              {availableProducts.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4">
          {!selectedProductId && (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-8 text-center text-sm text-slate-500 dark:border-[#2e3446] dark:bg-[#222634]/50 dark:text-slate-400">
              Choose a product from the dropdown above to inspect its cross-sell
              recommendations.
            </div>
          )}

          {selectedProductId && productRecsState.loading && (
            <div className="flex items-center justify-center py-10">
              <Spinner className="h-6 w-6 text-blue-600 dark:text-blue-400" />
              <span className="ml-2.5 text-sm text-slate-500 dark:text-slate-400">
                Fetching recommendations for{' '}
                {selectedProduct?.name || 'selected product'}…
              </span>
            </div>
          )}

          {selectedProductId &&
            !productRecsState.loading &&
            productRecsState.error && (
              <Alert variant="error">{productRecsState.error}</Alert>
            )}

          {selectedProductId &&
            !productRecsState.loading &&
            !productRecsState.error &&
            productRecsState.items.length === 0 && (
              <EmptyState
                icon={PackageIcon}
                title="No Paired Products Found"
                description={`No cross-sell associations are currently available for ${
                  selectedProduct?.name || 'this product'
                }.`}
              />
            )}

          {selectedProductId &&
            !productRecsState.loading &&
            !productRecsState.error &&
            productRecsState.items.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    Customers who bought{' '}
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {selectedProduct?.name}
                    </span>{' '}
                    also bought:
                  </span>
                  <span>{productRecsState.items.length} recommendations</span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {productRecsState.items.map((item) => (
                    <div
                      key={item.product_id}
                      className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-[#2e3446] dark:bg-[#222634]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {item.name}
                        </p>
                        <Badge variant="primary">
                          Lift {formatLiftMetric(item.lift)}
                        </Badge>
                      </div>
                      <div className="mt-3 flex items-center justify-between border-t border-slate-200/70 pt-2.5 text-xs dark:border-[#2e3446]">
                        <span className="text-slate-500 dark:text-slate-400">
                          Confidence
                        </span>
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                          {formatPercentMetric(item.confidence)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
        </div>
      </Card>

      {/* Store-Wide Frequently Bought Together Table */}
      {storeRecsState.loading && (
        <Card>
          <div className="flex flex-col items-center justify-center gap-3 py-16">
            <Spinner className="h-9 w-9 text-blue-600 dark:text-blue-400" />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Loading frequently bought together rules for {activeStoreName}…
            </p>
          </div>
        </Card>
      )}

      {!storeRecsState.loading && storeRecsState.error && (
        <Card>
          <div className="flex flex-col items-center justify-center gap-4 py-12">
            <Alert
              variant={storeRecsState.isNotFound ? 'warning' : 'error'}
              className="max-w-lg"
            >
              {storeRecsState.error}
            </Alert>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="secondary"
                onClick={() => loadStoreRecommendations(activeStoreId)}
              >
                <RefreshIcon className="h-4 w-4" />
                Retry
              </Button>
              {storeRecsState.isNotFound && (
                <Button
                  variant="primary"
                  onClick={handleGenerate}
                  loading={generateState.loading}
                  disabled={generateState.loading}
                >
                  Generate Recommendations
                </Button>
              )}
            </div>
          </div>
        </Card>
      )}

      {!storeRecsState.loading &&
        !storeRecsState.error &&
        sortedRules.length === 0 && (
          <Card>
            <EmptyState
              icon={RecommendationsIcon}
              title="No Recommendations Available"
              description={`No market-basket association rules have been generated yet for ${activeStoreName}. Click "Generate Recommendations" to run FP-Growth analysis.`}
              action={
                <Button
                  onClick={handleGenerate}
                  loading={generateState.loading}
                  disabled={generateState.loading}
                  variant="primary"
                >
                  {!generateState.loading && <RefreshIcon className="h-4 w-4" />}
                  {generateState.loading
                    ? 'Generating…'
                    : 'Generate Recommendations'}
                </Button>
              }
            />
          </Card>
        )}

      {!storeRecsState.loading &&
        !storeRecsState.error &&
        sortedRules.length > 0 && (
          <Card>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Frequently Bought Together
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Product pairs ranked by lift (highest association strength first)
                  · {activeStoreName}
                </p>
              </div>
              <Badge variant="neutral">{sortedRules.length} rules</Badge>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500 dark:border-[#2e3446] dark:text-slate-400">
                    <th className="pb-3 pr-4 text-left font-medium">
                      Antecedent Product
                    </th>
                    <th className="pb-3 pr-4 text-left font-medium">
                      Recommended Product
                    </th>
                    <th className="pb-3 pr-4 text-right font-medium">Support</th>
                    <th className="pb-3 pr-4 text-right font-medium">
                      Confidence
                    </th>
                    <th className="pb-3 text-right font-medium">Lift</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedRules.map((rule, index) => (
                    <tr
                      key={`${rule.antecedent_id}-${rule.consequent_id}-${index}`}
                      className={`border-b last:border-0 ${
                        index % 2 === 0
                          ? 'border-slate-100 dark:border-[#2e3446]/60'
                          : 'border-slate-100 bg-slate-50/60 dark:border-[#2e3446]/60 dark:bg-[#222634]/50'
                      }`}
                    >
                      <td className="py-3 pr-4 font-medium text-slate-800 dark:text-slate-200">
                        {rule.antecedent}
                      </td>
                      <td className="py-3 pr-4 text-slate-700 dark:text-slate-300">
                        {rule.consequent}
                      </td>
                      <td className="py-3 pr-4 text-right tabular-nums text-slate-600 dark:text-slate-400">
                        {formatPercentMetric(rule.support)}
                      </td>
                      <td className="py-3 pr-4 text-right tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
                        {formatPercentMetric(rule.confidence)}
                      </td>
                      <td className="py-3 text-right tabular-nums">
                        <Badge variant="primary">
                          {formatLiftMetric(rule.lift)}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
    </div>
  );
}
