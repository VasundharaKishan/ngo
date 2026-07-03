import { createRef } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import GeneralSettingsTab from './GeneralSettingsTab';
import { API_BASE_URL } from '../../api';
import type { SiteSetting, TabRef } from './types';

const mockAuthFetch = vi.fn();

vi.mock('../../utils/auth', () => ({
  authFetch: (...args: unknown[]) => mockAuthFetch(...args),
}));

const siteName: SiteSetting = {
  key: 'site.name',
  value: 'Yugal Savitri Seva',
  type: 'STRING',
  isPublic: true,
  description: 'Site name',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  updatedBy: 'admin',
};

const logoUrl: SiteSetting = {
  ...siteName,
  key: 'site.logo_url',
  value: '/logo.png',
  description: 'Logo path',
};

const itemsPerPage: SiteSetting = {
  ...siteName,
  key: 'campaigns_page.items_per_page',
  value: '12',
  type: 'INTEGER',
  isPublic: false,
  description: 'Campaigns per page',
};

const baseSettings: SiteSetting[] = [siteName, logoUrl, itemsPerPage];

function renderTab() {
  const ref = createRef<TabRef>();
  const showToast = vi.fn();
  const utils = render(<GeneralSettingsTab ref={ref} showToast={showToast} />);
  return { ref, showToast, ...utils };
}

function callWithMethod(method: string): [string, RequestInit] | undefined {
  return mockAuthFetch.mock.calls.find(
    (c) => (c[1] as RequestInit | undefined)?.method === method
  ) as [string, RequestInit] | undefined;
}

