import { useEffect, useRef, useState } from 'react';
import { ResponsiveContainer } from 'recharts';

export function StableResponsiveContainer({
  children,
  className = 'h-full w-full min-w-0',
  placeholder = null,
}) {
  const containerRef = useRef(null);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return undefined;

    const updateReadiness = () => {
      const rect = element.getBoundingClientRect();
      setIsReady(rect.width > 0 && rect.height > 0);
    };

    updateReadiness();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateReadiness);
      return () => window.removeEventListener('resize', updateReadiness);
    }

    const observer = new ResizeObserver(() => {
      updateReadiness();
    });
    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  return (
    <div ref={containerRef} className={className}>
      {isReady ? (
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          {children}
        </ResponsiveContainer>
      ) : (
        placeholder
      )}
    </div>
  );
}
