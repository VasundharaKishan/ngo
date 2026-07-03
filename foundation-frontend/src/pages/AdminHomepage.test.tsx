import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AdminHomepage from './AdminHomepage';
import { API_BASE_URL } from '../api';

const mockAuthFetch = vi.fn();
const mockToast = vi.fn();

vi.mock('../utils/auth', () => ({
  authFetch: (...args: unknown[]) => mockAuthFetch(...args),
}));

vi.mock('../components/useToast', () => ({
  useToast: () => mockToast,
}));

// The hero-carousel slide editor was removed 2026-07 (nothing rendered slides
// publicly) — the page now manages only the homepage content sections.
describe('AdminHomepage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.setItem('adminUser', JSON.stringify({ name: 'admin' }));
  });

  const sections = [
    { id: 's1', type: 'hero', enabled: true, sortOrder: 10, configJson: '{}', createdAt: '', updatedAt: '' }
  ];

  const mockSections = (data = sections) => {
    mockAuthFetch.mockImplementation((url: string, options?: { method?: string }) => {
      if (url === `${API_BASE_URL}/admin/home/sections` && options?.method === 'PUT') {
        return { ok: true, json: () => Promise.resolve({}) };
      }
      if (url === `${API_BASE_URL}/admin/home/sections`) {
        return { ok: true, json: () => Promise.resolve(data) };
      }
      return { ok: true, json: () => Promise.resolve({}) };
    });
  };

  const renderPage = () =>
    render(
      <MemoryRouter>
        <AdminHomepage />
      </MemoryRouter>
    );

  it('loads home config and renders sections list', async () => {
    mockSections();

    renderPage();
    await waitFor(() => expect(mockAuthFetch).toHaveBeenCalledWith(`${API_BASE_URL}/admin/home/sections`));
    expect(screen.getByText(/Homepage Management/i)).toBeInTheDocument();
    expect(await screen.findByText('hero')).toBeInTheDocument();
  });

  it('does not fetch the removed hero-slides endpoint', async () => {
    mockSections();

    renderPage();
    await screen.findByText('hero');

    const urls = mockAuthFetch.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes('hero-slides'))).toBe(false);
  });

  it('saves section updates', async () => {
    mockSections();

    renderPage();
    await screen.findByText('hero');

    fireEvent.click(screen.getByRole('button', { name: /Save All Changes/i }));

    await waitFor(() =>
      expect(mockAuthFetch).toHaveBeenCalledWith(
        `${API_BASE_URL}/admin/home/sections`,
        expect.objectContaining({ method: 'PUT' })
      )
    );
  });

  it('toggles a content section enabled state via checkbox', async () => {
    mockSections();

    renderPage();
    await screen.findByText('hero');

    const checkbox = await screen.findByRole('checkbox');
    expect(checkbox).toBeChecked();
    fireEvent.click(checkbox);
    await waitFor(() => expect(checkbox).not.toBeChecked());
  });

  it('saves sections and shows success toast', async () => {
    mockSections();

    renderPage();
    await screen.findByText('hero');
    fireEvent.click(screen.getByRole('button', { name: /Save All Changes/i }));

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith('Home sections updated successfully', 'success')
    );
  });

  it('moves sections up and down', async () => {
    const twoSections = [
      { id: 's1', type: 'hero', enabled: true, sortOrder: 10, configJson: '{}', createdAt: '', updatedAt: '' },
      { id: 's2', type: 'stats', enabled: true, sortOrder: 20, configJson: '{}', createdAt: '', updatedAt: '' },
    ];
    mockSections(twoSections);

    renderPage();
    await screen.findByText('hero');

    const downButtons = screen.getAllByText('↓');
    fireEvent.click(downButtons[0]);

    expect(screen.getAllByText('↑').length).toBeGreaterThan(0);
  });

  it('updates configJson via textarea', async () => {
    mockSections();

    renderPage();
    await screen.findByText('hero');

    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '{"key":"value"}' } });
    expect(textarea.value).toBe('{"key":"value"}');
  });

  it('shows an error toast when sections fail to load', async () => {
    mockAuthFetch.mockImplementation(() => ({ ok: false, json: () => Promise.resolve({}) }));

    renderPage();
    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith('Failed to load home sections', 'error')
    );
  });
});
