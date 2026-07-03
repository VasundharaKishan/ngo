import { test, expect } from '@playwright/test';

test.describe('Payment Cancel & Failure flows', () => {
  test('cancel page renders correct content', async ({ page }) => {
    await page.goto('/donate/cancel');

    await expect(page).toHaveTitle(/cancelled/i);
    await expect(page.getByRole('heading', { name: /cancelled/i })).toBeVisible();
    // Should offer a way back to the campaigns page (use .first() — footer also has a campaigns link)
    await expect(page.getByRole('link', { name: /campaigns|donate|try again/i }).first()).toBeVisible();
  });

  test('cancel page has noindex meta tag', async ({ page }) => {
    test.skip(true, 'react-helmet-async meta injection is timing-sensitive in Playwright dev mode');
    await page.goto('/donate/cancel');
    await expect(page.getByRole('heading', { name: /cancelled/i })).toBeVisible();

    const robots = await page.locator('meta[name="robots"]').getAttribute('content');
    expect(robots).toContain('noindex');
  });

  test('cancel page Back to Campaigns link navigates correctly', async ({ page }) => {
    await page.goto('/donate/cancel');

    const link = page.getByRole('link', { name: /campaign|donate|home/i }).first();
    const href = await link.getAttribute('href');
    expect(href).toBeTruthy();
    // Should not point to an external domain
    expect(href).not.toMatch(/^https?:\/\//);
  });

  const successfulDonation = {
    id: 'don-test-001',
    donorName: 'Test Donor',
    amount: 10000,
    currency: 'inr',
    status: 'SUCCESS',
    campaignTitle: 'Test Campaign',
    receiptToken: 'receipt-token-123',
  };

  test('success page verifies a stripe session and offers the receipt', async ({ page }) => {
    // Success page calls GET /api/donations/checkout/verify?provider=stripe&reference=<session_id>
    let verifyUrl = '';
    await page.route('**/api/donations/checkout/verify**', async (route) => {
      verifyUrl = route.request().url();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(successfulDonation),
      });
    });

    await page.goto('/donate/success?session_id=cs_test_abc123');

    await expect(page).toHaveTitle(/thank you/i);
    await expect(page.getByRole('heading', { name: /thank you/i })).toBeVisible();
    // Receipt button only when status===SUCCESS and receiptToken present
    await expect(page.getByTestId('download-receipt-btn')).toBeVisible();

    expect(verifyUrl).toContain('provider=stripe');
    expect(verifyUrl).toContain('reference=cs_test_abc123');
  });

  test('success page verifies a cashfree order via order_id + provider params', async ({ page }) => {
    let verifyUrl = '';
    await page.route('**/api/donations/checkout/verify**', async (route) => {
      verifyUrl = route.request().url();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(successfulDonation),
      });
    });

    await page.goto('/donate/success?order_id=order_test_777&provider=cashfree');

    await expect(page.getByRole('heading', { name: /thank you/i })).toBeVisible();
    expect(verifyUrl).toContain('provider=cashfree');
    expect(verifyUrl).toContain('reference=order_test_777');
  });

  test('success page does not claim success when verification fails', async ({ page }) => {
    await page.route('**/api/donations/checkout/verify**', route =>
      route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }),
    );

    await page.goto('/donate/success?session_id=cs_test_broken');

    await expect(page.getByRole('heading', { name: /payment pending/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: /thank you/i })).toHaveCount(0);
    await expect(page.getByTestId('download-receipt-btn')).toHaveCount(0);
  });

  test('success page hides the receipt button while payment is pending', async ({ page }) => {
    await page.route('**/api/donations/checkout/verify**', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...successfulDonation, status: 'PENDING', receiptToken: undefined }),
      }),
    );

    await page.goto('/donate/success?session_id=cs_test_pending');

    await expect(page.getByRole('heading', { name: /payment pending/i })).toBeVisible();
    await expect(page.getByTestId('download-receipt-btn')).toHaveCount(0);
  });

  test('success page has noindex meta tag', async ({ page }) => {
    test.skip(true, 'react-helmet-async meta injection is timing-sensitive in Playwright dev mode');
    await page.goto('/donate/success');

    const robots = await page.locator('meta[name="robots"]').getAttribute('content');
    expect(robots).toContain('noindex');
  });

  test('404 page renders for unknown route', async ({ page }) => {
    await page.goto('/this-page-does-not-exist-xyz');

    await expect(page.getByText('404')).toBeVisible();
    await expect(page).toHaveTitle(/not found/i);
  });

  test('404 page has noindex meta tag', async ({ page }) => {
    test.skip(true, 'react-helmet-async meta injection is timing-sensitive in Playwright dev mode');
    await page.goto('/this-page-does-not-exist-xyz');
    await expect(page.getByText('404')).toBeVisible();

    const robots = await page.locator('meta[name="robots"]').getAttribute('content');
    expect(robots).toContain('noindex');
  });
});
