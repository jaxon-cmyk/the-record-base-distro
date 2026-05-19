import { api, clearAccessToken, saveAccessToken } from './client';
import type { User } from '@/types';

type LoginResponse = {
  access_token?: string;
  token?: string;
  user?: User;
};

export async function login(email: string, password: string) {
  const { data } = await api.post<LoginResponse>('/auth/login', { email, password });
  const token = data.access_token || data.token;
  if (token) {
    await saveAccessToken(token);
  }
  return data.user || null;
}

export async function logout() {
  try {
    await api.post('/auth/logout');
  } finally {
    await clearAccessToken();
  }
}

export async function getCurrentUser() {
  const { data } = await api.get<User>('/auth/me');
  return data;
}
