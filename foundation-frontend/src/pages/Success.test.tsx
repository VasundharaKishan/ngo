import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Success from './Success';

vi.mock('../contexts/useConfig', () => ({
  useSiteName: vi.fn(() => 'Test Foundation'),
}));

const renderAt = (search: string) =>
  render(
    <MemoryRouter initialEntries={[`/donate/success${search}`]}>
      <Success />
    </MemoryRouter>
  );

const successDonation = {
  id: 'don-1',
  donorName: 'Alice',
  amount: 150000,
  currency: 'inr',
  status: 'SUCCESS',
  campaignTitle: 'Clean Water',
  receiptToken: 'tok-123',
};

describe('Success page', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('shows invalid page when opened without a payment reference', () => {
    renderAt('');
    expect(screen.getByText(/Invalid page/i)).toBeInTheDocument();
  });

  it('verifies a Stripe return via the provider-agnostic endpoint', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve(successDonation),
    } as Response);

    renderAt('?session_id=cs_test_1');

    await waitFor(() => expect(screen.getByText('Clean Water')).toBeInTheDocument());
    const url = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(url).toContain('/donations/checkout/verify');
    expect(url).toContain('provider=stripe');
    expect(url).toContain('reference=cs_test_1');
    expect(screen.getByTestId('download-receipt-btn')).toBeInTheDocument();
  });

  it('verifies a Cashfree return using order_id and provider params', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve(successDonation),
    } as Response);

    renderAt('?order_id=don-1&provider=cashfree');

    await waitFor(() => expect(screen.getByText('Clean Water')).toBeInTheDocument());
    const url = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(url).toContain('provider=cashfree');
    expect(url).toContain('reference=don-1');
  });

  it('does not claim success when verification fails', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({ ok: false } as Response);

    renderAt('?session_id=cs_bad');

    await waitFor(() =>
      expect(screen.queryByText(/verifying/i)).not.toBeInTheDocument()
    );
    expect(screen.queryByTestId('download-receipt-btn')).not.toBeInTheDocument();
    // Header must not be the success title
    expect(screen.getByRole('heading', { level: 1 })).not.toHaveTextContent(/thank/i);
  });

  it('hides the receipt button when no receipt token is returned', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ ...successDonation, receiptToken: undefined }),
    } as Response);

    renderAt('?session_id=cs_test_1');

    await waitFor(() => expect(screen.getByText('Clean Water')).toBeInTheDocument());
    expect(screen.queryByTestId('download-receipt-btn')).not.toBeInTheDocument();
  });
});
