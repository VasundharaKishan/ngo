package com.myfoundation.school.emailoutbox;

import jakarta.mail.internet.MimeMessage;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

/**
 * Retry queue for emails whose initial send failed (donation receipts, refund
 * notices, admin alerts). The happy path in {@code EmailService} still sends
 * directly; only failures are enqueued here, so successful sends are never
 * duplicated.
 *
 * <p>Backoff: attempt N retries after 2^N minutes (2, 4, 8, 16, 32, 64), then the
 * row is marked FAILED and only the logs/admin can act on it. A donation itself is
 * never blocked by mail problems — this is purely best-effort recovery.</p>
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class EmailOutboxService {

    static final int MAX_ATTEMPTS = 6;
    private static final int BATCH_SIZE = 20;

    private final EmailOutboxRepository repository;
    private final JavaMailSender mailSender;

    /** Persist a failed send for retry. Never throws — this is the last resort path. */
    public void enqueue(String emailType, String toEmail, String fromAddress, String replyTo,
                        String subject, String bodyHtml, Exception cause) {
        try {
            EmailOutbox row = EmailOutbox.builder()
                    .emailType(emailType)
                    .toEmail(toEmail)
                    .fromAddress(fromAddress)
                    .replyTo(replyTo)
                    .subject(subject)
                    .bodyHtml(bodyHtml)
                    .lastError(cause != null ? truncate(cause.toString()) : null)
                    .nextAttemptAt(Instant.now().plus(Duration.ofMinutes(2)))
                    .build();
            repository.save(row);
            log.warn("Email send failed; queued for retry (type={}, to={}, outboxId={})",
                    emailType, toEmail, row.getId());
        } catch (Exception e) {
            // Losing the retry row is bad but must never break the caller (payment flow).
            log.error("CRITICAL: failed to enqueue email for retry (type={}, to={})", emailType, toEmail, e);
        }
    }

    /** Retry due rows. Runs on one node at a time in practice (single instance today). */
    @Scheduled(fixedDelay = 60_000, initialDelay = 30_000)
    @Transactional
    public void processDue() {
        List<EmailOutbox> due = repository.findByStatusAndNextAttemptAtBeforeOrderByNextAttemptAtAsc(
                EmailOutbox.Status.PENDING, Instant.now(), PageRequest.of(0, BATCH_SIZE));
        for (EmailOutbox row : due) {
            attempt(row);
            repository.save(row);
        }
    }

    private void attempt(EmailOutbox row) {
        row.setAttempts(row.getAttempts() + 1);
        try {
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, true, "UTF-8");
            helper.setFrom(row.getFromAddress());
            if (row.getReplyTo() != null && !row.getReplyTo().isBlank()) {
                helper.setReplyTo(row.getReplyTo());
            }
            helper.setTo(row.getToEmail());
            helper.setSubject(row.getSubject());
            helper.setText(row.getBodyHtml(), true);
            mailSender.send(message);

            row.setStatus(EmailOutbox.Status.SENT);
            row.setSentAt(Instant.now());
            row.setLastError(null);
            log.info("Outbox email delivered on retry {} (type={}, to={}, outboxId={})",
                    row.getAttempts(), row.getEmailType(), row.getToEmail(), row.getId());
        } catch (Exception e) {
            row.setLastError(truncate(e.toString()));
            if (row.getAttempts() >= MAX_ATTEMPTS) {
                row.setStatus(EmailOutbox.Status.FAILED);
                log.error("Outbox email FAILED permanently after {} attempts (type={}, to={}, outboxId={})",
                        row.getAttempts(), row.getEmailType(), row.getToEmail(), row.getId(), e);
            } else {
                // 2^attempts minutes: 2, 4, 8, 16, 32, 64
                row.setNextAttemptAt(Instant.now().plus(Duration.ofMinutes(1L << row.getAttempts())));
                log.warn("Outbox retry {} failed, next attempt at {} (type={}, outboxId={})",
                        row.getAttempts(), row.getNextAttemptAt(), row.getEmailType(), row.getId());
            }
        }
    }

    private static String truncate(String s) {
        return s != null && s.length() > 2000 ? s.substring(0, 2000) : s;
    }
}
