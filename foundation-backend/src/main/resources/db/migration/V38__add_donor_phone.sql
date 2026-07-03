-- Store the donor phone number. Required by some gateways (e.g. Cashfree) and
-- useful for receipts/records. Nullable: older donations and Stripe donations
-- without a phone remain valid.
ALTER TABLE donations ADD COLUMN donor_phone VARCHAR(20);
