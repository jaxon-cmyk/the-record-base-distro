import axios from "axios";
import { getBackendBaseUrl } from "../lib/backendUrl";

const api = axios.create({
  baseURL: `${getBackendBaseUrl()}/api/alarm`,
  withCredentials: true,
  timeout: 15000,
});

export async function getSessionState() {
  const { data } = await api.get("/auth/me");
  return data;
}

export async function loginWithPassword(email, password) {
  const { data } = await api.post("/auth/login", { email, password });
  return data;
}

export async function loginWithDemoAccount(name = "Monitoring Operator") {
  const { data } = await api.post("/auth/demo", {
    email: "alarm-demo@therecordbase.com",
    name,
  });
  return data;
}

export async function linkTrbAccount() {
  const { data } = await api.post("/auth/link-trb");
  return data;
}

export async function logout() {
  const { data } = await api.post("/auth/logout");
  return data;
}

export async function refreshState() {
  const { data } = await api.get("/state");
  return data;
}

export async function updatePanelState(payload) {
  const { data } = await api.put("/state", payload);
  return data;
}

export async function createEvent(payload) {
  const { data } = await api.post("/events", payload);
  return data;
}

export function exportEventsUrl() {
  return `${getBackendBaseUrl()}/api/alarm/events/export.csv`;
}
