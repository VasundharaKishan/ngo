import { createRef } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import FooterSettingsTab from './FooterSettingsTab';
import { API_BASE_URL } from '../../api';
import type { FooterConfig, TabRef } from './types';

const mockAuthFetch = vi.fn();

vi.mock('../../utils/auth', () => ({
  authFetch: (...args: unknown[]) => mockAuthFetch(...args),
}));

const baseFooter: FooterConfig = {
  tagline: 'Hope for every child',
  socialMedia: {
    facebook: 'https://facebook.com/ngo',
    twitter: '',
    instagram: '',
    youtube: '',
    linkedin: '',
  },
  showQuickLinks: true,
  showGetInvolved: true,
  copyrightText: '© 2026 NGO',
  disclaimerText: 'Registered nonprofit.',
};

function renderTab() {
  const ref = createRef<TabRef>();
  const showToast = vi.fn();
  const utils = render(<FooterSettingsTab ref={ref} showToast={showToast} />);
  return { ref, showToast, ...utils };
}

function putCall(): [string, RequestInit] | undefined {
  return mockAuthFetch.mock.calls.find(
    (c) => (c[1] as RequestInit | undefined)?.method === 'PUT'
  ) as [string, RequestInit] | undefined;
}

describe('FooterSettingsTab', () => {
  beforeEach(() => {
    mockAuthFetch.mockReset();
  });

  it('loads footer config from GET /admin/config/footer and populates fields', async () => {
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseFooter });

    renderTab();

    expect(screen.getByText('Loading settings...')).toBeInTheDocument();

    expect(await screen.findByLabelText('Tagline *')).toHaveValue('Hope for every child');
    expect(mockAuthFetch).toHaveBeenCalledWith(`${API_BASE_URL}/admin/config/footer`);

    expect(screen.getByLabelText('Facebook')).toHaveValue('https://facebook.com/ngo');
    expect(screen.getByLabelText('Show Quick Links section')).toBeChecked();
    expect(screen.getByLabelText('Show Get Involved section')).toBeChecked();
    expect(screen.getByLabelText('Copyright Text')).toHaveValue('© 2026 NGO');
    expect(screen.getByLabelText('Disclaimer Text')).toHaveValue('Registered nonprofit.');
    expect(screen.getByText(/21\/2000/)).toBeInTheDocument();
  });

  it('renders defaults when the load fails', async () => {
    mockAuthFetch.mockRejectedValueOnce(new Error('network down'));

    renderTab();

    expect(await screen.findByLabelText('Tagline *')).toHaveValue('');
  });

  it('save() PUTs every edited field in the payload', async () => {
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseFooter });

    const { ref, showToast } = renderTab();
    await screen.findByLabelText('Tagline *');

    fireEvent.change(screen.getByLabelText('Tagline *'), {
      target: { value: 'Empowering communities' },
    });
    fireEvent.change(screen.getByLabelText('Facebook'), {
      target: { value: 'https://facebook.com/newpage' },
    });
    fireEvent.change(screen.getByLabelText('Twitter'), {
      target: { value: 'https://twitter.com/ngo' },
    });
    fireEvent.change(screen.getByLabelText('Instagram'), {
      target: { value: 'https://instagram.com/ngo' },
    });
    fireEvent.change(screen.getByLabelText('Youtube'), {
      target: { value: 'https://youtube.com/ngo' },
    });
    fireEvent.change(screen.getByLabelText('Linkedin'), {
      target: { value: 'https://linkedin.com/company/ngo' },
    });
    fireEvent.click(screen.getByLabelText('Show Quick Links section'));
    fireEvent.click(screen.getByLabelText('Show Get Involved section'));
    fireEvent.change(screen.getByLabelText('Copyright Text'), {
      target: { value: '© 2026 New NGO' },
    });
    fireEvent.change(screen.getByLabelText('Disclaimer Text'), {
      target: { value: 'Section 8 company.' },
    });

    // PUT response, then the reload GET
    mockAuthFetch.mockResolvedValueOnce({ ok: true });
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseFooter });

    await act(async () => {
      await ref.current!.save();
    });

    const call = putCall();
    expect(call![0]).toBe(`${API_BASE_URL}/admin/config/footer`);
    expect(call![1].headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(call![1].body as string)).toEqual({
      tagline: 'Empowering communities',
      socialMedia: {
        facebook: 'https://facebook.com/newpage',
        twitter: 'https://twitter.com/ngo',
        instagram: 'https://instagram.com/ngo',
        youtube: 'https://youtube.com/ngo',
        linkedin: 'https://linkedin.com/company/ngo',
      },
      showQuickLinks: false,
      showGetInvolved: false,
      copyrightText: '© 2026 New NGO',
      disclaimerText: 'Section 8 company.',
    });
    expect(showToast).toHaveBeenCalledWith('Footer configuration saved successfully', 'success');
  });

  it('validates tagline, copyright and disclaimer limits without sending a PUT', async () => {
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseFooter });

    const { ref, showToast } = renderTab();
    await screen.findByLabelText('Tagline *');

    // Empty tagline
    fireEvent.change(screen.getByLabelText('Tagline *'), { target: { value: '   ' } });
    await act(async () => {
      await ref.current!.save();
    });
    expect(showToast).toHaveBeenCalledWith('Please enter a tagline', 'error');

    // Tagline over 500 characters
    fireEvent.change(screen.getByLabelText('Tagline *'), { target: { value: 'a'.repeat(501) } });
    await act(async () => {
      await ref.current!.save();
    });
    expect(showToast).toHaveBeenCalledWith('Tagline must not exceed 500 characters', 'error');

    // Copyright over 500 characters
    fireEvent.change(screen.getByLabelText('Tagline *'), { target: { value: 'Valid tagline' } });
    fireEvent.change(screen.getByLabelText('Copyright Text'), { target: { value: 'c'.repeat(501) } });
    await act(async () => {
      await ref.current!.save();
    });
    expect(showToast).toHaveBeenCalledWith('Copyright text must not exceed 500 characters', 'error');

    // Disclaimer over 2000 characters
    fireEvent.change(screen.getByLabelText('Copyright Text'), { target: { value: '© 2026' } });
    fireEvent.change(screen.getByLabelText('Disclaimer Text'), { target: { value: 'd'.repeat(2001) } });
    await act(async () => {
      await ref.current!.save();
    });
    expect(showToast).toHaveBeenCalledWith('Disclaimer text must not exceed 2000 characters', 'error');

    expect(putCall()).toBeUndefined();
  });

  it('shows an error toast when the PUT throws', async () => {
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => baseFooter });

    const { ref, showToast } = renderTab();
    await screen.findByLabelText('Tagline *');

    mockAuthFetch.mockRejectedValueOnce(new Error('boom'));

    await act(async () => {
      await ref.current!.save();
    });

    expect(showToast).toHaveBeenCalledWith('Failed to save footer configuration', 'error');
  });
});
