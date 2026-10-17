import { buildPublicSiteUrl } from './backendUrl';
import { SUPPORT_CENTER_URL, SUPPORT_EMAIL } from './support';

export const SEO_SITE_NAME = 'The Record Base';
export const SEO_SITE_URL = 'https://therecordbase.com';
export const SEO_DEFAULT_DESCRIPTION = 'Distribute music, launch smarter releases, and manage label workflows with a public-facing platform built for artists, labels, and managers.';
// Social crawlers expect a raster image and generally do not render SVG favicons.
// Keep this at a fixed 1200 × 630 so links have a reliable, full-size preview.
export const SEO_DEFAULT_IMAGE_PATH = '/og-image.png';

export function buildSeoUrl(path = '') {
  const normalizedPath = !path
    ? ''
    : path.startsWith('/')
      ? path
      : `/${path}`;

  return buildPublicSiteUrl(normalizedPath) || `${SEO_SITE_URL}${normalizedPath}`;
}

export function getDefaultSeoImage() {
  return buildSeoUrl(SEO_DEFAULT_IMAGE_PATH);
}

export function createOrganizationSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SEO_SITE_NAME,
    url: SEO_SITE_URL,
    logo: getDefaultSeoImage(),
    contactPoint: [
      {
        '@type': 'ContactPoint',
        contactType: 'customer support',
        email: SUPPORT_EMAIL,
        url: SUPPORT_CENTER_URL,
      },
      {
        '@type': 'ContactPoint',
        contactType: 'sales',
        email: 'corporate@therecordbase.com',
        url: buildSeoUrl('/pricing'),
      },
    ],
  };
}

export function createWebSiteSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SEO_SITE_NAME,
    url: SEO_SITE_URL,
  };
}

export function createBreadcrumbSchema(items = []) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: buildSeoUrl(item.path),
    })),
  };
}

export function createArticleSchema({
  headline,
  description,
  path,
  image,
  datePublished,
  dateModified,
  section,
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline,
    description,
    url: buildSeoUrl(path),
    image: image || getDefaultSeoImage(),
    datePublished: datePublished || undefined,
    dateModified: dateModified || datePublished || undefined,
    articleSection: section || undefined,
    author: {
      '@type': 'Organization',
      name: SEO_SITE_NAME,
    },
    publisher: {
      '@type': 'Organization',
      name: SEO_SITE_NAME,
      logo: {
        '@type': 'ImageObject',
        url: getDefaultSeoImage(),
      },
    },
  };
}

export function createFaqSchema(items = []) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.a,
      },
    })),
  };
}

export function createProfileSchema({
  type = 'Person',
  name,
  description,
  path,
  image,
  sameAs = [],
}) {
  return {
    '@context': 'https://schema.org',
    '@type': type,
    name,
    description: description || undefined,
    url: buildSeoUrl(path),
    image: image || undefined,
    sameAs: sameAs.filter(Boolean),
  };
}

export function createMusicReleaseSchema({ title, artist, path, image, releaseDate, type = 'MusicAlbum' }) {
  return {
    '@context': 'https://schema.org',
    '@type': type,
    name: title,
    url: buildSeoUrl(path),
    image: image || getDefaultSeoImage(),
    datePublished: releaseDate || undefined,
    byArtist: artist ? {
      '@type': 'MusicGroup',
      name: artist,
    } : undefined,
  };
}
