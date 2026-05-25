import { api, clearTokens, getRefreshToken, saveAccessToken, saveRefreshToken } from './client';
import type { User } from '@/types';

type LoginResponse = {
  access_token?: string;
  token?: string;
  user?: User;
};

export async function login(email: string, password: string) {
  const { data } = await api.post<LoginResponse>('/mobile/auth/login', { email, password });
  const token = data.access_token || data.token;
  if (token) {
    await saveAccessToken(token);
  }
  if (data.refresh_token) {
    await saveRefreshToken(data.refresh_token);
  }
  return data.user || null;
}

export async function logout() {
  try {
    await api.post('/mobile/auth/logout', { refresh_token: await getRefreshToken() });
  } finally {
    await clearTokens();
  }
}

export async function getCurrentUser() {
  const { data } = await api.get<{ user: User }>('/mobile/auth/me');
  return data.user;
}
