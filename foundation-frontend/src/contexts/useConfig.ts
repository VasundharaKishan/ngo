/**
 * Site-config context object, consumer hooks and defaults, kept separate from
 * ConfigProvider so the provider file only exports a component
 * (react-refresh requirement).
 */
import { createContext, useContext } from 'react';

export interface SiteConfig {
  'homepage.featured_campaigns_count'?: string;
  'campaigns_page.items_per_page'?: string;
  'site.name'?: string;
  'site.tagline'?: string;
  'site.logo_url'?: string;
  'theme.primary_color'?: string;
  'theme.secondary_color'?: string;
  'theme.header_height'?: string;
  'contact.email'?: string;
  'contact.phone'?: string;
  [key: string]: string | undefined;
}

export interface ConfigContextValue {
  config: SiteConfig;
  loading: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
}

export const ConfigContext = createContext<ConfigContextValue | undefined>(undefined);

// Default values shown only when the config API is unreachable.
// Use generic placeholders so no real org data leaks if the API is down.
export const DEFAULT_CONFIG: SiteConfig = {
  'site.name': 'Your Organisation',
  'site.tagline': 'Empowering communities worldwide',
  'site.logo_url': '/logo.png',
  'theme.primary_color': '#2563eb',
  'theme.secondary_color': '#7c3aed',
  'theme.header_height': '76px',
  'homepage.featured_campaigns_count': '3',
  'campaigns_page.items_per_page': '12',
  'contact.email': 'contact@example.org',
  'contact.phone': '',
};

export function useConfig(): ConfigContextValue {
  const context = useContext(ConfigContext);
  if (context === undefined) {
    throw new Error('useConfig must be used within a ConfigProvider');
  }
  return context;
}

// Helper hooks for commonly used config values
export function useSiteName(): string {
  const { config } = useConfig();
  return config['site.name'] || DEFAULT_CONFIG['site.name']!;
}

export function useSiteTagline(): string {
  const { config } = useConfig();
  return config['site.tagline'] || DEFAULT_CONFIG['site.tagline']!;
}

export function useSiteLogo(): string {
  const { config } = useConfig();
  const raw = config['site.logo_url'] || DEFAULT_CONFIG['site.logo_url']!;
  // Ensure og:image is always an absolute URL — social crawlers (Facebook, Twitter,
  // LinkedIn) silently ignore relative paths.  Prepend the current origin when the
  // stored value starts with "/" (relative path, e.g. the default "/logo.png").
  if (typeof window !== 'undefined' && raw.startsWith('/')) {
    return `${window.location.origin}${raw}`;
  }
  return raw;
}

export function useFeaturedCampaignsCount(): number {
  const { config } = useConfig();
  const value = config['homepage.featured_campaigns_count'] || DEFAULT_CONFIG['homepage.featured_campaigns_count'];
  return parseInt(value!, 10);
}

export function useCampaignsPerPage(): number {
  const { config } = useConfig();
  const value = config['campaigns_page.items_per_page'] || DEFAULT_CONFIG['campaigns_page.items_per_page'];
  const parsed = parseInt(value!, 10);
  return parsed > 0 ? parsed : 12; // guard against 0 or NaN from bad config values
}
