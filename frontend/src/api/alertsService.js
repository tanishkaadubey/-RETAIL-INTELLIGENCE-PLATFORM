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

export async function getAlerts(params = {}, { signal } = {}) {
  const { data } = await apiClient.get('/api/alerts/', {
    params: buildParams(params),
    signal,
  });
  return data;
}

export async function generateAlerts(payload = {}) {
  const { data } = await apiClient.post('/api/alerts/generate/', payload);
  return data;
}

export async function getNotifications({ signal } = {}) {
  const { data } = await apiClient.get('/api/alerts/notifications/', {
    signal,
  });
  return data;
}

export async function markAllAlertsRead() {
  const { data } = await apiClient.post('/api/alerts/mark-all-read/');
  return data;
}

export async function getAlertDetail(alertId, { signal } = {}) {
  const { data } = await apiClient.get(`/api/alerts/${alertId}/`, {
    signal,
  });
  return data;
}

export async function updateAlertStatus(alertId, payload) {
  const { data } = await apiClient.patch(`/api/alerts/${alertId}/`, payload);
  return data;
}

export async function getExecutiveReport(params = {}, { signal } = {}) {
  const { data } = await apiClient.get('/api/analytics/reports/', {
    params: buildParams(params),
    signal,
  });
  return data;
}
