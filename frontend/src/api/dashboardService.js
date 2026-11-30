import { apiClient } from './client';

/**
 * Build validated query parameters matching Django dashboard filter expectations.
 */
function buildDashboardParams({ storeId, startDate, endDate, limit } = {}) {
  const params = {};
  if (storeId != null && storeId !== '') {
    params.store_id = storeId;
  }
  if (startDate) {
    params.start_date = startDate;
  }
  if (endDate) {
    params.end_date = endDate;
  }
  if (limit != null) {
    params.limit = limit;
  }
  return params;
}

/**
 * Fetch KPI summary metrics from GET /api/dashboard/summary/.
 */
export async function getDashboardSummary(filters, { signal } = {}) {
  const response = await apiClient.get('/api/dashboard/summary/', {
    params: buildDashboardParams(filters),
    signal,
  });
  return response.data;
}

/**
 * Fetch daily sales trend series from GET /api/dashboard/daily-sales/.
 */
export async function getDailySales(filters, { signal } = {}) {
  const response = await apiClient.get('/api/dashboard/daily-sales/', {
    params: buildDashboardParams(filters),
    signal,
  });
  return response.data;
}

/**
 * Fetch top products ranked by total sales from GET /api/dashboard/top-products/.
 */
export async function getTopProducts(filters, { signal } = {}) {
  const response = await apiClient.get('/api/dashboard/top-products/', {
    params: buildDashboardParams({ limit: 10, ...filters }),
    signal,
  });
  return response.data;
}

/**
 * Fetch sales breakdown by category from GET /api/dashboard/top-categories/.
 */
export async function getTopCategories(filters, { signal } = {}) {
  const response = await apiClient.get('/api/dashboard/top-categories/', {
    params: buildDashboardParams({ limit: 10, ...filters }),
    signal,
  });
  return response.data;
}
