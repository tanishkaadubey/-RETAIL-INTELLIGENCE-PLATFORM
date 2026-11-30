import { apiClient } from './client';

/**
 * Fetch the latest stored forecast for a store.
 *
 * @param {string|number} storeId - The store's ID (from /api/stores/).
 * @param {{ days?: number, signal?: AbortSignal }} options
 * @returns {Promise<{
 *   store_id: string,
 *   forecast: Array<{ date: string, predicted_revenue: number, lower_bound: number, upper_bound: number }>,
 *   accuracy_mape: number | null
 * }>}
 */
export async function getForecast(storeId, { days = 30, signal } = {}) {
  const response = await apiClient.get(`/api/forecast/${storeId}/`, {
    params: { days },
    signal,
  });
  return response.data;
}

/**
 * Trigger ML service to (re)generate a forecast for a store.
 *
 * @param {string|number} storeId
 * @param {{ days?: number, signal?: AbortSignal }} options
 * @returns {Promise<any>}
 */
export async function generateForecast(storeId, { days = 30, signal } = {}) {
  const response = await apiClient.post(
    `/api/forecast/${storeId}/generate/`,
    null,
    {
      params: { days },
      signal,
    }
  );
  return response.data;
}
