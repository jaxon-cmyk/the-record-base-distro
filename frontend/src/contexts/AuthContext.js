import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import axios from 'axios';

const AuthContext = createContext(null);

const backendBaseUrl = (process.env.REACT_APP_BACKEND_URL || window.location.origin).replace(/\/$/, '');
const API = `${backendBaseUrl}/api`;
const USER_CACHE_KEY = 'auth_user';

function formatApiErrorDetail(detail) {
  if (detail == null) return "Something went wrong. Please try again.";
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail))
    return detail.map((e) => (e && typeof e.msg === "string" ? e.msg : JSON.stringify(e))).filter(Boolean).join(" ");
  if (detail && typeof detail.msg === "string") return detail.msg;
  return String(detail);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const cacheUser = useCallback((nextUser) => {
    if (!nextUser) return;
    localStorage.setItem(USER_CACHE_KEY, JSON.stringify(nextUser));
  }, []);

  const getCachedUser = useCallback(() => {
    try {
      const raw = localStorage.getItem(USER_CACHE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, []);

  const refreshSession = useCallback(async () => {
    const { data } = await axios.post(`${API}/auth/refresh`, {}, { withCredentials: true });
    if (data?.token) {
      localStorage.setItem('token', data.token);
    }
    return data?.token || null;
  }, []);

  const checkAuth = useCallback(async () => {
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        const refreshedToken = await refreshSession();
        if (!refreshedToken) {
          setUser(false);
          return;
        }
      }

      const activeToken = localStorage.getItem('token');
      const { data } = await axios.get(`${API}/auth/me`, {
        headers: activeToken ? { Authorization: `Bearer ${activeToken}` } : {},
        withCredentials: true
      });
      setUser(data);
      cacheUser(data);
    } catch (e) {
      if (e?.response?.status === 401) {
        try {
          await refreshSession();
          const retryToken = localStorage.getItem('token');
          if (retryToken) {
            const { data } = await axios.get(`${API}/auth/me`, {
              headers: { Authorization: `Bearer ${retryToken}` },
              withCredentials: true
            });
            setUser(data);
            cacheUser(data);
            return;
          }
        } catch (refreshErr) {
          console.error('Failed to refresh session:', refreshErr);
        }
      }
      if (e?.response?.status === 403) {
        localStorage.removeItem('token');
        localStorage.removeItem(USER_CACHE_KEY);
        setUser(false);
        setError(formatApiErrorDetail(e.response?.data?.detail));
        return;
      }
      const cachedUser = getCachedUser();
      if (cachedUser) {
        setUser(cachedUser);
        setError('We could not refresh your session right now, but you are still signed in locally.');
      } else {
        setUser(false);
      }
    } finally {
      setLoading(false);
    }
  }, [cacheUser, getCachedUser, refreshSession]);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  const login = async (email, password) => {
    setError(null);
    try {
      const { data } = await axios.post(`${API}/auth/login`, { email, password }, { withCredentials: true });
      localStorage.setItem('token', data.token);
      setUser(data);
      cacheUser(data);
      return data;
    } catch (e) {
      const msg = formatApiErrorDetail(e.response?.data?.detail);
      setError(msg);
      throw new Error(msg);
    }
  };

  const register = async (payloadOrEmail, password, name) => {
    setError(null);
    try {
      const payload = typeof payloadOrEmail === 'object' && payloadOrEmail !== null
        ? payloadOrEmail
        : { email: payloadOrEmail, password, name };
      const { data } = await axios.post(`${API}/auth/register`, payload, { withCredentials: true });
      localStorage.setItem('token', data.token);
      setUser(data);
      cacheUser(data);
      return data;
    } catch (e) {
      const msg = formatApiErrorDetail(e.response?.data?.detail);
      setError(msg);
      throw new Error(msg);
    }
  };

  const logout = async () => {
    try {
      await axios.post(`${API}/auth/logout`, {}, { withCredentials: true });
    } catch (e) {
      // ignore
    }
    localStorage.removeItem('token');
    localStorage.removeItem(USER_CACHE_KEY);
    setUser(false);
  };

  const refreshUser = async () => {
    await checkAuth();
  };

  return (
    <AuthContext.Provider value={{ user, loading, error, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
