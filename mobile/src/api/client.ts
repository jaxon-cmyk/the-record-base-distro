import axios from 'axios';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'trb_mobile_access_token';
const REFRESH_TOKEN_KEY = 'trb_mobile_refresh_token';
const configuredBaseUrl = Constants.expoConfig?.extra?.apiBaseUrl as string | undefined;

export const API_BASE_URL = configuredBaseUrl || 'https://therecordbase.com/api';

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
});

let refreshPromise: Promise<string | null> | null = null;

api.interceptors.request.use(async (config) => {
  const token = await SecureStore.getItemAsync(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalConfig = error.config || {};
    const requestUrl = String(originalConfig.url || '');
    const shouldRefresh =
      error.response?.status === 401 &&
      !originalConfig._retryAfterRefresh &&
      !requestUrl.includes('/auth/login') &&
      !requestUrl.includes('/auth/refresh') &&
      !requestUrl.includes('/auth/logout');

    if (!shouldRefresh) {
      throw error;
    }

    if (!refreshPromise) {
      refreshPromise = refreshAccessToken().finally(() => {
        refreshPromise = null;
      });
    }
    const nextToken = await refreshPromise;
    if (!nextToken) {
      await clearTokens();
      throw error;
    }

    originalConfig._retryAfterRefresh = true;
    originalConfig.headers = {
      ...(originalConfig.headers || {}),
      Authorization: `Bearer ${nextToken}`,
    };
    return api(originalConfig);
  },
);

export async function saveAccessToken(token: string) {
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function saveRefreshToken(token: string) {
  await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token);
}

export async function clearAccessToken() {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}

export async function clearTokens() {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
  await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
}

export async function getAccessToken() {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function getRefreshToken() {
  return SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
}

async function refreshAccessToken() {
  const refreshToken = await getRefreshToken();
  if (!refreshToken) return null;

  const { data } = await api.post(
    '/mobile/auth/refresh',
    { refresh_token: refreshToken },
    { _retryAfterRefresh: true } as any,
  );
  const accessToken = data?.access_token;
  const nextRefreshToken = data?.refresh_token;
  if (accessToken) {
    await saveAccessToken(accessToken);
  }
  if (nextRefreshToken) {
    await saveRefreshToken(nextRefreshToken);
  }
  return accessToken || null;
}
