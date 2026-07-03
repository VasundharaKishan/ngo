import { Page } from '@playwright/test';

/** Cashfree v3 browser SDK URL loaded by src/utils/cashfree.ts */
export const CASHFREE_SDK_URL = 'https://sdk.cashfree.com/js/v3/cashfree.js';

/**
 * Pre-accept the cookie consent banner so the fixed bottom dialog never
 * overlaps elements under test. Must be called before page.goto().
 */
export async function acceptCookieConsent(page: Page) {
  await page.addInitScript(() => {
    window.localStorage.setItem('cookie_consent', 'accepted');
  });
}

/**
 * Navigate to the campaigns list via the header. Uses the desktop nav link
 * when visible, otherwise opens the mobile hamburger menu first.
 */
export async function navigateToCampaigns(page: Page) {
  // isVisible() does not auto-wait — make sure the header has rendered first
  await page.getByTestId('site-header').waitFor();
  const desktopLink = page.getByTestId('nav-campaigns');
  if (await desktopLink.isVisible()) {
    await desktopLink.click();
  } else {
    await page.getByRole('button', { name: /open menu/i }).click();
    await page
      .getByRole('navigation', { name: 'Mobile navigation' })
      .getByRole('link', { name: 'Campaigns' })
      .click();
  }
  await page.waitForURL('**/campaigns');
}

export interface RegistrationOverrides {
  status?: string;
  registrationNumber?: string | null;
  eightyGActive?: boolean;
  fcraActive?: boolean;
  foreignCurrencyEnabled?: boolean;
  disclosureOverride?: string | null;
  taxNote?: string | null;
}

/**
 * Mock GET /api/public/registration. fcraActive controls whether the donation
 * form offers foreign currencies; the app fails closed to INR-only otherwise.
 */
export async function mockRegistration(page: Page, overrides: RegistrationOverrides = {}) {
  await page.route('**/api/public/registration', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'APPROVED',
        registrationNumber: 'REG-TEST',
        eightyGActive: true,
        fcraActive: false,
        // Mirrors the backend: foreign currencies open when FCRA is active
        // (or the entity's gate is off). Overridable per test.
        foreignCurrencyEnabled: overrides.foreignCurrencyEnabled ?? overrides.fcraActive ?? false,
        disclosureOverride: null,
        taxNote: null,
        ...overrides,
      }),
    }),
  );
}

/**
 * Mock GET /api/public/donation-presets with amounts safely above the INR
 * minimum (₹50). Without this the dev server proxies to any locally running
 * backend, whose presets may block step 1 of the donation form.
 */
export async function mockDonationPresets(page: Page) {
  await page.route('**/api/public/donation-presets', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        presets: [
          { id: 1, amountMinorUnits: 50000, label: 'Feed a child' },
          { id: 2, amountMinorUnits: 150000, label: 'School kit' },
        ],
        defaultAmountMinorUnits: 50000,
      }),
    }),
  );
}

/** Mock the campaign detail + paginated list endpoints for a single campaign. */
export async function mockCampaignRoutes(page: Page, campaign: Record<string, unknown>) {
  await page.route(`**/api/campaigns/${campaign.id}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(campaign),
    }),
  );
  await page.route('**/api/campaigns?*', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: [campaign], page: 0, size: 100, totalItems: 1, totalPages: 1 }),
    }),
  );
}

export interface CheckoutResponse {
  provider: 'STRIPE' | 'CASHFREE';
  sessionId: string;
  /** Hosted checkout URL — Stripe only */
  url?: string | null;
  /** Cashfree only */
  paymentSessionId?: string | null;
  /** Cashfree only */
  mode?: 'sandbox' | 'production';
}

/** Mock POST /api/donations/checkout (unified Stripe/Cashfree endpoint). */
export async function mockCheckout(
  page: Page,
  response: CheckoutResponse,
  opts: { delayMs?: number } = {},
) {
  await page.route('**/api/donations/checkout', async route => {
    if (opts.delayMs) await new Promise(resolve => setTimeout(resolve, opts.delayMs));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(response),
    });
  });
}

/**
 * Route-mock the Cashfree SDK script so the real CDN is never hit. Installs a
 * window.Cashfree factory stub whose checkout() records its options on
 * window.__CF_CHECKOUT_OPTIONS (and the factory mode on window.__CF_MODE)
 * instead of navigating away.
 */
export async function mockCashfreeSdk(page: Page) {
  await page.route(CASHFREE_SDK_URL, route =>
    route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: `
        window.Cashfree = function (config) {
          window.__CF_MODE = config && config.mode;
          return {
            checkout: async function (options) {
              window.__CF_CHECKOUT_OPTIONS = options;
              return {};
            },
          };
        };
      `,
    }),
  );
}

export async function mockPublicEndpoints(page: Page) {
  await page.route('**/api/public/config', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        'site.name': 'Test Foundation',
        'site.tagline': 'Empowering communities',
        'site.logo_url': '/logo.png',
      }),
    }),
  );

  await page.route('**/api/public/announcement-bar', route =>
    route.fulfill({ status: 204 }),
  );

  await page.route('**/api/public/hero-panel', route =>
    route.fulfill({ status: 204 }),
  );

  await page.route('**/api/public/footer-config', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        columns: [],
        showSocialLinks: false,
        showNewsletter: false,
      }),
    }),
  );

  await page.route('**/api/public/registration', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'APPROVED',
        registrationNumber: 'REG-TEST',
        eightyGActive: true,
        fcraActive: false,
        disclosureOverride: null,
      }),
    }),
  );

  await page.route('**/api/public/trust-badges', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([]),
    }),
  );

  await page.route('**/api/public/stories', route =>
    route.fulfill({ status: 204 }),
  );

  await page.route('**/api/public/money-allocations', route =>
    route.fulfill({ status: 204 }),
  );

  await page.route('**/api/public/donation-presets', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        presets: [
          { id: 1, amountMinorUnits: 50000, label: 'Feed a child' },
          { id: 2, amountMinorUnits: 150000, label: 'School kit' },
        ],
        defaultAmountMinorUnits: 50000,
      }),
    }),
  );
}

export async function mockAdminDashboard(page: Page) {
  await page.route('**/api/admin/dashboard**', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        totalDonations: 10,
        totalRaised: 50000,
        totalCampaigns: 3,
        totalUsers: 2,
        recentDonations: [],
      }),
    }),
  );

  await page.route('**/api/admin/campaigns', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([]),
    }),
  );
}
