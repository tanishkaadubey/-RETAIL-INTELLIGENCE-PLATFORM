import { apiClient } from './client';

/**
 * Fetch store-level market-basket association rules.
 *
 * @param {string|number} storeId - Store ID from /api/stores/.
 * @param {{ signal?: AbortSignal }} options
 * @returns {Promise<{
 *   store_id: number,
 *   rules: Array<{
 *     antecedent_id: number,
 *     antecedent: string,
 *     consequent_id: number,
 *     consequent: string,
 *     support: number,
 *     confidence: number,
 *     lift: number
 *   }>
 * }>}
 */
export async function getStoreRecommendations(storeId, { signal } = {}) {
  const response = await apiClient.get(`/api/recommendations/${storeId}/`, {
    signal,
  });
  return response.data;
}

/**
 * Trigger FP-Growth recommendation generation for a store.
 *
 * @param {string|number} storeId
 * @param {{ signal?: AbortSignal }} options
 * @returns {Promise<{ status: string, rules_saved: number }>}
 */
export async function generateStoreRecommendations(storeId, { signal } = {}) {
  const response = await apiClient.post(
    `/api/recommendations/${storeId}/generate/`,
    null,
    {
      timeout: 60000,
      signal,
    }
  );
  return response.data;
}

/**
 * Fetch product-specific cross-sell recommendations ("also bought").
 *
 * @param {string|number} productId
 * @param {{ signal?: AbortSignal }} options
 * @returns {Promise<{
 *   product_id: number,
 *   also_bought: Array<{
 *     product_id: number,
 *     name: string,
 *     confidence: number,
 *     lift: number
 *   }>
 * }>}
 */
export async function getProductRecommendations(productId, { signal } = {}) {
  const response = await apiClient.get(
    `/api/recommendations/product/${productId}/`,
    {
      signal,
    }
  );
  return response.data;
}
