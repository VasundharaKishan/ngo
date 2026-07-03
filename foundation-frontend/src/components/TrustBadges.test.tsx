import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import TrustBadges from './TrustBadges';
import type { PublicTrustBadge } from '../hooks/useTrustBadges';
import type { PublicRegistration } from '../hooks/useRegistrationInfo';

const mockUseTrustBadges = vi.fn();
const mockUseRegistrationInfo = vi.fn();

vi.mock('../hooks/useTrustBadges', () => ({
  useTrustBadges: () => mockUseTrustBadges(),
}));

vi.mock('../hooks/useRegistrationInfo', () => ({
  useRegistrationInfo: () => mockUseRegistrationInfo(),
}));

const liveBadges: PublicTrustBadge[] = [
  {
    slotKey: 'audited',
    iconEmoji: '✅',
    title: 'Independently Audited',
    description: 'Accounts audited every year',
    showInStrip: true,
    showInGrid: true,
    sortOrder: 1,
  },
  {
    slotKey: 'grid_only',
    iconEmoji: '📋',
    title: 'Grid Only Badge',
    description: 'Only visible on the About grid',
    showInStrip: false,
    showInGrid: true,
    sortOrder: 2,
  },
];

const approvedRegistration: PublicRegistration = {
  status: 'APPROVED',
  registrationNumber: 'U85300DL2026NPL123456',
  eightyGActive: true,
  fcraActive: false,
  foreignCurrencyEnabled: false,
  disclosureOverride: null,
  taxNote: null,
};

describe('TrustBadges', () => {
  beforeEach(() => {
    mockUseTrustBadges.mockReset();
    mockUseRegistrationInfo.mockReset();
    // Default: registration info not loaded / unregistered
    mockUseRegistrationInfo.mockReturnValue(null);
  });

  describe('live badges from the API', () => {
    it('renders API badges in the strip variant, filtered by showInStrip', () => {
      mockUseTrustBadges.mockReturnValue({ loading: false, badges: liveBadges });

      render(<TrustBadges variant="strip" />);

      expect(screen.getByRole('region', { name: 'Trust indicators' })).toBeInTheDocument();
      expect(screen.getByText('Independently Audited')).toBeInTheDocument();
      // showInStrip=false badges are excluded from the strip
      expect(screen.queryByText('Grid Only Badge')).not.toBeInTheDocument();
      // Strip never renders descriptions
      expect(screen.queryByText('Accounts audited every year')).not.toBeInTheDocument();
    });

    it('renders API badges as cards in the grid variant, filtered by showInGrid', () => {
      mockUseTrustBadges.mockReturnValue({ loading: false, badges: liveBadges });

      const { container } = render(<TrustBadges variant="grid" />);

      expect(screen.getByRole('heading', { name: 'Independently Audited' })).toBeInTheDocument();
      expect(screen.getByText('Accounts audited every year')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Grid Only Badge' })).toBeInTheDocument();
      expect(container.querySelector('[data-slot="audited"]')).toBeInTheDocument();
      expect(container.querySelector('[data-slot="grid_only"]')).toBeInTheDocument();
    });

    it('renders nothing when live badges exist but none match the variant', () => {
      mockUseTrustBadges.mockReturnValue({
        loading: false,
        badges: [{ ...liveBadges[1] }], // showInStrip: false
      });

      const { container } = render(<TrustBadges variant="strip" />);

      expect(container).toBeEmptyDOMElement();
    });
  });

  describe('fallback badges', () => {
    it('renders the i18n fallback badges when the API returns null (failure)', () => {
      mockUseTrustBadges.mockReturnValue({ loading: false, badges: null });

      render(<TrustBadges variant="strip" />);

      expect(screen.getByText('Secure Payments')).toBeInTheDocument();
      expect(screen.getByText('Zero Admin Fees')).toBeInTheDocument();
      // annual_reports is grid-only, so it never appears in the strip
      expect(screen.queryByText('Annual Reports')).not.toBeInTheDocument();
    });

    it('renders the fallback badges when the API returns an empty list', () => {
      mockUseTrustBadges.mockReturnValue({ loading: false, badges: [] });

      render(<TrustBadges variant="grid" />);

      expect(screen.getByRole('heading', { name: 'Secure Payments' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Zero Admin Fees' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Annual Reports' })).toBeInTheDocument();
    });

    it('omits the gated "Registered NGO" fallback when registration is not APPROVED', () => {
      mockUseTrustBadges.mockReturnValue({ loading: false, badges: null });
      mockUseRegistrationInfo.mockReturnValue({
        ...approvedRegistration,
        status: 'APPLIED',
      });

      render(<TrustBadges variant="grid" />);

      expect(screen.queryByText('Registered NGO')).not.toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Secure Payments' })).toBeInTheDocument();
    });

    it('omits the gated "Registered NGO" fallback when registration info has not loaded', () => {
      mockUseTrustBadges.mockReturnValue({ loading: false, badges: null });
      mockUseRegistrationInfo.mockReturnValue(null);

      render(<TrustBadges variant="strip" />);

      expect(screen.queryByText('Registered NGO')).not.toBeInTheDocument();
    });

    it('includes the "Registered NGO" fallback when registration status is APPROVED', () => {
      mockUseTrustBadges.mockReturnValue({ loading: false, badges: null });
      mockUseRegistrationInfo.mockReturnValue(approvedRegistration);

      render(<TrustBadges variant="grid" />);

      expect(screen.getByRole('heading', { name: 'Registered NGO' })).toBeInTheDocument();
      expect(
        screen.getByText(/Legally registered non-governmental organisation/)
      ).toBeInTheDocument();
    });
  });

  describe('loading state', () => {
    it('renders an invisible placeholder while loading with no cached badges', () => {
      mockUseTrustBadges.mockReturnValue({ loading: true, badges: null });

      const { container } = render(<TrustBadges variant="strip" className="extra" />);

      const placeholder = container.querySelector('.trust-badges--loading');
      expect(placeholder).toBeInTheDocument();
      expect(placeholder).toHaveAttribute('aria-hidden', 'true');
      expect(placeholder).toHaveClass('extra');
      expect(screen.queryByText('Secure Payments')).not.toBeInTheDocument();
    });
  });
});
