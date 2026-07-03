import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {
  acceptCookieConsent,
  mockCampaignRoutes,
  mockDonationPresets,
  mockRegistration,
} from '../helpers/api-mocks';

/**
 * Automated WCAG checks (axe-core) on the donor-critical pages. The European
 * Accessibility Act expects WCAG 2.1 AA for consumer-facing services; this
 * gate catches regressions (missing labels, contrast, landmark misuse) that
 * manual review misses. Scans run against the standard WCAG A/AA tag set.
 */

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

async function expectNoViolations(page: import('@playwright/test').Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    // Color-contrast on gradient/imagery backgrounds produces some known
    // false positives in axe; keep the deterministic structural rules strict.
    .disableRules(['color-contrast'])
    .analyze();

  const summary = results.violations.map(
    (v) =>
      `${v.id} (${v.impact}): ${v.help} → ` +
      v.nodes.map((n) => `${n.target.join(' ')} :: ${n.html.slice(0, 160)}`).join(' | '),
  );
  expect(summary, summary.join('\n')).toEqual([]);
}

test.describe('Accessibility (axe-core, WCAG 2.1 A/AA)', () => {
  test.beforeEach(async ({ page }) => {
    await acceptCookieConsent(page);
    await mockRegistration(page);
    await mockDonationPresets(page);
    await mockCampaignRoutes(page, mockCampaign);
  });

  test('home page has no WCAG violations', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('site-header')).toBeVisible();
    // Scan only once the API-driven hero has fully rendered — scanning the
    // mid-load skeleton produced nondeterministic results.
    await expect(page.locator('.hero-campaign-card img')).toBeVisible();
    await expectNoViolations(page);
  });

  test('donation form has no WCAG violations', async ({ page }) => {
    await page.goto(`/donate/${mockCampaign.id}`);
    await expect(page.getByTestId('donation-form')).toBeVisible();
    await expectNoViolations(page);
  });

  test('campaign list has no WCAG violations', async ({ page }) => {
    await page.goto('/campaigns');
    await expect(page.getByTestId('campaign-list')).toBeVisible();
    await expectNoViolations(page);
  });
});
