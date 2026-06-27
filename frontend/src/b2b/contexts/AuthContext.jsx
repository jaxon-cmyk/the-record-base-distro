import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { api } from "@/b2b/lib/api";

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  // null = checking, false = anon, object = authed
  const [state, setState] = useState({ user: null, tenant: null, loading: true });

  const refresh = useCallback(async () => {
    try {
      // Suppress 401 console noise on unauthenticated pages by skipping it as expected
      const { data } = await api.get("/auth/me", { validateStatus: (s) => s === 200 || s === 401 || s === 403 });
      if (!data?.user) {
        setState({ user: false, tenant: null, loading: false });
        return null;
      }
      setState({ user: data.user, tenant: data.tenant, loading: false });
      return data.user;
    } catch {
      setState({ user: false, tenant: null, loading: false });
      return null;
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const login = async (email, password) => {
    await api.post("/auth/login", { email, password });
    return refresh();
  };

  const logout = async () => {
    try { await api.post("/auth/logout"); } catch {}
    setState({ user: false, tenant: null, loading: false });
  };

  return (
    <AuthCtx.Provider value={{ ...state, login, logout, refresh, setState }}>
      {children}
    </AuthCtx.Provider>
  );
}

export const useAuth = () => useContext(AuthCtx);

export function roleHome(role) {
  if (role === "super_admin" || role === "admin") return "/app/admin";
  if (role === "tenant_super_admin" || role === "tenant_admin") return "/app/tenant";
  if (role === "artist") return "/app/artist";
  return "/login";
}
