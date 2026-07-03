-- Add multi-provider support to donations.
--
-- The existing schema is Stripe-specific (stripe_session_id, stripe_payment_intent_id,
-- stripe_refund_id). To support Cashfree alongside Stripe we introduce a provider
-- discriminator plus provider-agnostic reference columns. The legacy stripe_* columns
-- are retained for backward compatibility and continue to be written for Stripe donations.

ALTER TABLE donations ADD COLUMN payment_provider VARCHAR(20);

-- Every pre-existing donation was processed via Stripe.
UPDATE donations SET payment_provider = 'STRIPE' WHERE payment_provider IS NULL;

ALTER TABLE donations ALTER COLUMN payment_provider SET NOT NULL;

-- Provider-agnostic references (used by both Stripe and Cashfree going forward):
--   provider_order_id   -> Stripe checkout session id  / Cashfree order id
--   provider_payment_id -> Stripe payment intent id     / Cashfree cf_payment_id
--   provider_refund_id  -> Stripe refund id             / Cashfree cf_refund_id
ALTER TABLE donations ADD COLUMN provider_order_id   VARCHAR(255);
ALTER TABLE donations ADD COLUMN provider_payment_id VARCHAR(255);
ALTER TABLE donations ADD COLUMN provider_refund_id  VARCHAR(255);

-- Backfill the generic columns from the legacy Stripe columns.
UPDATE donations SET provider_order_id   = stripe_session_id        WHERE provider_order_id   IS NULL;
UPDATE donations SET provider_payment_id = stripe_payment_intent_id WHERE provider_payment_id IS NULL;
UPDATE donations SET provider_refund_id  = stripe_refund_id         WHERE provider_refund_id  IS NULL;

CREATE INDEX IF NOT EXISTS idx_donations_provider_order_id ON donations(provider_order_id);
CREATE INDEX IF NOT EXISTS idx_donations_payment_provider  ON donations(payment_provider);
