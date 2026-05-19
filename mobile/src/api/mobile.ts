import { api } from './client';
import type { Award, EarningsSummary, NotificationItem, Release, Ticket } from '@/types';

export async function getDashboard() {
  const { data } = await api.get('/mobile/dashboard');
  return data;
}

export async function getReleases() {
  const { data } = await api.get<Release[]>('/releases', { params: { owned_only: true, limit: 100 } });
  return Array.isArray(data) ? data : (data as any).releases || [];
}

export async function getRelease(id: string) {
  const { data } = await api.get<Release>(`/releases/${id}`);
  return (data as any).release || data;
}

export async function getAwards() {
  const { data } = await api.get<Award[]>('/artist-awards');
  return Array.isArray(data) ? data : (data as any).awards || [];
}

export async function getBankSummary() {
  const { data } = await api.get<EarningsSummary>('/bank/summary');
  return data;
}

export async function getTickets() {
  const { data } = await api.get<Ticket[]>('/support/tickets');
  return Array.isArray(data) ? data : (data as any).tickets || [];
}

export async function getNotifications() {
  const { data } = await api.get<NotificationItem[]>('/mobile/notifications');
  return Array.isArray(data) ? data : (data as any).notifications || [];
}
