import axios from 'axios';

export const API_BASE_URL = 'http://127.0.0.1:8000';

const AUTH_EXCLUDED_PATHS = ['/api/auth/login/', '/api/auth/refresh/'];

let authHandlers = {
  getAccessToken: () => null,
  getRefreshToken: () => null,
  onTokenRefreshed: () => {},
  onAuthFailure: () => {},
};

let refreshPromise = null;

/**
 * Register Zustand auth store callbacks without creating circular imports.
 */
export function registerAuthHandlers(handlers) {
  authHandlers = { ...authHandlers, ...handlers };
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use(
  (config) => {
    const token = authHandlers.getAccessToken();
    const isExcluded = AUTH_EXCLUDED_PATHS.some((path) =>
      config.url?.includes(path)
    );

    if (token && !isExcluded) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
  },
  (error) => Promise.reject(error)
);

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (!originalRequest || error.response?.status !== 401) {
      return Promise.reject(error);
    }

    const isExcluded = AUTH_EXCLUDED_PATHS.some((path) =>
      originalRequest.url?.includes(path)
    );

    if (isExcluded || originalRequest._retry) {
      return Promise.reject(error);
    }

    const refreshToken = authHandlers.getRefreshToken();
    if (!refreshToken) {
      authHandlers.onAuthFailure();
      return Promise.reject(error);
    }

    originalRequest._retry = true;

    try {
      if (!refreshPromise) {
        refreshPromise = axios
          .post(
            `${API_BASE_URL}/api/auth/refresh/`,
            { refresh: refreshToken },
            {
              timeout: 15000,
              headers: { 'Content-Type': 'application/json' },
            }
          )
          .then((res) => {
            const { access, refresh } = res.data;
            authHandlers.onTokenRefreshed(access, refresh);
            return access;
          })
          .finally(() => {
            refreshPromise = null;
          });
      }

      const newAccessToken = await refreshPromise;
      originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
      return apiClient(originalRequest);
    } catch (refreshError) {
      authHandlers.onAuthFailure();
      return Promise.reject(refreshError);
    }
  }
);

/**
 * Extract a clear, user-friendly error message from an Axios error.
 */
export function extractApiError(error, fallbackMessage = 'An unexpected error occurred.') {
  if (!error) return fallbackMessage;

  if (error.response?.data) {
    const data = error.response.data;
    if (typeof data === 'string') return data;
    if (typeof data.detail === 'string') return data.detail;
    if (Array.isArray(data.non_field_errors) && data.non_field_errors[0]) {
      return data.non_field_errors[0];
    }

    const firstFieldError = Object.values(data).find(
      (val) => Array.isArray(val) && typeof val[0] === 'string'
    );
    if (firstFieldError) return firstFieldError[0];
  }

  if (error.code === 'ERR_NETWORK' || !error.response) {
    return 'Unable to reach the server. Please verify the backend service is running.';
  }

  return error.message || fallbackMessage;
}
