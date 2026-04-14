import { useEffect } from 'react';

export function useDocumentMeta({ title, noindex = false }) {
  useEffect(() => {
    const previousTitle = document.title;
    const existingRobots = document.querySelector('meta[name="robots"]');
    const previousRobots = existingRobots?.getAttribute('content');
    let createdRobots = false;

    if (title) {
      document.title = title;
    }

    if (noindex) {
      const robots = existingRobots || document.createElement('meta');
      robots.setAttribute('name', 'robots');
      robots.setAttribute('content', 'noindex, nofollow');
      if (!existingRobots) {
        document.head.appendChild(robots);
        createdRobots = true;
      }
    }

    return () => {
      document.title = previousTitle;
      const robots = document.querySelector('meta[name="robots"]');
      if (robots) {
        if (previousRobots != null) {
          robots.setAttribute('content', previousRobots);
        } else if (createdRobots) {
          robots.remove();
        }
      }
    };
  }, [title, noindex]);
}
