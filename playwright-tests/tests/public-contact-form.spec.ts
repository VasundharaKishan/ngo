import { test, expect } from '@playwright/test';
import { acceptCookieConsent } from './helpers/api-mocks';

test('contact form submits successfully and can send another message', async ({ page }) => {
  await acceptCookieConsent(page);

  // CAPTCHA disabled so no Turnstile widget/token is needed
  await page.route('**/api/public/contact/captcha-config', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ enabled: false, siteKey: '' }),
    }),
  );

  await page.route('**/api/config/public/contact', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ email: 'info@test.org', locations: [], showInFooter: true }),
    }),
  );

  let submittedBody: Record<string, unknown> | null = null;
  await page.route('**/api/public/contact', async route => {
    submittedBody = route.request().postDataJSON();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true }),
    });
  });

  await page.goto('/contact');
  await expect(page.getByTestId('contact-form')).toBeVisible();

  await page.locator('#contact-name').fill('Test Visitor');
  await page.locator('#contact-email').fill('visitor@example.com');
  await page.locator('#contact-subject').selectOption('general');
  await page
    .locator('#contact-message')
    .fill('Hello! I would like to know more about your campaigns and volunteering.');

  await page.getByRole('button', { name: /send message/i }).click();

  // Success panel replaces the form
  await expect(page.getByTestId('contact-success')).toBeVisible();
  await expect(page.getByTestId('contact-form')).toHaveCount(0);
  expect(submittedBody).toMatchObject({
    name: 'Test Visitor',
    email: 'visitor@example.com',
    subject: 'general',
  });

  // "Send another message" restores the form
  await page.getByRole('button', { name: /send another/i }).click();
  await expect(page.getByTestId('contact-form')).toBeVisible();
  await expect(page.locator('#contact-name')).toHaveValue('');
});
