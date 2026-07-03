import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import RefundPage from './RefundPage';
import type { SiteConfig } from '../contexts/useConfig';

const mockUseCMSContent = vi.fn();
let mockConfig: SiteConfig = {};

vi.mock('../contexts/useConfig', () => ({
  useSiteName: () => 'Test Foundation',
  useSiteLogo: () => 'https://example.org/logo.png',
  useConfig: () => ({ config: mockConfig, loading: false, error: null, refetch: vi.fn() }),
}));

vi.mock('../hooks/useCMSContent', () => ({
  useCMSContent: (section: string) => mockUseCMSContent(section),
}));

describe('RefundPage', () => {
  beforeEach(() => {
    mockUseCMSContent.mockReset();
    mockConfig = {};
  });

  it('renders the fallback legal prose with safe defaults', () => {
    mockUseCMSContent.mockReturnValue({ content: {}, loading: false, hasCMSContent: false });

    render(<RefundPage />);

    expect(mockUseCMSContent).toHaveBeenCalledWith('legal_refund');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Refund & Cancellation Policy' })
    ).toBeInTheDocument();
    expect(screen.getByText(/Last Updated:/)).toHaveTextContent('April 2026');

    // Key sections of the versioned fallback prose
    expect(screen.getByRole('heading', { name: '1. General Principle' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: '2. Grounds on Which a Refund May Be Considered' })
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '3. Time Window for Requests' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '4. How to Request a Refund' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: '6. Cancellation of Recurring Donations' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: '10. Governing Law and Dispute Resolution' })
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Contact Us' })).toBeInTheDocument();

    // Defaults: org name falls back to site name, window/processing days to 7, jurisdiction to India
    expect(screen.getAllByText('Test Foundation').length).toBeGreaterThan(0);
    expect(screen.getByText('7 days')).toBeInTheDocument();
    expect(screen.getByText('7 business days')).toBeInTheDocument();
    expect(screen.getByText(/laws of India/)).toBeInTheDocument();
    expect(
      screen.getByText(/Registered office address to be updated by admin\./)
    ).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'contact@example.org' }).length).toBeGreaterThan(0);
    // No phone configured → the phone clause is omitted
    expect(screen.queryByText(/or call us at/)).not.toBeInTheDocument();
  });

  it('uses admin-configured legal settings when present', () => {
    mockUseCMSContent.mockReturnValue({ content: {}, loading: false, hasCMSContent: false });
    mockConfig = {
      'legal.org_name': 'Acme Charitable Trust',
      'legal.registered_address': '42 Charity Lane, Mumbai',
      'legal.80g_number': 'AAATA1234FF2024',
      'legal.jurisdiction': 'Mumbai, Maharashtra',
      'legal.contact_email': 'legal@acme.org',
      'legal.contact_phone': '+91 99999 88888',
      'legal.refund_window_days': '14',
      'legal.refund_processing_days': '10',
      'legal.effective_date': 'June 2026',
    };

    render(<RefundPage />);

    expect(screen.getAllByText('Acme Charitable Trust').length).toBeGreaterThan(0);
    expect(screen.getByText(/Last Updated:/)).toHaveTextContent('June 2026');
    expect(screen.getByText('14 days')).toBeInTheDocument();
    expect(screen.getByText('10 business days')).toBeInTheDocument();
    expect(screen.getByText(/42 Charity Lane, Mumbai/)).toBeInTheDocument();
    expect(screen.getByText(/under 80G registration number AAATA1234FF2024/)).toBeInTheDocument();
    expect(screen.getByText(/laws of Mumbai, Maharashtra/)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'legal@acme.org' }).length).toBeGreaterThan(0);
    expect(screen.getByText(/or call us at \+91 99999 88888/)).toBeInTheDocument();
  });

  it('renders sanitized CMS body override instead of the fallback prose', () => {
    mockUseCMSContent.mockReturnValue({
      content: {
        title: 'Custom Refund Policy',
        lastUpdated: '1 July 2026',
        body: '<h2>Custom Clause</h2><p>Managed by legal team.</p><script>window.pwned = 1;</script>',
      },
      loading: false,
      hasCMSContent: true,
    });

    const { container } = render(<RefundPage />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Custom Refund Policy' })
    ).toBeInTheDocument();
    expect(screen.getByText(/Last Updated:/)).toHaveTextContent('1 July 2026');
    expect(screen.getByRole('heading', { name: 'Custom Clause' })).toBeInTheDocument();
    expect(screen.getByText('Managed by legal team.')).toBeInTheDocument();

    // Fallback prose is fully replaced
    expect(screen.queryByRole('heading', { name: '1. General Principle' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Contact Us' })).not.toBeInTheDocument();

    // Script content must be stripped by sanitizeHtml
    expect(container.querySelector('script')).toBeNull();
    expect(container.innerHTML).not.toContain('window.pwned');
  });
});
