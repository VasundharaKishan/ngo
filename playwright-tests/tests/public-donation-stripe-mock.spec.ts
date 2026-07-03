import { test, expect } from '@playwright/test';
import {
  acceptCookieConsent,
  mockCampaignRoutes,
  mockCheckout,
  mockDonationPresets,
  mockRegistration,
  navigateToCampaigns,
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

const stripeMockUrl = 'https://example.com/stripe-checkout-mock';

test('public donation initiates stripe redirect via mocked checkout url', async ({ page }) => {
  await page.addInitScript(() => {
    window.__SKIP_REDIRECT_TO_CHECKOUT = true;
  });
  await acceptCookieConsent(page);

  await mockCampaignRoutes(page, mockCampaign);
  await mockRegistration(page); // fcraActive: false -> INR-only donation form
  await mockDonationPresets(page);
  await mockCheckout(page, {
    provider: 'STRIPE',
    sessionId: 'cs_test_abc123',
    url: stripeMockUrl,
  });

  await page.goto('/');
  await navigateToCampaigns(page);
  const firstCard = page.getByTestId('campaign-card').first();
  await firstCard.getByRole('link', { name: 'View Details' }).click();
  await page.getByTestId('donate-cta').click();
  await expect(page.getByTestId('donation-form')).toBeVisible();

  await page.getByTestId('donation-next-amount').click();
  await page.getByTestId('donation-name').fill('Test Donor');
  await page.getByTestId('donation-email').fill('donor@example.com');
  // INR donations route through gateways that require a phone number
  await page.getByTestId('donation-phone').fill('+91 98765 43210');
  await page.getByTestId('donation-next-personal').click();

  const submitButton = page.getByTestId('donation-submit');
  await expect(submitButton).toBeVisible();

  const [checkoutRequest] = await Promise.all([
    page.waitForRequest('**/api/donations/checkout'),
    submitButton.click(),
  ]);

  // The unified endpoint replaced /api/donations/stripe/create
  expect(checkoutRequest.method()).toBe('POST');
  const body = checkoutRequest.postDataJSON();
  expect(body.currency).toBe('inr');
  expect(body.campaignId).toBe(mockCampaign.id);
  expect(body.donorPhone).toBeTruthy();

  await expect(page.getByTestId('donation-redirecting')).toBeVisible();
  const redirectedUrl = await page.evaluate(() => window.__LAST_REDIRECT_URL);
  expect(redirectedUrl).toBe(stripeMockUrl);
});

declare global {
  interface Window {
    __SKIP_REDIRECT_TO_CHECKOUT?: boolean;
    __LAST_REDIRECT_URL?: string;
  }
}
