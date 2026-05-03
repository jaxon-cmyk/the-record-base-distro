import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { getBackendBaseUrl } from '../lib/backendUrl';

const AuthContext = createContext(null);

const backendBaseUrl = getBackendBaseUrl();
const API = `${backendBaseUrl}/api`;
const USER_CACHE_KEY = 'auth_user';
const AUTH_REQUEST_TIMEOUT_MS = 8000;

function readCachedUser() {
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function formatApiErrorDetail(detail) {
  if (detail == null) return "Something went wrong. Please try again.";
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail))
    return detail.map((e) => (e && typeof e.msg === "string" ? e.msg : JSON.stringify(e))).filter(Boolean).join(" ");
  if (detail && typeof detail.msg === "string") return detail.msg;
  return String(detail);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => readCachedUser());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const cacheUser = useCallback((nextUser) => {
    if (!nextUser) return;
    localStorage.setItem(USER_CACHE_KEY, JSON.stringify(nextUser));
  }, []);

  const getCachedUser = useCallback(() => {
    return readCachedUser();
  }, []);

  const fetchCurrentUser = useCallback(async () => {
    const { data } = await axios.get(`${API}/auth/me`, {
      withCredentials: true,
      timeout: AUTH_REQUEST_TIMEOUT_MS,
    });
    setUser(data);
    cacheUser(data);
    return data;
  }, [cacheUser]);

  const checkAuth = useCallback(async () => {
    try {
      await fetchCurrentUser();
    } catch (e) {
      const responseStatus = e?.response?.status;

      if (e?.response?.status === 401) {
        try {
          await axios.post(`${API}/auth/refresh`, {}, {
            withCredentials: true,
            timeout: AUTH_REQUEST_TIMEOUT_MS,
          });
          await fetchCurrentUser();
          return;
        } catch (refreshErr) {
          const refreshStatus = refreshErr?.response?.status;
          if (refreshErr?.response?.status !== 401) {
            console.error('Failed to refresh session:', refreshErr);
          }
          if (refreshStatus === 401 || refreshStatus === 403) {
            localStorage.removeItem('token');
            localStorage.removeItem(USER_CACHE_KEY);
            setUser(false);
            setError(null);
            return;
          }
        }
      }
      if (responseStatus === 403) {
        localStorage.removeItem('token');
        localStorage.removeItem(USER_CACHE_KEY);
        setUser(false);
        setError(formatApiErrorDetail(e.response?.data?.detail));
        return;
      }

      if (responseStatus === 401) {
        localStorage.removeItem('token');
        localStorage.removeItem(USER_CACHE_KEY);
        setUser(false);
        setError(null);
        return;
      }

      const isNetworkLikeFailure = !responseStatus;
      if (isNetworkLikeFailure) {
        const cachedUser = getCachedUser();
        if (cachedUser) {
          setUser(cachedUser);
          setError('We could not refresh your session right now, but you are still signed in locally.');
          return;
        }
      }

      setUser(false);
    } finally {
      setLoading(false);
    }
  }, [fetchCurrentUser, getCachedUser]);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  const login = async (email, password) => {
    setError(null);
    try {
      const { data } = await axios.post(`${API}/auth/login`, { email, password }, { withCredentials: true });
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
