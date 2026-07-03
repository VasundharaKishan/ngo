# Changelog — yugalsavitriseva.org

Running log of changes made during the production-readiness effort. Newest first
within each section. (Work before 2026-07-02 is in git history.)

## Pushed 2026-07-03 — commit ccf317f, PR #28 (fix/prod-blockers → main)

All of the below is included in ccf317f. Local gates at push time: frontend 468
tests + coverage thresholds green, backend 613, Playwright 240 (6 browsers).

### 2026-07-02/03 — pre-existing on this branch (verified, uncommitted)
- **Compliance**: entity-configurable legal layer — `foreign_donations_gated` +
  `tax_note_override` on registration_info (V40), admin controls in Settings →
  Legal/Registration, server-side gate in DonationService, public API exposes
  `foreignCurrencyEnabled`/`taxNote`.
- **Donation UX**: INR/USD segmented currency toggle with payment-method hints,
  EUR/GBP behind "More currencies", locale-based default (India → INR),
  per-currency FCRA gating preserved.
- **CMS**: new "Page Content" admin tab (generic cms_content CRUD) unlocking
  About/Impact/legal-page prose editing; About/Impact honor per-key overrides.
- **Dead code removed**: hero-slides feature end-to-end (admin editor, backend
  module, tables — V41), HeroCarousel/ImageCarousel components, CMS
  social-media/carousel endpoints+tabs (footer social links live in settings).
