import { test, expect } from '@playwright/test';

const sections = [
  { id: 'section-1', type: 'featured_campaigns', enabled: true, sortOrder: 1, configJson: JSON.stringify({ title: 'Featured Section' }), createdAt: '', updatedAt: '' },
  { id: 'section-2', type: 'hero_content', enabled: true, sortOrder: 2, configJson: JSON.stringify({ title: 'Hero Copy' }), createdAt: '', updatedAt: '' }
];

test('admin homepage loads sections data', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('adminToken', 'test');
    localStorage.setItem('adminUser', JSON.stringify({ username: 'admin', role: 'ADMIN' }));
  });

  await page.route('**/api/admin/home/sections', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(sections) })
  );

  await page.goto('/admin/homepage');

  await expect(page.getByText('Homepage Management')).toBeVisible();
  // The hero-slides editor was removed 2026-07 — the page is sections-only now.
  await expect(page.getByRole('button', { name: /Add New Slide/i })).toHaveCount(0);
  await expect(page.getByText('featured_campaigns')).toBeVisible();
  await expect(page.locator('text=Configuration (JSON)').first()).toBeVisible();
});
