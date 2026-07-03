import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import DonationForm from './DonationForm';

vi.mock('../contexts/useConfig', () => ({
  useSiteName: vi.fn(() => 'Test Foundation'),
  useSiteLogo: vi.fn(() => ''),
  useConfig: vi.fn(() => ({ config: {}, loading: false, error: null, refetch: vi.fn() })),
}));
vi.mock('../hooks/useDonationPresets', () => ({
  useDonationPresets: () => ({ loading: false, data: null }),
  __resetDonationPresetsCacheForTests: () => {},
}));

// Foreign-currency gate control: default to a pre-FCRA Indian registration (INR only).
let mockRegistration: {
  fcraActive: boolean;
  eightyGActive: boolean;
  foreignCurrencyEnabled: boolean;
  taxNote?: string | null;
} | null = {
  fcraActive: false,
  eightyGActive: false,
  foreignCurrencyEnabled: false,
};
vi.mock('../hooks/useRegistrationInfo', () => ({
  useRegistrationInfo: () => mockRegistration,
}));

const mockGetCampaign = vi.fn();
const mockCreateCheckout = vi.fn();
const mockOpenCashfreeCheckout = vi.fn();

vi.mock('../api', async () => {
  const actual = await vi.importActual('../api');
  return {
    ...actual,
    api: {
      ...(actual as { api: object }).api,
      getCampaign: (...args: unknown[]) => mockGetCampaign(...args),
      createCheckout: (...args: unknown[]) => mockCreateCheckout(...args),
    },
  };
});

vi.mock('../utils/cashfree', () => ({
  openCashfreeCheckout: (...args: unknown[]) => mockOpenCashfreeCheckout(...args),
}));

// Pin the locale-derived default: the real implementation reads the host
// machine's timezone, which made this suite pass or fail depending on where
// it ran (Dublin → eur, New York → usd).
vi.mock('../utils/localeCurrency', () => ({
  detectDefaultCurrency: () => 'usd',
}));