- **Performance**: entry bundle 170 KB→28 KB gzip (Sentry → async idle-loaded
  chunk; react-vendor split fixed); 1y immutable cache for /assets on Spring;
  PWA API-cache rule fixed (was dead regex; now /api/public/** GET only).
- **i18n**: Hindi removed entirely (user decision) — en-only; all copy
  centralized through t()/en.json; currency locale-detection retained.
- **Security/deps**: npm audit — all runtime high/critical fixed (react-router,
  form-data, ws, serialize-javascript…); vitest 2→4 upgrade running in a
  separate session for the remaining dev-only CVEs.
- **Testing**: full suites green at time of writing (frontend 354, backend 607,
  Playwright 230 across 6 projects); e2e stabilized via reducedMotion context
  option; reduced-motion a11y bugs fixed in app (scrollTo + transition-delay).

### Phase work (this effort)

#### Phase 1 — Content audit & CMS coverage (2026-07-03)
- **Audited**: all 24 public + 21 admin routes inventoried. Already admin-managed:
  campaigns, categories, hero panel, trust badges, donation presets/tiers, money
  allocations, announcement bar, stories, FAQs, transparency docs, testimonials,
  homepage stats/sections, generic page content (About/Impact/legal prose),
  contact settings, footer/social, legal registration, users, erasure requests.
- **Findings**: no lorem-ipsum/test content in code; robots.txt correct (admin
  disallowed, sitemap linked); sitemap current (12 URLs, matches routes); no
  events/gallery features exist (campaigns/stories fill those roles — building
  them would add unwanted complexity; skipped deliberately); no bank/UPI details
  displayed anywhere (gateway-only donations — correct posture).
- **Fixed**: `noindex, nofollow` meta now on every admin page via AdminLayout
  (previously only the login page had it; robots.txt disallow alone doesn't
  prevent indexing of externally-linked URLs).
- **Remaining (user actions)**: replace placeholder contact address/phone via
  Admin → Contact Settings before launch.

#### Phase 2 — Donations readiness IN/US/EU (2026-07-03)
- **Verified already in place**: INR/USD/EUR/GBP with Intl formatting and
  zero-decimal handling; UPI/cards/netbanking (Cashfree) for INR, cards/wallets
  (Stripe) for USD/EUR/GBP; no card data ever touches the server (hosted
  checkout/tokenization only); webhook signature verification both gateways +
  replay guard + idempotent status transitions under pessimistic lock; PDF
  receipt + email with honest 80G gating (number only when registration APPROVED);
  refund/privacy/terms/cookies pages linked in footer and admin-editable;
  cookie consent gates GA/replay; GDPR erasure-request workflow with admin queue.
- **Fixed — email reliability**: new `email_outbox` table (V42) +
  `EmailOutboxService`: donation receipts and refund notifications that fail to
  send are now persisted and retried every minute with exponential backoff
  (2→64 min, 6 attempts, then FAILED with error logged). Also fixed a real bug:
  `mailSender.send()` throws unchecked `MailException` which the old
  `catch (MessagingException…)` blocks did NOT catch — an SMTP outage could
  propagate into the payment/webhook flow. All donation-path email methods now
  catch broadly. 6 new unit tests; EmailService suite green (37 tests).
- **Recommendation (future)**: SEPA/iDEAL are Stripe payment-method toggles —
  enable in the Stripe dashboard when EU volume justifies it; no code needed
  beyond enabling the methods on the Checkout session.

#### Phase 4 — Security audit (OWASP baseline) (2026-07-03)
- **Verified in place**: parameterized JPA queries only (no string-concat SQL);
  XSS defense-in-depth (XssSanitizer on admin writes + DOMPurify on every
  dangerouslySetInnerHTML render site — all 6 audited); CSRF double-submit
  cookie with SPA-correct handler, exemptions only for signed webhooks + public
  contact; HSTS (1y, preload) + CSP + frame-deny + nosniff + no-referrer
  headers; role-based access (ADMIN gates user/config APIs); login rate limit
  (7/min) + account lockout + donation/webhook endpoint limits; upload
  hardening (image-only allowlist, 5MB cap, UUID filenames, EXIF stripping,
  object storage — nothing executable, no traversal).
- **Git-history secret scan (masked)**: `foundation-backend/.env.backup` is in
  history with a REAL-looking DB password (Stripe values are placeholders);
  `backend.log` in history contains the old admin password (known).
  `foundation-frontend/.env` in history holds only the public API URL.
  **USER ACTION**: rotate the admin password + DB password, then rewrite
  history (git filter-repo) before the repo is shared/made public. Files are
  untracked going forward (.gitignore covers all .env*).
- **Dependency status**: npm runtime deps clean (fixed 2026-07-02); dev-only
  vitest CVEs being fixed in a parallel session. Backend: Spring Boot 3.2.12 is
  past OSS end-of-support → upgrade task flagged (separate session chip).
- **Cookies**: auth is Bearer-token (no session cookie); the XSRF-TOKEN cookie
  is non-HttpOnly by design (double-submit pattern requires JS read).

#### Phase 3 — Testing (2026-07-03)
- All suites green at audit start: backend 613 (incl. new outbox tests),
  e2e 225 across 6 browser projects (no hardcoded sleeps anywhere), frontend 354.
- Brief's priority coverage already existed: session-expiry, access-control,
  login/logout, both payment-gateway mocks, cancel/failure flows, validation.
- **Coverage gap closed**: CI enforces 70% thresholds; the tree was at 59.3%
  lines. Added ~100 tests across 14 new test files (AboutPage, ImpactPage,
  RefundPage, FaqPage/FaqSection, TrustBadges, HeroPanel, useHeroPanel,
  AdminFaqs, AdminStories, LegalRegistrationTab, analytics, cashfree, sentry,
  4 settings tabs) → final coverage 72.1% lines / 76.3% branches / 70.4%
  functions — ALL thresholds pass; CI coverage gate is green. Suite: 478
  frontend + 613 backend + 225 e2e tests, all passing.
- Fixed App.test.tsx mock hoisting (vi.hoisted) after the Home-route change.

#### Phase 5 — Performance / Lighthouse (2026-07-03)
Measured on a production build served with same-origin API (vite preview +
proxy), Lighthouse 12 defaults. **Before → after (mobile)**:
- Home: perf 48 → 70, CLS 0.94 → 0.10, FCP 2.8 → 2.5s. Desktop: 95, CLS 0.
- Donate: perf 49 → 72, CLS 1.00 → 0.003.
- Campaigns: 72, CLS 0.
Fixes: hero campaign-card skeleton now reserves the final card height (the
skeleton→card swap was the entire CLS budget); donation form loading state
reserves the form's height (footer was being shoved ~600px); preload-as-fetch
hints for the 3 home-critical APIs (with crossorigin so they match fetch());
`fetchPriority="high"` on the hero image; Home route statically imported
(landing page — removes a serial chunk hop); dropped the forced admin/public
manualChunks groupings, which were making the entry modulepreload the ENTIRE
admin bundle on the public homepage.
- **Remaining to reach 90+ mobile**: LCP ~7s under slow-4G simulation is
  inherent to client-rendered API-driven hero content (image URL undiscoverable
  until JS+data). Next lever is SSR/SSG or inlining hero data into index.html —
  architectural, deliberately not done under minimum-diff rules.
- Note: local Lighthouse CORS 403 on preloads was a measurement artifact
  (:4173 not in dev allow-list) — production same-origin serving is unaffected.

#### Phase 6 — Beyond-brief (2026-07-03)
Already in place (verified): 404 page, sitemap.xml + robots.txt, OG/Twitter
meta, schema.org NGO (home) + DonateAction (campaign pages), Sentry FE+BE,
GA with consent gating, WCAG-conscious UI (Lighthouse a11y 96-97), GDPR
erasure workflow.
Implemented now:
- **LICENSE** (MIT — README promised it, file was missing).
- **.github/dependabot.yml** — weekly npm (frontend + playwright), Maven,
  GitHub Actions update PRs.
- **docs/BACKUP_RUNBOOK.md** — Neon PITR + daily pg_dump to isolated bucket,
  restore procedures for 3 scenarios, quarterly drill log. (Was the biggest
  operational gap for a donation platform.)
- **Donation funnel events**: donation_step_info, donation_step_payment,
  checkout_cancelled — GA can now show exactly where donors drop off between
  amount → details → payment → gateway → success.
Recommended, not done: SSR for hero LCP; recurring donations (biggest
donor-LTV feature); SMS receipts for India; Stripe SEPA/iDEAL toggles.

#### Cleanup & Ireland readiness (2026-07-03)
- **Decision recorded: entity will register in IRELAND.**
- **Dead code removed**: AdminContactSettings page+test (unrouted duplicate of
  Settings → Contact tab); the entire development_banner system (Layout render,
  Settings → Banner tab, CSS, tests, e2e mocks) — AnnouncementBar is the single
  site-banner mechanism now; stale HeroCarousel section in components README.
- **Repo clutter deleted**: backend.log (4MB, held the leaked admin password),
  frontend.log, logs/, root target/, root node_modules stub, ngo/ mockups,
  patches/, PR_HANDOFF.sh, FIX_PROD_BLOCKERS_HANDOFF.md,
  PROJECT_COMPLETENESS_REVIEW.md, test-*.sh scripts,
  foundation-frontend/coverage/. docs/ pruned 65 → 6 operational files
  (backup runbook, deployment, auth, project structure, webhook dev setup);
  the 59 removed are recoverable from git history.
- **EUR promoted for EU donors**: third "€ Donate in EUR — European cards"
  card on the donation toggle (GBP stays behind "More currencies");
  detectDefaultCurrency now returns eur for eurozone timezones/regions and
  gbp for the UK, with Indian language/region signals taking precedence over
  European timezones (expats keep Indian rails). Tests updated; e2e updated.
- **Accessibility gate (EAA)**: new axe-core Playwright spec scans home/donate/
  campaigns against WCAG 2.1 A/AA on every e2e run. It immediately caught a
  real critical issue — the hero image renders without alt text when a campaign
  has no title — fixed with a fallback alt.
- **Verified**: frontend 468 tests + coverage thresholds pass, e2e 240 across
  6 browser projects, backend unchanged (613). NOTE: `npm run build` (tsc)
  transiently trips on unused-import edits from the react-hooks lint session
  still running in a separate window — its files, resolves when it lands.
