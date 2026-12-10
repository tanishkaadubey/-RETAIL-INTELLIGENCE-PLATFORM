import { apiClient } from './client';

function buildParams(params = {}) {
  const query = {};
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      query[key] = value;
    }
  });
  return query;
}

export async function getSalesComparison(params = {}, { signal } = {}) {
  const { data } = await apiClient.get('/api/analytics/comparison/', {
    params: buildParams(params),
    signal,
  });
  return data;
}

export async function getAdvancedAnalyticsOverview(params = {}, { signal } = {}) {
  const { data } = await apiClient.get('/api/analytics/overview/', {
    params: buildParams(params),
    signal,
  });
  return data;
}

export async function getAnalyticsDrilldown(params = {}, { signal } = {}) {
  const { data } = await apiClient.get('/api/analytics/drilldown/', {
    params: buildParams(params),
    signal,
  });
  return data;
}

export async function getAnomalies(params = {}, { signal } = {}) {
  const { data } = await apiClient.get('/api/analytics/anomalies/', {
    params: buildParams(params),
    signal,
  });
  return data;
}

export async function detectAnomalies(payload = {}) {
  const { data } = await apiClient.post('/api/analytics/anomalies/detect/', payload);
  return data;
}

export async function getAnomalyDetail(anomalyId, { signal } = {}) {
  const { data } = await apiClient.get(`/api/analytics/anomalies/${anomalyId}/`, {
    signal,
  });
  return data;
}

export async function updateAnomalyWorkflow(anomalyId, payload) {
  const { data } = await apiClient.patch(
    `/api/analytics/anomalies/${anomalyId}/`,
    payload
  );
  return data;
}
