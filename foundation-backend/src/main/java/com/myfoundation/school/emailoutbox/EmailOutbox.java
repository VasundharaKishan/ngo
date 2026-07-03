package com.myfoundation.school.emailoutbox;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;

/**
 * One email whose initial SMTP send failed, queued for retry.
 *
 * <p>Rows are written only on send failure — the happy path delivers directly and
 * never touches this table. The scheduled retrier ({@link EmailOutboxService})
 * re-attempts due rows with exponential backoff until {@code SENT}, or marks them
 * {@code FAILED} after {@link EmailOutboxService#MAX_ATTEMPTS}.</p>
 */
@Entity
@Table(name = "email_outbox")
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class EmailOutbox {

    public enum Status { PENDING, SENT, FAILED }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Template/category name, e.g. "donation-acknowledgement" — for logs and admin triage. */
    @Column(name = "email_type", nullable = false, length = 64)
    private String emailType;

    @Column(name = "to_email", nullable = false, length = 320)
    private String toEmail;

    @Column(name = "from_address", nullable = false, length = 320)
    private String fromAddress;

    @Column(name = "reply_to", length = 320)
    private String replyTo;

    @Column(name = "subject", nullable = false, length = 500)
    private String subject;

    /** Fully rendered HTML body — retries must not re-render (settings may have changed). */
    @Column(name = "body_html", nullable = false, columnDefinition = "TEXT")
    private String bodyHtml;

    @Builder.Default
    @Column(name = "attempts", nullable = false)
    private int attempts = 0;

    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 16)
    private Status status = Status.PENDING;

    @Column(name = "last_error", columnDefinition = "TEXT")
    private String lastError;

    @Column(name = "next_attempt_at", nullable = false)
    private Instant nextAttemptAt;

    @Builder.Default
    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "sent_at")
    private Instant sentAt;
}
