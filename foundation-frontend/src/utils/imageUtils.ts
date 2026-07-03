/**
 * Image URL helpers for requesting campaign images at the right size per context.
 *
 * Campaign images are self-hosted under /campaigns/<id>.webp (1000px detail) with a
 * matching /campaigns/<id>-thumb.webp (600×400 card crop). Legacy/admin Unsplash URLs
 * are still resized via query params. Any other path (e.g. admin uploads) is returned
 * unchanged.
 */

const LOCAL_CAMPAIGN_PREFIX = '/campaigns/';

/**
 * Returns a URL sized for a small card thumbnail (600×400, 3:2 — matches the card
 * container's aspect-ratio). For self-hosted campaign images this is the pre-generated
 * `-thumb` variant; for Unsplash URLs it requests a cropped size.
 */
export function getThumbnailUrl(url: string): string {
  if (!url) return url;
  if (url.startsWith(LOCAL_CAMPAIGN_PREFIX) && url.endsWith('.webp') && !url.endsWith('-thumb.webp')) {
    return url.replace(/\.webp$/, '-thumb.webp');
  }
  if (!url.includes('unsplash.com')) return url;
  const base = url.split('?')[0];
  return `${base}?w=600&h=400&fit=crop&auto=format&q=75`;
}

/**
 * Returns a URL sized for the campaign detail page hero image. Self-hosted campaign
 * images are already 1000px and returned as-is; Unsplash URLs request a wide size.
 */
export function getDetailUrl(url: string): string {
  if (!url) return url;
  if (url.startsWith(LOCAL_CAMPAIGN_PREFIX)) return url;
  if (!url.includes('unsplash.com')) return url;
  const base = url.split('?')[0];
  return `${base}?w=1200&auto=format&q=85`;
}

/**
 * Resolve an image URL to an absolute URL for use in social/OG meta tags
 * (scrapers need an absolute href). Already-absolute URLs are returned unchanged.
 */
export function toAbsoluteUrl(url: string | undefined | null): string | undefined {
  if (!url) return undefined;
  if (/^https?:\/\//i.test(url)) return url;
  if (typeof window !== 'undefined') {
    return `${window.location.origin}${url.startsWith('/') ? '' : '/'}${url}`;
  }
  return url;
}
