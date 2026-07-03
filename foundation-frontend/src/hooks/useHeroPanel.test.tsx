import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { API_BASE_URL } from '../api';
import type { PublicHeroPanel } from './useHeroPanel';

// Silence expected error logging from failure-path tests
vi.mock('../utils/logger', () => ({
  default: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

type HookModule = typeof import('./useHeroPanel');

// The hook memoises its response in a module-level cache, so each test imports
// a fresh copy of the module after resetting the module registry.
async function freshImport(): Promise<HookModule> {
  vi.resetModules();
  return await import('./useHeroPanel');
}

function makeConsumer(useHeroPanel: HookModule['useHeroPanel']) {
  return function Consumer() {
    const { loading, panel } = useHeroPanel();
    if (loading) return <div data-testid="loading">Loading…</div>;
    if (!panel) return <div data-testid="fallback">fallback</div>;
    return <div data-testid="panel">{panel.headline}</div>;
  };
}

const panelResponse: PublicHeroPanel = {
  eyebrow: 'Live now',
  headline: 'Admin headline',
  subtitle: 'Admin subtitle',
  primaryCtaLabel: 'Donate',
  primaryCtaHref: '/donate',
  secondaryCtaLabel: null,
  secondaryCtaHref: null,
  backgroundImageUrl: null,
  backgroundFocus: 'CENTER',
};

const fetchMock = vi.fn();

describe('useHeroPanel', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fetches the public hero panel and exposes it once loaded', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => panelResponse,
    });

    const { useHeroPanel } = await freshImport();
    const Consumer = makeConsumer(useHeroPanel);
    render(<Consumer />);

    expect(screen.getByTestId('loading')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByTestId('panel')).toHaveTextContent('Admin headline');
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(`${API_BASE_URL}/public/hero-panel`);
  });

  it('resolves to null when the panel is disabled (204 No Content)', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 204,
      json: async () => {
        throw new Error('204 has no body');
      },
    });

    const { useHeroPanel } = await freshImport();
    const Consumer = makeConsumer(useHeroPanel);
    render(<Consumer />);

    await waitFor(() => {
      expect(screen.getByTestId('fallback')).toBeInTheDocument();
    });
  });

  it('resolves to null on a non-ok HTTP response', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({}),
    });

    const { useHeroPanel } = await freshImport();
    const Consumer = makeConsumer(useHeroPanel);
    render(<Consumer />);

    await waitFor(() => {
      expect(screen.getByTestId('fallback')).toBeInTheDocument();
    });
  });

  it('resolves to null on a network error', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network down'));

    const { useHeroPanel } = await freshImport();
    const Consumer = makeConsumer(useHeroPanel);
    render(<Consumer />);

    await waitFor(() => {
      expect(screen.getByTestId('fallback')).toBeInTheDocument();
    });
  });

  it('shares one network call across sibling mounts and remounts (module cache)', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => panelResponse,
    });

    const { useHeroPanel } = await freshImport();
    const Consumer = makeConsumer(useHeroPanel);

    const first = render(
      <>
        <Consumer />
        <Consumer />
      </>
    );

    await waitFor(() => {
      expect(screen.getAllByTestId('panel')).toHaveLength(2);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    first.unmount();

    // A remount serves the cached panel without a second fetch, and skips the
    // loading state entirely because the cache is already warm.
    render(<Consumer />);
    expect(screen.getByTestId('panel')).toHaveTextContent('Admin headline');
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  it('maps every background focus to a CSS object-position', async () => {
    const { focusToObjectPosition } = await freshImport();

    expect(focusToObjectPosition.CENTER).toBe('center');
    expect(focusToObjectPosition.LEFT).toBe('left center');
    expect(focusToObjectPosition.RIGHT).toBe('right center');
    expect(focusToObjectPosition.TOP).toBe('center top');
    expect(focusToObjectPosition.BOTTOM).toBe('center bottom');
  });
});