describe('GeneralSettingsTab', () => {
  beforeEach(() => {
    mockAuthFetch.mockReset();
  });

  it('loads settings from GET /admin/settings and populates inputs', async () => {
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseSettings });

    renderTab();

    expect(screen.getByText('Loading settings...')).toBeInTheDocument();

    expect(await screen.findByTestId('settings-input-site-name')).toHaveValue('Yugal Savitri Seva');
    expect(mockAuthFetch).toHaveBeenCalledWith(`${API_BASE_URL}/admin/settings`);

    expect(screen.getByTestId('settings-input-site-logo_url')).toHaveValue('/logo.png');
    expect(screen.getByTestId('settings-input-campaigns_page-items_per_page')).toHaveValue(12);
    // Unstored settings render empty
    expect(screen.getByTestId('settings-input-site-tagline')).toHaveValue('');
    // Logo preview is shown because site.logo_url is set
    expect(screen.getByTestId('logo-preview')).toBeInTheDocument();
  });

  it('renders empty inputs when the load fails', async () => {
    mockAuthFetch.mockRejectedValueOnce(new Error('network down'));

    renderTab();

    expect(await screen.findByTestId('settings-input-site-name')).toHaveValue('');
    expect(screen.queryByTestId('logo-preview')).not.toBeInTheDocument();
  });

  it('hides the logo preview when the image fails to load', async () => {
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseSettings });

    renderTab();
    const preview = await screen.findByTestId('logo-preview');

    fireEvent.error(preview);
    expect(preview.style.display).toBe('none');
  });

  it('save() PUTs every edited setting to /admin/settings/batch', async () => {
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseSettings });

    const { ref, showToast } = renderTab();
    await screen.findByTestId('settings-input-site-name');

    fireEvent.change(screen.getByTestId('settings-input-site-name'), {
      target: { value: 'New Foundation' },
    });
    fireEvent.change(screen.getByTestId('settings-input-site-tagline'), {
      target: { value: 'Serving with love' },
    });
    fireEvent.change(screen.getByTestId('settings-input-site-logo_url'), {
      target: { value: '/new-logo.svg' },
    });
    fireEvent.change(screen.getByTestId('settings-input-theme-primary_color'), {
      target: { value: '#ff0000' },
    });
    fireEvent.change(screen.getByTestId('settings-input-theme-secondary_color'), {
      target: { value: '#00ff00' },
    });
    fireEvent.change(screen.getByTestId('settings-input-theme-header_height'), {
      target: { value: '80px' },
    });
    fireEvent.change(screen.getByTestId('settings-input-homepage-featured_campaigns_count'), {
      target: { value: '5' },
    });
    fireEvent.change(screen.getByTestId('settings-input-campaigns_page-items_per_page'), {
      target: { value: '24' },
    });

    // PUT response, then the reload GET
    mockAuthFetch.mockResolvedValueOnce({ ok: true });
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseSettings });

    await act(async () => {
      await ref.current!.save();
    });

    const call = callWithMethod('PUT');
    expect(call![0]).toBe(`${API_BASE_URL}/admin/settings/batch`);
    expect(call![1].headers).toEqual({ 'Content-Type': 'application/json' });

    const { settings } = JSON.parse(call![1].body as string) as {
      settings: Array<{ key: string; value: string; type: string; isPublic: boolean; description: string }>;
    };
    const byKey = Object.fromEntries(settings.map((s) => [s.key, s]));

    // Stored settings keep their persisted metadata
    expect(byKey['site.name']).toEqual({
      key: 'site.name',
      value: 'New Foundation',
      type: 'STRING',
      isPublic: true,
      description: 'Site name',
    });
    expect(byKey['campaigns_page.items_per_page']).toEqual(
      expect.objectContaining({ value: '24', type: 'INTEGER', isPublic: false })
    );
    // New keys fall back to STRING / public defaults
    expect(byKey['site.tagline']).toEqual({
      key: 'site.tagline',
      value: 'Serving with love',
      type: 'STRING',
      isPublic: true,
      description: '',
    });
    expect(byKey['site.logo_url'].value).toBe('/new-logo.svg');
    expect(byKey['theme.primary_color'].value).toBe('#ff0000');
    expect(byKey['theme.secondary_color'].value).toBe('#00ff00');
    expect(byKey['theme.header_height'].value).toBe('80px');
    expect(byKey['homepage.featured_campaigns_count'].value).toBe('5');

    expect(showToast).toHaveBeenCalledWith('General settings saved successfully', 'success');
  });

  it('shows an error toast when the PUT throws', async () => {
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseSettings });

    const { ref, showToast } = renderTab();
    await screen.findByTestId('settings-input-site-name');

    mockAuthFetch.mockRejectedValueOnce(new Error('boom'));

    await act(async () => {
      await ref.current!.save();
    });

    expect(showToast).toHaveBeenCalledWith('Failed to save general settings', 'error');
  });

  it('uploads a logo file and fills the logo URL field', async () => {
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseSettings });

    const { showToast } = renderTab();
    await screen.findByTestId('settings-input-site-name');

    mockAuthFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ url: '/uploads/brand-new-logo.png' }),
    });

    const file = new File(['png-bytes'], 'logo.png', { type: 'image/png' });
    fireEvent.change(screen.getByTestId('logo-file-input'), { target: { files: [file] } });

    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith('Logo uploaded successfully', 'success')
    );

    const call = callWithMethod('POST');
    expect(call![0]).toBe(`${API_BASE_URL}/admin/upload/image`);
    expect(call![1].body).toBeInstanceOf(FormData);
    expect((call![1].body as FormData).get('file')).toBe(file);

    expect(screen.getByTestId('settings-input-site-logo_url')).toHaveValue(
      '/uploads/brand-new-logo.png'
    );
  });

  it('rejects logo files over 5 MB without uploading', async () => {
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseSettings });

    const { showToast } = renderTab();
    await screen.findByTestId('settings-input-site-name');

    const bigFile = new File(['x'], 'huge.png', { type: 'image/png' });
    Object.defineProperty(bigFile, 'size', { value: 6 * 1024 * 1024 });

    fireEvent.change(screen.getByTestId('logo-file-input'), { target: { files: [bigFile] } });

    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith('Logo file must be under 5 MB', 'error')
    );
    expect(callWithMethod('POST')).toBeUndefined();
  });

  it('shows an error toast when the upload responds non-ok', async () => {
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseSettings });

    const { showToast } = renderTab();
    await screen.findByTestId('settings-input-site-name');

    mockAuthFetch.mockResolvedValueOnce({ ok: false, status: 500 });

    const file = new File(['png-bytes'], 'logo.png', { type: 'image/png' });
    fireEvent.change(screen.getByTestId('logo-file-input'), { target: { files: [file] } });

    await waitFor(() => expect(showToast).toHaveBeenCalledWith('Failed to upload logo', 'error'));
    // The URL field is left untouched
    expect(screen.getByTestId('settings-input-site-logo_url')).toHaveValue('/logo.png');
  });
});
