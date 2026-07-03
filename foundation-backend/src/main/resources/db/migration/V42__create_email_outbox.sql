-- Email outbox: transient SMTP failures previously dropped donor-facing emails
-- (donation receipts, refund notices) silently — the send methods logged and
-- swallowed the exception. Failed sends are now persisted here and retried on a
-- schedule with exponential backoff. Rows are terminal at SENT or FAILED.
CREATE TABLE email_outbox (
    id              BIGSERIAL PRIMARY KEY,
    email_type      VARCHAR(64)  NOT NULL,
    to_email        VARCHAR(320) NOT NULL,
    from_address    VARCHAR(320) NOT NULL,
    reply_to        VARCHAR(320),
    subject         VARCHAR(500) NOT NULL,
    body_html       TEXT         NOT NULL,
    attempts        INT          NOT NULL DEFAULT 0,
    status          VARCHAR(16)  NOT NULL DEFAULT 'PENDING',
    last_error      TEXT,
    next_attempt_at TIMESTAMP    NOT NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    sent_at         TIMESTAMP,
    CONSTRAINT chk_email_outbox_status CHECK (status IN ('PENDING', 'SENT', 'FAILED'))
);

-- The retry scheduler polls "due PENDING rows" — index exactly that access path.
CREATE INDEX idx_email_outbox_due ON email_outbox (status, next_attempt_at);
