import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ImpactPage from './ImpactPage';

const mockUseCMSContent = vi.fn();

vi.mock('../contexts/useConfig', () => ({
  useSiteName: () => 'Test Foundation',
  useSiteLogo: () => 'https://example.org/logo.png',
  useConfig: () => ({ config: {}, loading: false, error: null, refetch: vi.fn() }),
}));

vi.mock('../hooks/useCMSContent', () => ({
  useCMSContent: (section: string) => mockUseCMSContent(section),
}));

vi.mock('../components/TrustBadges', () => ({
  default: ({ variant }: { variant: string }) => (
    <div data-testid="trust-badges-stub" data-variant={variant} />
  ),
}));

function renderPage() {
  return render(
    <MemoryRouter>
      <ImpactPage />
    </MemoryRouter>
  );
}

describe('ImpactPage', () => {
  beforeEach(() => {
    mockUseCMSContent.mockReset();
  });

  it('renders i18n defaults for hero, steps, regions, and CTA when CMS is empty', () => {
    mockUseCMSContent.mockReturnValue({ content: {}, loading: false, hasCMSContent: false });

    renderPage();

    expect(mockUseCMSContent).toHaveBeenCalledWith('impact');

    // Hero defaults
    expect(screen.getByRole('heading', { level: 1, name: 'Our Impact' })).toBeInTheDocument();
    expect(
      screen.getByText(/Every contribution you make creates real, measurable change/)
    ).toBeInTheDocument();

    // How-it-works defaults (i18n "about.*" keys)
    expect(
      screen.getByRole('heading', { name: 'How Your Donation Works' })
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'You Choose & Donate' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'We Allocate & Execute' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Community Benefits' })).toBeInTheDocument();

    // Where we work defaults
    expect(screen.getByRole('heading', { name: 'Where We Work' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'India' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Ireland' })).toBeInTheDocument();

    // Trust section renders TrustBadges in grid variant
    expect(screen.getByRole('heading', { name: 'Why Trust Us' })).toBeInTheDocument();
    expect(screen.getByTestId('trust-badges-stub')).toHaveAttribute('data-variant', 'grid');

    // CTA defaults
    expect(
      screen.getByRole('heading', { name: 'Be part of our next chapter' })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse campaigns' })).toHaveAttribute(
      'href',
      '/campaigns'
    );
    expect(screen.getByRole('link', { name: 'Learn about us' })).toHaveAttribute(
      'href',
      '/about'
    );
  });

  it('prefers CMS overrides for hero and CTA content', () => {
    mockUseCMSContent.mockReturnValue({
      content: {
        heroTitle: 'CMS Impact Hero',
        heroSubtitle: 'CMS hero subtitle.',
        ctaTitle: 'CMS CTA Title',
        ctaText: 'CMS CTA body text.',
        ctaPrimaryLabel: 'Give today',
        ctaPrimaryHref: '/donate',
        ctaSecondaryLabel: 'Our story',
        ctaSecondaryHref: '/about-us',
      },
      loading: false,
      hasCMSContent: true,
    });

    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'CMS Impact Hero' })).toBeInTheDocument();
    expect(screen.getByText('CMS hero subtitle.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: 'Our Impact' })).not.toBeInTheDocument();

    expect(screen.getByRole('heading', { name: 'CMS CTA Title' })).toBeInTheDocument();
    expect(screen.getByText('CMS CTA body text.')).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Be part of our next chapter' })
    ).not.toBeInTheDocument();

    expect(screen.getByRole('link', { name: 'Give today' })).toHaveAttribute('href', '/donate');
    expect(screen.getByRole('link', { name: 'Our story' })).toHaveAttribute('href', '/about-us');
  });

  it('overrides step and region copy from CMS while keeping other defaults', () => {
    mockUseCMSContent.mockReturnValue({
      content: {
        step1Title: 'CMS Step One',
        region1Title: 'CMS Region One',
      },
      loading: false,
      hasCMSContent: true,
    });

    renderPage();

    expect(screen.getByRole('heading', { name: 'CMS Step One' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'You Choose & Donate' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'CMS Region One' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'India' })).not.toBeInTheDocument();
    // Untouched keys keep i18n defaults
    expect(screen.getByRole('heading', { name: 'We Allocate & Execute' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Ireland' })).toBeInTheDocument();
  });
});
