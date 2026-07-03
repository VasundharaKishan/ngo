package com.myfoundation.school.webhook;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.myfoundation.school.donation.DonationService;
import com.myfoundation.school.donation.payment.CashfreePaymentProvider;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class CashfreeWebhookControllerTest {

    @Mock
    private DonationService donationService;

    @Mock
    private CashfreePaymentProvider cashfreeProvider;

    @Mock
    private WebhookReplayGuard webhookReplayGuard;

    @Mock
    private StripeEventRecordService eventRecordService;

    private CashfreeWebhookController controller;

    private String freshTimestamp;

    private static final String SIGNATURE = "valid-signature";

    @BeforeEach
    void setUp() {
        controller = new CashfreeWebhookController(
                donationService, cashfreeProvider, webhookReplayGuard, eventRecordService, new ObjectMapper());

        freshTimestamp = String.valueOf(Instant.now().getEpochSecond());

        // Defaults: signature valid, not a replay. Individual tests override.
        when(cashfreeProvider.verifyWebhookSignature(anyString(), anyString(), anyString())).thenReturn(true);
        when(webhookReplayGuard.isReplay(anyString())).thenReturn(false);
        when(eventRecordService.isReplayAndRecord(anyString())).thenReturn(false);
    }

    private static String successPayload(String orderId, String cfPaymentId) {
        return "{\"type\":\"PAYMENT_SUCCESS_WEBHOOK\",\"data\":{"
                + "\"order\":{\"order_id\":\"" + orderId + "\"},"
                + "\"payment\":{\"cf_payment_id\":\"" + cfPaymentId + "\"}}}";
    }

    @Test
    void missingSignature_Returns400_AndServiceNeverCalled() {
        // The controller passes the (null) signature through; the provider rejects it.
        when(cashfreeProvider.verifyWebhookSignature(freshTimestamp, successPayload("don-1", "cf_1"), null))
                .thenReturn(false);

        ResponseEntity<String> response = controller.handleCashfreeWebhook(
                successPayload("don-1", "cf_1"), null, freshTimestamp);

        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        assertEquals("Invalid signature", response.getBody());
        verifyNoInteractions(donationService);
    }

    @Test
    void invalidSignature_Returns400_AndServiceNeverCalled() {
        when(cashfreeProvider.verifyWebhookSignature(anyString(), anyString(), anyString())).thenReturn(false);

        ResponseEntity<String> response = controller.handleCashfreeWebhook(
                successPayload("don-1", "cf_1"), "bad-signature", freshTimestamp);

        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        assertEquals("Invalid signature", response.getBody());
        verifyNoInteractions(donationService);
    }

    @Test
    void staleTimestamp_Returns400_AndServiceNeverCalled() {
        String staleTimestamp = String.valueOf(Instant.now().getEpochSecond() - 301);

        ResponseEntity<String> response = controller.handleCashfreeWebhook(
                successPayload("don-1", "cf_1"), SIGNATURE, staleTimestamp);

        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        assertEquals("Stale timestamp", response.getBody());
        verifyNoInteractions(donationService);
    }

    @Test
    void futureTimestamp_Returns400() {
        String futureTimestamp = String.valueOf(Instant.now().getEpochSecond() + 301);

        ResponseEntity<String> response = controller.handleCashfreeWebhook(
                successPayload("don-1", "cf_1"), SIGNATURE, futureTimestamp);

        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        assertEquals("Stale timestamp", response.getBody());
        verifyNoInteractions(donationService);
    }

    @Test
    void freshMillisecondTimestamp_IsAccepted() {
        String millisTimestamp = String.valueOf(Instant.now().toEpochMilli());

        ResponseEntity<String> response = controller.handleCashfreeWebhook(
                successPayload("don-1", "cf_1"), SIGNATURE, millisTimestamp);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals("ok", response.getBody());
        verify(donationService).markDonationSuccess("don-1", "cf_1");
    }

    @Test
    void paymentSuccessWebhook_MarksDonationSuccess() {
        ResponseEntity<String> response = controller.handleCashfreeWebhook(
                successPayload("don-1", "cf_pay_42"), SIGNATURE, freshTimestamp);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals("ok", response.getBody());
        verify(donationService).markDonationSuccess("don-1", "cf_pay_42");
        verifyNoMoreInteractions(donationService);
    }

    @Test
    void paymentFailedWebhook_MarksDonationFailed() {
        String payload = "{\"type\":\"PAYMENT_FAILED_WEBHOOK\",\"data\":{"
                + "\"order\":{\"order_id\":\"don-2\"},"
                + "\"payment\":{\"cf_payment_id\":\"cf_pay_43\"}}}";

        ResponseEntity<String> response = controller.handleCashfreeWebhook(payload, SIGNATURE, freshTimestamp);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        verify(donationService).markDonationFailed("don-2");
        verifyNoMoreInteractions(donationService);
    }

    @Test
    void paymentUserDroppedWebhook_MarksDonationFailed() {
        String payload = "{\"type\":\"PAYMENT_USER_DROPPED_WEBHOOK\",\"data\":{"
                + "\"order\":{\"order_id\":\"don-3\"},"
                + "\"payment\":{\"cf_payment_id\":\"cf_pay_44\"}}}";

        ResponseEntity<String> response = controller.handleCashfreeWebhook(payload, SIGNATURE, freshTimestamp);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        verify(donationService).markDonationFailed("don-3");
        verifyNoMoreInteractions(donationService);
    }

    @Test
    void refundStatusWebhook_Success_MarksDonationRefunded() {
        String payload = "{\"type\":\"REFUND_STATUS_WEBHOOK\",\"data\":{"
                + "\"order\":{\"order_id\":\"don-4\"},"
                + "\"refund\":{\"refund_status\":\"SUCCESS\",\"order_id\":\"don-4\",\"cf_refund_id\":\"cf_ref_1\"}}}";

        ResponseEntity<String> response = controller.handleCashfreeWebhook(payload, SIGNATURE, freshTimestamp);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        verify(donationService).markDonationRefundedById("don-4", "cf_ref_1", "Cashfree");
        verifyNoMoreInteractions(donationService);
    }

    @Test
    void refundStatusWebhook_NonSuccess_NoServiceCall() {
        String payload = "{\"type\":\"REFUND_STATUS_WEBHOOK\",\"data\":{"
                + "\"order\":{\"order_id\":\"don-5\"},"
                + "\"refund\":{\"refund_status\":\"PENDING\",\"order_id\":\"don-5\",\"cf_refund_id\":\"cf_ref_2\"}}}";

        ResponseEntity<String> response = controller.handleCashfreeWebhook(payload, SIGNATURE, freshTimestamp);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        verifyNoInteractions(donationService);
    }

    @Test
    void replayDetected_ReturnsIgnored_AndNoServiceCall() {
        when(webhookReplayGuard.isReplay(anyString())).thenReturn(true);

        ResponseEntity<String> response = controller.handleCashfreeWebhook(
                successPayload("don-6", "cf_pay_45"), SIGNATURE, freshTimestamp);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals("ignored", response.getBody());
        verifyNoInteractions(donationService);
    }

    @Test
    void persistentReplayDetected_ReturnsIgnored_AndNoServiceCall() {
        when(eventRecordService.isReplayAndRecord(anyString())).thenReturn(true);

        ResponseEntity<String> response = controller.handleCashfreeWebhook(
                successPayload("don-7", "cf_pay_46"), SIGNATURE, freshTimestamp);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals("ignored", response.getBody());
        verifyNoInteractions(donationService);
    }

    @Test
    void unparseablePayload_Returns200ProcessingError() {
        ResponseEntity<String> response = controller.handleCashfreeWebhook(
                "this is not { json", SIGNATURE, freshTimestamp);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals("processing_error", response.getBody());
        verifyNoInteractions(donationService);
    }

    @Test
    void serviceThrows_Returns500AndForgetsEventSoRetryCanReprocess() {
        doThrow(new RuntimeException("db down"))
                .when(donationService).markDonationSuccess("don-8", "cf_pay_47");

        ResponseEntity<String> response = controller.handleCashfreeWebhook(
                successPayload("don-8", "cf_pay_47"), SIGNATURE, freshTimestamp);

        // 500 → Cashfree retries; the event key is un-recorded so the retry
        // is not swallowed as a replay.
        assertEquals(HttpStatus.INTERNAL_SERVER_ERROR, response.getStatusCode());
        assertEquals("processing_error", response.getBody());
        verify(webhookReplayGuard).forget(anyString());
        verify(eventRecordService).forget(anyString());
    }

    @Test
    void unknownEventType_ReturnsOk_AndNoServiceCall() {
        String payload = "{\"type\":\"SOME_FUTURE_WEBHOOK\",\"data\":{"
                + "\"order\":{\"order_id\":\"don-9\"}}}";

        ResponseEntity<String> response = controller.handleCashfreeWebhook(payload, SIGNATURE, freshTimestamp);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals("ok", response.getBody());
        verifyNoInteractions(donationService);
    }
}
