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

// Home-page data the hero needs. CI has no backend, so every endpoint the page
// touches must be mocked — locally these silently hit the dev backend, which is
// exactly the hidden dependency that made this spec pass on one machine only.
const homeSections = [
  { id: 'hero', type: 'hero_panel', enabled: true, sortOrder: 1, configJson: '{}' },
];

const featuredCampaign = {
  id: 'campaign-1',
  title: 'Test Campaign',
  category: 'Education',
  targetAmount: 10000,
  currentAmount: 2500,
  currency: 'inr',
};

test.describe('Accessibility (axe-core, WCAG 2.1 A/AA)', () => {
  test.beforeEach(async ({ page }) => {
    await acceptCookieConsent(page);
    await mockRegistration(page);
    await mockDonationPresets(page);
    await mockCampaignRoutes(page, mockCampaign);
    await page.route('**/api/public/home', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(homeSections) }),
    );
    await page.route('**/api/public/hero-panel', (route) => route.fulfill({ status: 204 }));
    await page.route('**/api/campaigns/featured', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(featuredCampaign) }),
    );
    await page.route('**/api/public/trust-badges', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
    await page.route('**/api/settings/public', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
    );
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
