package com.myfoundation.school.emailoutbox;

import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Pageable;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;

import jakarta.mail.Session;
import java.time.Instant;
import java.util.List;
import java.util.Properties;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class EmailOutboxServiceTest {

    @Mock
    private EmailOutboxRepository repository;

    @Mock
    private JavaMailSender mailSender;

    @InjectMocks
    private EmailOutboxService service;

    private MimeMessage realMimeMessage() {
        return new MimeMessage(Session.getInstance(new Properties()));
    }

    private EmailOutbox pendingRow(int attempts) {
        return EmailOutbox.builder()
                .id(1L)
                .emailType("donation-acknowledgement")
                .toEmail("donor@example.com")
                .fromAddress("donations@example.org")
                .replyTo("hello@example.org")
                .subject("Thank you")
                .bodyHtml("<p>Receipt</p>")
                .attempts(attempts)
                .nextAttemptAt(Instant.now().minusSeconds(60))
                .build();
    }

    @Test
    void enqueue_persistsPendingRowWithBackoffAndError() {
        service.enqueue("donation-acknowledgement", "donor@example.com", "donations@example.org",
                "hello@example.org", "Thank you", "<p>Receipt</p>", new MailSendException("SMTP down"));

        ArgumentCaptor<EmailOutbox> captor = ArgumentCaptor.forClass(EmailOutbox.class);
        verify(repository).save(captor.capture());
        EmailOutbox saved = captor.getValue();
        assertEquals(EmailOutbox.Status.PENDING, saved.getStatus());
        assertEquals("donor@example.com", saved.getToEmail());
        assertTrue(saved.getLastError().contains("SMTP down"));
        assertTrue(saved.getNextAttemptAt().isAfter(Instant.now()));
    }

    @Test
    void enqueue_neverThrowsEvenWhenPersistenceFails() {
        when(repository.save(any())).thenThrow(new RuntimeException("db down"));

        assertDoesNotThrow(() -> service.enqueue("t", "a@b.c", "x@y.z", null, "s", "<p/>", null));
    }

    @Test
    void processDue_sendsAndMarksSent() {
        EmailOutbox row = pendingRow(0);
        when(repository.findByStatusAndNextAttemptAtBeforeOrderByNextAttemptAtAsc(
                eq(EmailOutbox.Status.PENDING), any(Instant.class), any(Pageable.class)))
                .thenReturn(List.of(row));
        when(mailSender.createMimeMessage()).thenReturn(realMimeMessage());

        service.processDue();

        assertEquals(EmailOutbox.Status.SENT, row.getStatus());
        assertEquals(1, row.getAttempts());
        assertNotNull(row.getSentAt());
        assertNull(row.getLastError());
        verify(mailSender).send(any(MimeMessage.class));
        verify(repository).save(row);
    }

    @Test
    void processDue_reschedulesWithBackoffOnFailure() {
        EmailOutbox row = pendingRow(0);
        when(repository.findByStatusAndNextAttemptAtBeforeOrderByNextAttemptAtAsc(
                eq(EmailOutbox.Status.PENDING), any(Instant.class), any(Pageable.class)))
                .thenReturn(List.of(row));
        when(mailSender.createMimeMessage()).thenReturn(realMimeMessage());
        doThrow(new MailSendException("still down")).when(mailSender).send(any(MimeMessage.class));

        Instant before = Instant.now();
        service.processDue();

        assertEquals(EmailOutbox.Status.PENDING, row.getStatus());
        assertEquals(1, row.getAttempts());
        assertTrue(row.getLastError().contains("still down"));
        // attempt 1 → retry after 2^1 = 2 minutes
        assertTrue(row.getNextAttemptAt().isAfter(before.plusSeconds(100)));
        assertTrue(row.getNextAttemptAt().isBefore(before.plusSeconds(140)));
    }

    @Test
    void processDue_marksFailedAfterMaxAttempts() {
        EmailOutbox row = pendingRow(EmailOutboxService.MAX_ATTEMPTS - 1);
        when(repository.findByStatusAndNextAttemptAtBeforeOrderByNextAttemptAtAsc(
                eq(EmailOutbox.Status.PENDING), any(Instant.class), any(Pageable.class)))
                .thenReturn(List.of(row));
        when(mailSender.createMimeMessage()).thenReturn(realMimeMessage());
        doThrow(new MailSendException("permanent")).when(mailSender).send(any(MimeMessage.class));

        service.processDue();

        assertEquals(EmailOutbox.Status.FAILED, row.getStatus());
        assertEquals(EmailOutboxService.MAX_ATTEMPTS, row.getAttempts());
    }

    @Test
    void processDue_noopWhenNothingDue() {
        when(repository.findByStatusAndNextAttemptAtBeforeOrderByNextAttemptAtAsc(
                eq(EmailOutbox.Status.PENDING), any(Instant.class), any(Pageable.class)))
                .thenReturn(List.of());

        service.processDue();

        verify(mailSender, never()).send(any(MimeMessage.class));
        verify(repository, never()).save(any());
    }
}
