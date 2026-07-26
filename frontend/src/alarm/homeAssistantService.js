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

export async function requestPasswordSetupToken(email) {
  const { data } = await api.post("/auth/password-setup-check", { email });
  return data;
}

export async function completePasswordSetup(email, setupToken, newPassword) {
  const { data } = await api.post("/auth/complete-password-setup", {
    email,
    setup_token: setupToken,
    new_password: newPassword,
  });
  return data;
}

export function formatAlarmApiError(error, fallback = "Something went wrong. Please try again.") {
  const payload = error?.response?.data;
  const detail = payload?.detail ?? payload?.message;
  if (typeof detail === "string" && detail.trim()) return detail.trim();
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => {
        if (typeof item === "string") return item;
        if (typeof item?.msg === "string") return item.msg;
        return "";
      })
      .filter(Boolean);
    if (messages.length) return messages.join(" ");
  }
  if (typeof detail?.msg === "string" && detail.msg.trim()) return detail.msg.trim();
  return fallback;
}

export function isAlarmAuthError(error) {
  return [401, 403].includes(Number(error?.response?.status));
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
