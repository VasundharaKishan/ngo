import { test, expect } from '@playwright/test';
import {
  acceptCookieConsent,
  mockCampaignRoutes,
  mockCheckout,
  mockDonationPresets,
  mockRegistration,
} from './helpers/api-mocks';

const mockCampaign = {
  id: 'campaign-1',
  title: 'Test Campaign',
  slug: 'test-campaign',
  shortDescription: 'Short description',
  description: 'Full description',
  targetAmount: 10000,
  currency: 'inr',
  active: true,
};

const stripeMockUrl = 'http://localhost:5173/stripe-mock';

test.beforeEach(async ({ page }) => {
  await acceptCookieConsent(page);
  await mockCampaignRoutes(page, mockCampaign);
  await mockDonationPresets(page);
});

test('donation form shows validation errors and handles submission state', async ({ page }) => {
  await mockRegistration(page); // fcraActive: false -> INR only
  await mockCheckout(
    page,
    { provider: 'STRIPE', sessionId: 'cs_test_123', url: stripeMockUrl },
    { delayMs: 250 },
  );

  await page.goto(`/donate/${mockCampaign.id}`);
  await expect(page.getByTestId('donation-form')).toBeVisible();

  // Without FCRA there is no currency choice at all — just the INR-only note
  await expect(page.locator('#donation-currency')).toHaveCount(0);
  await expect(page.getByText(/INR only/i)).toBeVisible();

  // Honest 80G tax note is rendered on the amount step
  await expect(page.getByTestId('donation-tax-note')).toBeVisible();

  // Below the INR minimum (₹50) -> blocked on step 1
  await page.getByTestId('donation-amount').fill('25');
  await page.getByTestId('donation-next-amount').click();
  await expect(page.getByTestId('donation-error')).toHaveText(/below the minimum/i);

  await page.getByTestId('donation-amount').fill('100');
  await page.getByTestId('donation-next-amount').click();

  await page.getByTestId('donation-next-personal').click();
  await expect(page.getByTestId('donation-error')).toHaveText(/provide your name and email/i);

  await page.getByTestId('donation-name').fill('Test Donor');
  await page.getByTestId('donation-email').fill('invalid-email');
  await page.getByTestId('donation-next-personal').click();
  await expect(page.getByTestId('donation-error')).toHaveText(/valid email/i);

  // Phone is required for non-anonymous INR donations
  await page.getByTestId('donation-email').fill('donor@example.com');
  await page.getByTestId('donation-next-personal').click();
  await expect(page.getByTestId('donation-error')).toHaveText(/phone number is required/i);

  await page.getByTestId('donation-phone').fill('not-a-phone');
  await page.getByTestId('donation-next-personal').click();
  await expect(page.getByTestId('donation-error')).toHaveText(/valid phone number/i);

  await page.getByTestId('donation-phone').fill('+91 98765 43210');
  await page.getByTestId('donation-next-personal').click();

  const submitButton = page.getByTestId('donation-submit');
  await expect(submitButton).toBeVisible();

  await submitButton.click();
  await expect(submitButton).toBeDisabled();
  await expect(page.getByTestId('donation-loading')).toBeVisible();
  await page.waitForURL('**/stripe-mock', { timeout: 5000 });
});

test('checkout failure surfaces the backend error message', async ({ page }) => {
  await mockRegistration(page);
  await page.route('**/api/donations/checkout', route =>
    route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'This campaign is no longer accepting donations' }),
    }),
  );

  await page.goto(`/donate/${mockCampaign.id}`);
  await expect(page.getByTestId('donation-form')).toBeVisible();

  await page.getByTestId('donation-next-amount').click();
  await page.getByTestId('donation-name').fill('Test Donor');
  await page.getByTestId('donation-email').fill('donor@example.com');
  await page.getByTestId('donation-phone').fill('+91 98765 43210');
  await page.getByTestId('donation-next-personal').click();

  await page.getByTestId('donation-submit').click();
  await expect(page.getByTestId('donation-error')).toHaveText(
    'This campaign is no longer accepting donations',
  );
});

test('foreign currencies are offered when FCRA is active', async ({ page }) => {
  await mockRegistration(page, { fcraActive: true });

  await page.goto(`/donate/${mockCampaign.id}`);
  await expect(page.getByTestId('donation-form')).toBeVisible();

  // INR/USD segmented toggle replaces the old dropdown; EUR/GBP live behind
  // the "More currencies" reveal.
  await expect(page.locator('.currency-option', { hasText: 'Donate in INR' })).toBeVisible();
  await page.locator('.currency-option', { hasText: 'Donate in USD' }).click();
  await expect(page.getByTestId('currency-usd')).toBeChecked();

  // EUR is a first-class card (Ireland registration); the dropdown holds GBP only.
  await page.locator('.currency-option', { hasText: 'Donate in EUR' }).click();
  await expect(page.locator('.amount-display')).toContainText('EUR');

  await page.getByRole('button', { name: /More currencies/ }).click();
  const currencySelect = page.locator('#donation-currency');
  await expect(currencySelect.locator('option')).toHaveCount(2); // placeholder + GBP
  await currencySelect.selectOption('gbp');
  await expect(page.locator('.amount-display')).toContainText('GBP');
});

test('bare /donate resolves the popup campaign and preserves ?amount=', async ({ page }) => {
  await mockRegistration(page);
  await page.route('**/api/config/public/donate-popup', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ campaign: mockCampaign }),
    }),
  );

  await page.goto('/donate?amount=150000&monthly=false');
  await page.waitForURL(`**/donate/${mockCampaign.id}?amount=150000&monthly=false`);
  await expect(page.getByTestId('donation-form')).toBeVisible();
  // ?amount= is in minor units and preselects the donation amount
  await expect(page.locator('.amount-display')).toContainText('1500.00');
});

test('bare /donate falls back to /campaigns without a popup campaign', async ({ page }) => {
  await page.route('**/api/config/public/donate-popup', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ campaign: null }),
    }),
  );

  await page.goto('/donate');
  await page.waitForURL('**/campaigns');
});
