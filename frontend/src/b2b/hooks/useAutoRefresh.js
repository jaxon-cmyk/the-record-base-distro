import { useEffect, useRef } from "react";

/**
 * Run `fn` every `intervalMs` (default 60s) while the tab is visible.
 * Skips ticks when the document is hidden, runs once immediately on visibility return.
 */
export function useAutoRefresh(fn, intervalMs = 60000) {
  const ref = useRef(fn);
  ref.current = fn;

  useEffect(() => {
    let id = null;

    const tick = () => {
      if (document.visibilityState === "visible") {
        try { ref.current?.(); } catch (e) { /* swallow */ }
      }
    };

    const start = () => {
      if (id) return;
      id = setInterval(tick, intervalMs);
    };
    const stop = () => { if (id) { clearInterval(id); id = null; } };

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        // fire immediately when becoming visible
        try { ref.current?.(); } catch (e) {}
        start();
      } else {
        stop();
      }
    };

    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [intervalMs]);
}
