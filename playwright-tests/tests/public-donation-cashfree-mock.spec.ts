import { test, expect } from '@playwright/test';
import {
  acceptCookieConsent,
  mockCampaignRoutes,
  mockCashfreeSdk,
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

test('INR donation opens the Cashfree checkout with the payment session id', async ({ page }) => {
  await acceptCookieConsent(page);
  await mockCampaignRoutes(page, mockCampaign);
  await mockRegistration(page); // fcraActive: false -> INR only
  await mockDonationPresets(page);
  await mockCashfreeSdk(page);
  await mockCheckout(page, {
    provider: 'CASHFREE',
    sessionId: 'order_test_123',
    url: null,
    paymentSessionId: 'session_abc',
    mode: 'sandbox',
  });

  await page.goto(`/donate/${mockCampaign.id}`);
  await expect(page.getByTestId('donation-form')).toBeVisible();

  // Step 1: amount (default preset is above the INR minimum)
  await page.getByTestId('donation-next-amount').click();

  // Step 2: personal info — phone left empty first to assert the INR gate
  await page.getByTestId('donation-name').fill('Asha Donor');
  await page.getByTestId('donation-email').fill('asha@example.com');
  await page.getByTestId('donation-next-personal').click();
  await expect(page.getByTestId('donation-error')).toHaveText(/phone number is required/i);

  await page.getByTestId('donation-phone').fill('+91 98765 43210');
  await page.getByTestId('donation-next-personal').click();

  // Step 3: submit -> POST /api/donations/checkout -> Cashfree SDK checkout
  const [checkoutRequest] = await Promise.all([
    page.waitForRequest('**/api/donations/checkout'),
    page.getByTestId('donation-submit').click(),
  ]);
  expect(checkoutRequest.method()).toBe('POST');
  expect(checkoutRequest.postDataJSON().donorPhone).toBeTruthy();

  // The stub SDK records the checkout options instead of navigating away
  await expect
    .poll(async () => page.evaluate(() => (window as any).__CF_CHECKOUT_OPTIONS))
    .toMatchObject({ paymentSessionId: 'session_abc', redirectTarget: '_self' });

  const mode = await page.evaluate(() => (window as any).__CF_MODE);
  expect(mode).toBe('sandbox');
});
