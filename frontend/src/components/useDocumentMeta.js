import { useEffect } from 'react';
import { buildSeoUrl, getDefaultSeoImage, SEO_SITE_NAME } from '../lib/seo';

function upsertNamedMeta(name, content) {
  let element = document.querySelector(`meta[name="${name}"]`);
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute('name', name);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
}

function upsertPropertyMeta(property, content) {
  let element = document.querySelector(`meta[property="${property}"]`);
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute('property', property);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
}

function upsertCanonical(href) {
  let element = document.querySelector('link[rel="canonical"]');
  if (!element) {
    element = document.createElement('link');
    element.setAttribute('rel', 'canonical');
    document.head.appendChild(element);
  }
  element.setAttribute('href', href);
}

function upsertStructuredData(structuredData) {
  const scriptId = 'trb-structured-data';
  let element = document.getElementById(scriptId);
  if (!element) {
    element = document.createElement('script');
    element.id = scriptId;
    element.type = 'application/ld+json';
    document.head.appendChild(element);
  }
  element.textContent = JSON.stringify(structuredData);
}

export function useDocumentMeta({
  title,
  description,
  noindex = false,
  canonicalPath,
  image,
  imageAlt = 'The Record Base',
  ogType = 'website',
  structuredData,
}) {
  const serializedStructuredData = structuredData ? JSON.stringify(structuredData) : '';

  useEffect(() => {
    const resolvedStructuredData = serializedStructuredData ? JSON.parse(serializedStructuredData) : null;
    const previousTitle = document.title;
    const selectors = {
      description: 'meta[name="description"]',
      robots: 'meta[name="robots"]',
      canonical: 'link[rel="canonical"]',
      ogTitle: 'meta[property="og:title"]',
      ogDescription: 'meta[property="og:description"]',
      ogType: 'meta[property="og:type"]',
      ogUrl: 'meta[property="og:url"]',
      ogImage: 'meta[property="og:image"]',
      ogImageAlt: 'meta[property="og:image:alt"]',
      ogSiteName: 'meta[property="og:site_name"]',
      twitterCard: 'meta[name="twitter:card"]',
      twitterTitle: 'meta[name="twitter:title"]',
      twitterDescription: 'meta[name="twitter:description"]',
      twitterImage: 'meta[name="twitter:image"]',
      twitterImageAlt: 'meta[name="twitter:image:alt"]',
      structuredData: '#trb-structured-data',
    };

    const previous = Object.fromEntries(
      Object.entries(selectors).map(([key, selector]) => {
        const element = document.querySelector(selector);
        return [key, element ? element.cloneNode(true) : null];
      }),
    );

    const resolvedTitle = title || previousTitle || SEO_SITE_NAME;
    const resolvedDescription = description || '';
    const resolvedPath = canonicalPath ?? `${window.location.pathname || '/'}${window.location.search || ''}`;
    const resolvedCanonicalUrl = buildSeoUrl(resolvedPath);
    const resolvedImage = image || getDefaultSeoImage();

    document.title = resolvedTitle;

    if (resolvedDescription) {
      upsertNamedMeta('description', resolvedDescription);
    }

    upsertNamedMeta('robots', noindex ? 'noindex, nofollow' : 'index, follow');
    upsertCanonical(resolvedCanonicalUrl);

    upsertPropertyMeta('og:title', resolvedTitle);
    upsertPropertyMeta('og:description', resolvedDescription);
    upsertPropertyMeta('og:type', ogType);
    upsertPropertyMeta('og:url', resolvedCanonicalUrl);
    upsertPropertyMeta('og:image', resolvedImage);
    upsertPropertyMeta('og:image:alt', imageAlt);
    upsertPropertyMeta('og:site_name', SEO_SITE_NAME);

    upsertNamedMeta('twitter:card', 'summary_large_image');
    upsertNamedMeta('twitter:title', resolvedTitle);
    upsertNamedMeta('twitter:description', resolvedDescription);
    upsertNamedMeta('twitter:image', resolvedImage);
    upsertNamedMeta('twitter:image:alt', imageAlt);

    if (resolvedStructuredData) {
      upsertStructuredData(resolvedStructuredData);
    }

    return () => {
      document.title = previousTitle;

      Object.entries(selectors).forEach(([key, selector]) => {
        const current = document.querySelector(selector);
        const prior = previous[key];

        if (!current && !prior) return;
        if (!prior) {
          current?.remove();
          return;
        }
        if (!current) {
          document.head.appendChild(prior);
          return;
        }
        current.replaceWith(prior);
      });
    };
  }, [title, description, noindex, canonicalPath, image, imageAlt, ogType, serializedStructuredData]);
}
