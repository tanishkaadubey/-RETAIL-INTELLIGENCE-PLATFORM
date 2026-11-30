import { apiClient } from './client';

/**
 * Fetch stores accessible to the authenticated user from GET /api/stores/.
 */
export async function fetchStores() {
  const response = await apiClient.get('/api/stores/');
  return response.data;
}
