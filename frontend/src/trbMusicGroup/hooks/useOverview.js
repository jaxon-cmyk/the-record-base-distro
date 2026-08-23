import { useEffect, useState } from "react";
import axios from "axios";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

// Fetches the real, public-safe label snapshot from the TRB API (via our backend).
export default function useOverview() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await axios.get(`${API}/overview`);
        setData(res.data);
      } catch (e) {
        setError(e?.response?.data?.detail || "Failed to load live data.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return { data, loading, error };
}

// Format big numbers like 1200000 -> "1.2M"
export const fmt = (n) => {
  const num = Number(n) || 0;
  if (num >= 1e9) return (num / 1e9).toFixed(1).replace(/\.0$/, "") + "B";
  if (num >= 1e6) return (num / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
  if (num >= 1e3) return (num / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
  return String(num);
};

export const money = (n) => {
  const num = Number(n) || 0;
  return "$" + num.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
