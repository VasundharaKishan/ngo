import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AboutPage from './AboutPage';

const mockUseCMSContent = vi.fn();

vi.mock('../contexts/useConfig', () => ({
  useSiteName: () => 'Test Foundation',
  useSiteLogo: () => 'https://example.org/logo.png',
  useConfig: () => ({ config: {}, loading: false, error: null, refetch: vi.fn() }),
}));

vi.mock('../hooks/useCMSContent', () => ({
  useCMSContent: (section: string) => mockUseCMSContent(section),
}));

function renderPage() {
  return render(
    <MemoryRouter>
      <AboutPage />
    </MemoryRouter>
  );
}

describe('AboutPage', () => {
  beforeEach(() => {
    mockUseCMSContent.mockReset();
  });

  it('renders default i18n content when the CMS has no records', () => {
    mockUseCMSContent.mockReturnValue({ content: {}, loading: false, hasCMSContent: false });

    renderPage();

    expect(mockUseCMSContent).toHaveBeenCalledWith('about');
    expect(screen.getByRole('heading', { name: 'Our Story' })).toBeInTheDocument();
    // heroDescription interpolates the site name
    expect(
      screen.getByText(/Test Foundation was founded with a simple belief/)
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Our Mission' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Our Vision' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Our Values' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Ready to Make a Difference?' })
    ).toBeInTheDocument();

    expect(screen.getByRole('link', { name: 'Browse Campaigns' })).toHaveAttribute(
      'href',
      '/campaigns'
    );
    expect(screen.getByRole('link', { name: 'See our impact' })).toHaveAttribute(
      'href',
      '/impact'
    );
  });

  it('replaces the whole page with sanitized CMS body when content.body exists', () => {
    mockUseCMSContent.mockReturnValue({
      content: {
        body: '<h2>Custom CMS About</h2><p>Managed prose.</p><script>window.hacked = true;</script>',
      },
      loading: false,
      hasCMSContent: true,
    });

    const { container } = renderPage();

    expect(screen.getByRole('heading', { name: 'Custom CMS About' })).toBeInTheDocument();
    expect(screen.getByText('Managed prose.')).toBeInTheDocument();
    // Default page content is fully replaced
    expect(screen.queryByRole('heading', { name: 'Our Story' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Our Mission' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Browse Campaigns' })).not.toBeInTheDocument();
    // Script tags must be stripped by sanitizeHtml
    expect(container.querySelector('script')).toBeNull();
    expect(container.innerHTML).not.toContain('window.hacked');
  });

  it('applies per-key CMS overrides while keeping i18n fallbacks for other keys', () => {
    mockUseCMSContent.mockReturnValue({
      content: {
        heroTitle: 'CMS Hero Title',
        mission: 'CMS Mission Heading',
        missionDesc: 'CMS mission description.',
      },
      loading: false,
      hasCMSContent: true,
    });

    renderPage();

    // Overridden keys
    expect(screen.getByRole('heading', { name: 'CMS Hero Title' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'CMS Mission Heading' })).toBeInTheDocument();
    expect(screen.getByText('CMS mission description.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Our Story' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Our Mission' })).not.toBeInTheDocument();
    // Non-overridden keys fall back to i18n defaults
    expect(screen.getByRole('heading', { name: 'Our Vision' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Our Values' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Ready to Make a Difference?' })
    ).toBeInTheDocument();
  });
});
