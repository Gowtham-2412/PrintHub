import axios from 'axios';

const envBase = import.meta.env.VITE_API_BASE_URL?.trim();
const defaultDevBase = '/api/v1';
const defaultProdBase = 'http://localhost:5000/api/v1';
const rawBase = envBase || (import.meta.env.DEV ? defaultDevBase : defaultProdBase);

export const API_BASE_URL = rawBase.endsWith('/api') ? `${rawBase}/v1` : rawBase;
export const SOCKET_BASE_URL = envBase
  ? API_BASE_URL.replace(/\/api\/v1\/?$/, '')
  : import.meta.env.DEV
    ? window.location.origin
    : 'http://localhost:5000';

// Keep short-lived access token strictly in memory — NEVER in localStorage
let inMemoryAccessToken = null;
let refreshPromise = null;
let onUnauthorizedCallback = null;
let onTokenRefreshedCallback = null;

export const setAccessToken = (token) => {
  inMemoryAccessToken = token || null;
};

export const getAccessToken = () => inMemoryAccessToken;

export const registerUnauthorizedHandler = (cb) => {
  onUnauthorizedCallback = cb;
};

export const registerTokenRefreshListener = (cb) => {
  onTokenRefreshedCallback = cb;
};

const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
});

/**
 * Deduplicated session refresh so StrictMode double-mounts and concurrent
 * requests never trigger parallel refresh token rotations.
 */
export const refreshSession = async () => {
  if (!refreshPromise) {
    refreshPromise = api
      .post('/auth/refresh')
      .then((res) => {
        const newToken = res.data?.accessToken || null;
        setAccessToken(newToken);
        onTokenRefreshedCallback?.(res.data);
        return res.data;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
};

api.interceptors.request.use(
  (config) => {
    if (inMemoryAccessToken && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${inMemoryAccessToken}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status;
    const errCode = error.response?.data?.error;

    if (
      status === 401 &&
      errCode === 'TOKEN_EXPIRED' &&
      originalRequest &&
      !originalRequest._retry &&
      !originalRequest.url?.includes('/auth/refresh')
    ) {
      originalRequest._retry = true;
      try {
        const data = await refreshSession();
        const nextToken = data?.accessToken;
        if (nextToken) {
          originalRequest.headers.Authorization = `Bearer ${nextToken}`;
          return api(originalRequest);
        }
      } catch {
        setAccessToken(null);
        onUnauthorizedCallback?.();
      }
    }

    return Promise.reject(error);
  }
);

export default api;
