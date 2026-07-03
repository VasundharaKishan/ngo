import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { API_BASE_URL } from '../api';
import logger from '../utils/logger';
import {
  ConfigContext,
  DEFAULT_CONFIG,
  type ConfigContextValue,
  type SiteConfig,
} from './useConfig';

// Fetch the public settings and merge with defaults so all required keys exist.
async function fetchPublicConfig(): Promise<SiteConfig> {
  const response = await fetch(`${API_BASE_URL}/settings/public`, {
    headers: {
      'Accept': 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch config: ${response.status}`);
  }

  const data: SiteConfig = await response.json();
  return { ...DEFAULT_CONFIG, ...data };
}

export function ConfigProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<SiteConfig>(DEFAULT_CONFIG);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  // All setState happens in promise callbacks: the loading/error resets live in
  // refetch() (only reached from event handlers) — the mount effect starts with
  // loading=true / error=null already.
  const loadConfig = useCallback(() => {
    return fetchPublicConfig()
      .then((mergedConfig) => {
        setConfig(mergedConfig);
        setError(null);

        // Apply theme CSS variables to document root
        applyThemeVariables(mergedConfig);
      })
      .catch((err) => {
        logger.error('ConfigContext', 'Failed to load site configuration:', err);
        setError(err instanceof Error ? err : new Error('Unknown error'));

        // Continue with defaults on error
        setConfig(DEFAULT_CONFIG);
        applyThemeVariables(DEFAULT_CONFIG);
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    await loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const value: ConfigContextValue = {
    config,
    loading,
    error,
    refetch,
  };

  return <ConfigContext.Provider value={value}>{children}</ConfigContext.Provider>;
}

// Helper function to apply theme variables to CSS
function applyThemeVariables(config: SiteConfig) {
  const root = document.documentElement;

  // Map config keys to CSS variable names
  const themeMap: Record<string, string> = {
    'theme.primary_color': '--primary',
    'theme.secondary_color': '--secondary',
    'theme.header_height': '--header-height',
  };

  Object.entries(themeMap).forEach(([configKey, cssVar]) => {
    const value = config[configKey];
    if (value) {
      root.style.setProperty(cssVar, value);
    }
  });

  // Update meta theme-color for mobile browsers
  const primaryColor = config['theme.primary_color'];
  if (primaryColor) {
    let metaTheme = document.querySelector('meta[name="theme-color"]');
    if (!metaTheme) {
      metaTheme = document.createElement('meta');
      metaTheme.setAttribute('name', 'theme-color');
      document.head.appendChild(metaTheme);
    }
    metaTheme.setAttribute('content', primaryColor);
  }
}
