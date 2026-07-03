-- Entity-configurable compliance: prepare for non-Indian (e.g. Irish/EU) registration.
--
-- foreign_donations_gated: when TRUE (default, correct for an Indian entity) non-INR
-- donations require FCRA approval — the existing behaviour. When FALSE (e.g. an Irish
-- charity) foreign currencies are accepted regardless of FCRA state.
--
-- tax_note_override: admin-authored donation-form tax note. When NULL the frontend
-- falls back to the built-in 80G wording driven by eighty_g_number/status.
ALTER TABLE registration_info
    ADD COLUMN foreign_donations_gated BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE registration_info
    ADD COLUMN tax_note_override TEXT;
