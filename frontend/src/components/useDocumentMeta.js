import { useEffect } from 'react';

export function useDocumentMeta({ title, description, noindex = false }) {
  useEffect(() => {
    const previousTitle = document.title;
    const existingRobots = document.querySelector('meta[name="robots"]');
    const existingDescription = document.querySelector('meta[name="description"]');
    const previousRobots = existingRobots?.getAttribute('content');
    const previousDescription = existingDescription?.getAttribute('content');
    let createdRobots = false;
    let createdDescription = false;

    if (title) {
      document.title = title;
    }

    if (description) {
      const metaDescription = existingDescription || document.createElement('meta');
      metaDescription.setAttribute('name', 'description');
      metaDescription.setAttribute('content', description);
      if (!existingDescription) {
        document.head.appendChild(metaDescription);
        createdDescription = true;
      }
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
      const metaDescription = document.querySelector('meta[name="description"]');
      if (metaDescription) {
        if (previousDescription != null) {
          metaDescription.setAttribute('content', previousDescription);
        } else if (createdDescription) {
          metaDescription.remove();
        }
      }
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