describe('DonationForm', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockRegistration = { fcraActive: false, eightyGActive: false, foreignCurrencyEnabled: false };
    delete (window as any).location;
    (window as any).location = { href: '' };
  });

  const renderWithRoute = (initialEntry = '/donate/123') =>
    render(
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/donate/:campaignId" element={<DonationForm />} />
        </Routes>
      </MemoryRouter>
    );

  const activeCampaign = {
    id: '123',
    title: 'Clean Water',
    active: true,
    categoryIcon: '💧',
  };

  const fillPersonalInfo = () => {
    fireEvent.change(screen.getByPlaceholderText(/Full name/i), { target: { value: 'Alice' } });
    fireEvent.change(screen.getByPlaceholderText(/you@example.com/i), { target: { value: 'alice@example.com' } });
  };

  it('walks through steps and submits payment (Stripe redirect)', async () => {
    mockGetCampaign.mockResolvedValueOnce(activeCampaign);
    mockCreateCheckout.mockResolvedValueOnce({ provider: 'STRIPE', sessionId: 'cs_1', url: 'http://checkout.test' });

    renderWithRoute();
    expect(await screen.findByText(/Make a Donation/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Continue to Your Information/ }));
    fillPersonalInfo();
    // Default currency is INR, so the phone number is required (Cashfree rule)
    fireEvent.change(screen.getByTestId('donation-phone'), { target: { value: '+91 9876543210' } });
    fireEvent.click(screen.getByRole('button', { name: /Continue to Payment/ }));

    fireEvent.click(screen.getByRole('button', { name: /Proceed to Secure Payment/ }));

    await waitFor(() => expect(mockCreateCheckout).toHaveBeenCalled());
    expect(mockCreateCheckout.mock.calls[0][0]).toMatchObject({
      currency: 'inr',
      donorPhone: '+91 9876543210',
      campaignId: '123',
    });
    expect((window as any).location.href).toBe('http://checkout.test');
  });

  it('opens the Cashfree SDK when the backend routes to Cashfree', async () => {
    mockGetCampaign.mockResolvedValueOnce(activeCampaign);
    mockCreateCheckout.mockResolvedValueOnce({
      provider: 'CASHFREE',
      sessionId: 'order_1',
      url: null,
      paymentSessionId: 'session_abc',
      mode: 'sandbox',
    });
    mockOpenCashfreeCheckout.mockResolvedValueOnce(undefined);

    renderWithRoute();
    await screen.findByText(/Make a Donation/);

    fireEvent.click(screen.getByRole('button', { name: /Continue to Your Information/ }));
    fillPersonalInfo();
    fireEvent.change(screen.getByTestId('donation-phone'), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByRole('button', { name: /Continue to Payment/ }));
    fireEvent.click(screen.getByRole('button', { name: /Proceed to Secure Payment/ }));

    await waitFor(() =>
      expect(mockOpenCashfreeCheckout).toHaveBeenCalledWith('session_abc', 'sandbox')
    );
    // No Stripe-style redirect for Cashfree
    expect((window as any).location.href).toBe('');
  });

  it('requires a phone number for INR donations', async () => {
    mockGetCampaign.mockResolvedValueOnce(activeCampaign);
    renderWithRoute();
    await screen.findByText(/Make a Donation/);

    fireEvent.click(screen.getByRole('button', { name: /Continue to Your Information/ }));
    fillPersonalInfo();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Payment/ }));

    expect(await screen.findByText(/phone number is required/i)).toBeInTheDocument();
  });

  it('rejects an invalid phone number', async () => {
    mockGetCampaign.mockResolvedValueOnce(activeCampaign);
    renderWithRoute();
    await screen.findByText(/Make a Donation/);

    fireEvent.click(screen.getByRole('button', { name: /Continue to Your Information/ }));
    fillPersonalInfo();
    fireEvent.change(screen.getByTestId('donation-phone'), { target: { value: 'abc' } });
    fireEvent.click(screen.getByRole('button', { name: /Continue to Payment/ }));

    expect(await screen.findByText(/valid phone number/i)).toBeInTheDocument();
  });

  it('shows the backend error message and re-enables submit when checkout fails', async () => {
    mockGetCampaign.mockResolvedValueOnce(activeCampaign);
    mockCreateCheckout.mockRejectedValueOnce(new Error('Minimum donation amount is 50.00 INR'));

    renderWithRoute();
    await screen.findByText(/Make a Donation/);

    fireEvent.click(screen.getByRole('button', { name: /Continue to Your Information/ }));
    fillPersonalInfo();
    fireEvent.change(screen.getByTestId('donation-phone'), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByRole('button', { name: /Continue to Payment/ }));
    fireEvent.click(screen.getByRole('button', { name: /Proceed to Secure Payment/ }));

    expect(await screen.findByText('Minimum donation amount is 50.00 INR')).toBeInTheDocument();
    expect(screen.getByTestId('donation-submit')).not.toBeDisabled();
  });

  it('offers only INR until FCRA registration is active', async () => {
    mockGetCampaign.mockResolvedValueOnce(activeCampaign);
    renderWithRoute();
    await screen.findByText(/Make a Donation/);

    // No currency choice pre-FCRA: neither the INR/USD toggle nor the select.
    expect(screen.queryByTestId('currency-inr')).not.toBeInTheDocument();
    expect(screen.queryByTestId('currency-usd')).not.toBeInTheDocument();
    expect(screen.getByText(/FCRA registration is complete/i)).toBeInTheDocument();
    // Amounts render in INR.
    expect(screen.getByText(/Select Amount \(INR\)/i)).toBeInTheDocument();
  });

  it('offers foreign currencies when the gate is disabled (non-Indian entity), even without FCRA', async () => {
    mockRegistration = { fcraActive: false, eightyGActive: false, foreignCurrencyEnabled: true };
    mockGetCampaign.mockResolvedValueOnce(activeCampaign);
    renderWithRoute();
    await screen.findByText(/Make a Donation/);

    expect(screen.getByTestId('currency-inr')).toBeInTheDocument();
    expect(screen.getByTestId('currency-usd')).toBeInTheDocument();
    expect(screen.queryByText(/FCRA registration is complete/i)).not.toBeInTheDocument();
  });

  it('shows the admin tax-note override instead of the built-in 80G wording', async () => {
    mockRegistration = {
      fcraActive: false,
      eightyGActive: false,
      foreignCurrencyEnabled: true,
      taxNote: 'Donations qualify for tax relief under the Irish Charitable Donation Scheme.',
    };
    mockGetCampaign.mockResolvedValueOnce(activeCampaign);
    renderWithRoute();
    await screen.findByText(/Make a Donation/);

    expect(screen.getByTestId('donation-tax-note')).toHaveTextContent(/Irish Charitable Donation Scheme/);
    expect(screen.queryByText(/80G/)).not.toBeInTheDocument();
  });

  it('shows the INR/USD toggle once FCRA is active, defaulting from locale', async () => {
    mockRegistration = { fcraActive: true, eightyGActive: true, foreignCurrencyEnabled: true };
    mockGetCampaign.mockResolvedValueOnce(activeCampaign);
    renderWithRoute();
    await screen.findByText(/Make a Donation/);

    const inr = screen.getByTestId('currency-inr') as HTMLInputElement;
    const usd = screen.getByTestId('currency-usd') as HTMLInputElement;
    // jsdom reports a non-Indian locale (en-US, UTC), so USD is preselected.
    await waitFor(() => expect(usd.checked).toBe(true));
    expect(inr.checked).toBe(false);

    fireEvent.click(inr);
    expect((screen.getByTestId('currency-inr') as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText(/Select Amount \(INR\)/i)).toBeInTheDocument();
  });

  it('reveals EUR/GBP behind the "more currencies" option', async () => {
    mockRegistration = { fcraActive: true, eightyGActive: true, foreignCurrencyEnabled: true };
    mockGetCampaign.mockResolvedValueOnce(activeCampaign);
    renderWithRoute();
    await screen.findByText(/Make a Donation/);

    expect(screen.queryByLabelText(/other currency/i)).not.toBeInTheDocument();
    // EUR is a first-class card now (Ireland registration decision).
    expect(screen.getByTestId('currency-eur')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /More currencies/i }));

    // Only currencies the toggle doesn't cover — INR/USD/EUR stay on the cards.
    const select = screen.getByLabelText(/other currency/i) as HTMLSelectElement;
    const values = Array.from(select.options).map((o) => o.value);
    expect(values).toEqual(['', 'gbp']);
    expect(select.value).toBe(''); // placeholder while a card currency is selected

    fireEvent.change(select, { target: { value: 'gbp' } });
    expect(screen.getByText(/Select Amount \(GBP\)/i)).toBeInTheDocument();

    // Picking a card again returns the select to its placeholder.
    fireEvent.click(screen.getByTestId('currency-inr'));
    expect((screen.getByLabelText(/other currency/i) as HTMLSelectElement).value).toBe('');
    expect(screen.getByText(/Select Amount \(INR\)/i)).toBeInTheDocument();
  });

  it('preselects the amount from the ?amount= query param', async () => {
    mockGetCampaign.mockResolvedValueOnce(activeCampaign);
    renderWithRoute('/donate/123?amount=150000&monthly=false');
    await screen.findByText(/Make a Donation/);

    // 150000 minor units = ₹1500.00 shown in the running total
    expect(screen.getByText(/1500\.00/)).toBeInTheDocument();
  });

  it('shows validation errors when amount or info missing', async () => {
    mockGetCampaign.mockResolvedValueOnce({ id: 'c', title: 'Test', active: true });
    renderWithRoute();

    fireEvent.click(await screen.findByRole('button', { name: /Continue to Your Information/ }));
    fireEvent.click(screen.getByRole('button', { name: /Continue to Payment/ }));

    expect(await screen.findByText(/Please provide your name and email/)).toBeInTheDocument();
  });
});
