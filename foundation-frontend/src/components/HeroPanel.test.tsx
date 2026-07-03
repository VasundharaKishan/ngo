import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import HeroPanel from './HeroPanel';
import type { PublicHeroPanel } from '../hooks/useHeroPanel';
import type { FeaturedCampaign } from '../hooks/useFeaturedCampaign';
import type { PublicTrustBadge } from '../hooks/useTrustBadges';

const mockUseHeroPanel = vi.fn();
const mockUseFeaturedCampaign = vi.fn();
const mockUseTrustBadges = vi.fn();

vi.mock('../hooks/useHeroPanel', () => ({
  useHeroPanel: () => mockUseHeroPanel(),
}));

vi.mock('../hooks/useFeaturedCampaign', () => ({
  useFeaturedCampaign: () => mockUseFeaturedCampaign(),
}));

vi.mock('../hooks/useTrustBadges', () => ({
  useTrustBadges: () => mockUseTrustBadges(),
}));

const livePanel: PublicHeroPanel = {
  eyebrow: 'Live now',
  headline: 'Custom admin headline',
  subtitle: 'Custom admin subtitle',
  primaryCtaLabel: 'Give today',
  primaryCtaHref: '/donate',
  secondaryCtaLabel: 'Our story',
  secondaryCtaHref: 'https://example.org/story',
  backgroundImageUrl: null,
  backgroundFocus: 'CENTER',
};

const featuredCampaign: FeaturedCampaign = {
  id: 'c1',
  title: 'Build a school library',
  category: 'Education',
  location: 'Patna, Bihar',
  imageUrl: 'https://example.org/library.jpg',
  targetAmount: 10000,
  currentAmount: 5000,
  currency: 'inr',
  daysLeft: 12,
};

const stripBadge: PublicTrustBadge = {
  slotKey: 'audited',
  iconEmoji: '✅',
  title: 'Independently Audited',
  description: 'Accounts audited every year',
  showInStrip: true,
  showInGrid: true,
  sortOrder: 1,
};

function renderHero() {
  return render(
    <MemoryRouter>
      <HeroPanel />
    </MemoryRouter>
  );
}

describe('HeroPanel', () => {
  beforeEach(() => {
    mockUseHeroPanel.mockReset();
    mockUseFeaturedCampaign.mockReset();
    mockUseTrustBadges.mockReset();
    // Defaults: everything resolved with no live data
    mockUseHeroPanel.mockReturnValue({ loading: false, panel: null });
    mockUseFeaturedCampaign.mockReturnValue({ loading: false, campaign: null });
    mockUseTrustBadges.mockReturnValue({ loading: false, badges: null });
  });

  describe('fallback content (no live panel)', () => {
    it('renders the i18n fallback headline and default CTAs', () => {
      const { container } = renderHero();

      expect(
        screen.getByRole('heading', {
          name: 'Support families building their way out of poverty.',
        })
      ).toBeInTheDocument();

      expect(container.querySelector('.hero-section')).toHaveAttribute(
        'data-hero-source',
        'fallback'
      );

      expect(screen.getByRole('link', { name: /Donate now/ })).toHaveAttribute(
        'href',
        '/campaigns'
      );
      expect(screen.getByRole('link', { name: 'See the impact' })).toHaveAttribute(
        'href',
        '/impact'
      );

      // No eyebrow / subtitle when there is no live panel
      expect(container.querySelector('.hero-live-badge')).not.toBeInTheDocument();
      expect(container.querySelector('.hero-subtitle')).not.toBeInTheDocument();
    });

    it('renders the static fallback trust strip when the badges API returns nothing', () => {
      renderHero();

      expect(screen.getByText('Transparent')).toBeInTheDocument();
      expect(screen.getByText('Direct')).toBeInTheDocument();
      expect(screen.getByText('Secure')).toBeInTheDocument();
      expect(screen.getByText('Volunteer-led')).toBeInTheDocument();
    });

    it('renders no featured campaign card when none exists and nothing is loading', () => {
      const { container } = renderHero();

      expect(container.querySelector('.hero-campaign-card')).not.toBeInTheDocument();
    });
  });

  describe('live panel content', () => {
    it('renders admin-controlled eyebrow, headline, subtitle and CTA links', () => {
      mockUseHeroPanel.mockReturnValue({ loading: false, panel: livePanel });

      const { container } = renderHero();

      expect(container.querySelector('.hero-section')).toHaveAttribute(
        'data-hero-source',
        'live'
      );
      expect(screen.getByText('Live now')).toBeInTheDocument();
      expect(
        screen.getByRole('heading', { name: 'Custom admin headline' })
      ).toBeInTheDocument();
      expect(screen.getByText('Custom admin subtitle')).toBeInTheDocument();

      // Internal href renders a router Link
      expect(screen.getByRole('link', { name: /Give today/ })).toHaveAttribute(
        'href',
        '/donate'
      );
      // External href renders a plain anchor
      expect(screen.getByRole('link', { name: 'Our story' })).toHaveAttribute(
        'href',
        'https://example.org/story'
      );
    });

    it('renders live trust badges filtered by showInStrip instead of the fallback', () => {
      mockUseTrustBadges.mockReturnValue({
        loading: false,
        badges: [stripBadge, { ...stripBadge, slotKey: 'grid_only', title: 'Grid Only', showInStrip: false }],
      });

      renderHero();

      expect(screen.getByText('Independently Audited')).toBeInTheDocument();
      expect(screen.queryByText('Grid Only')).not.toBeInTheDocument();
      // Static fallback strip is not rendered
      expect(screen.queryByText('Volunteer-led')).not.toBeInTheDocument();
    });
  });

  describe('featured campaign card', () => {
    it('renders campaign details with computed progress', () => {
      mockUseFeaturedCampaign.mockReturnValue({ loading: false, campaign: featuredCampaign });

      renderHero();

      expect(
        screen.getByRole('heading', { name: 'Build a school library' })
      ).toBeInTheDocument();
      expect(screen.getByText('Education')).toBeInTheDocument();
      expect(screen.getByText('Patna, Bihar')).toBeInTheDocument();
      expect(screen.getByAltText('Build a school library')).toBeInTheDocument();

      const bar = screen.getByRole('progressbar');
      expect(bar).toHaveAttribute('aria-valuenow', '50');
      expect(screen.getByText('50%')).toBeInTheDocument();
      expect(screen.getByText('12')).toBeInTheDocument(); // days left

      expect(screen.getByRole('link', { name: /support/i })).toHaveAttribute(
        'href',
        '/campaigns/c1'
      );
    });

    it('caps progress at 100% when raised exceeds the target', () => {
      mockUseFeaturedCampaign.mockReturnValue({
        loading: false,
        campaign: { ...featuredCampaign, currentAmount: 25000, daysLeft: undefined },
      });

      renderHero();

      expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    });

    it('shows a loading placeholder card while the campaign is being fetched', () => {
      mockUseFeaturedCampaign.mockReturnValue({ loading: true, campaign: null });

      const { container } = renderHero();

      const skeleton = container.querySelector('.hero-campaign-card--loading');
      expect(skeleton).toBeInTheDocument();
      expect(skeleton).toHaveAttribute('aria-busy', 'true');
    });
  });
});
