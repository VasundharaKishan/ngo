import { test, expect } from '@playwright/test';
import { acceptCookieConsent, navigateToCampaigns } from './helpers/api-mocks';

const mockCampaign = {
  id: 'campaign-1',
  title: 'Test Campaign',
  slug: 'test-campaign',
  shortDescription: 'Short description',
  description: 'Full description',
  targetAmount: 10000,
  currency: 'usd',
  active: true,
};

test('public flows: home -> campaigns -> details', async ({ page }) => {
  await acceptCookieConsent(page);
  await page.route('**/api/campaigns?**', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: [mockCampaign], page: 0, size: 100, totalItems: 1, totalPages: 1 }),
    })
  );
  await page.route(`**/api/campaigns/${mockCampaign.id}`, route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockCampaign) })
  );

  await page.goto('/');
  await expect(page.getByTestId('site-header')).toBeVisible();

  await navigateToCampaigns(page);
  await expect(page.getByTestId('campaign-list')).toBeVisible();

  const firstCard = page.getByTestId('campaign-card').first();
  await expect(firstCard).toBeVisible();
  await firstCard.getByRole('link', { name: 'View Details' }).click();

  await expect(page.getByTestId('campaign-details')).toBeVisible();
  await expect(page.getByTestId('donate-cta')).toBeVisible();
});
