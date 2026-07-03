package com.myfoundation.school.webhook;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.myfoundation.school.donation.DonationService;
import com.myfoundation.school.donation.payment.CashfreePaymentProvider;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * Receives Cashfree Payment Gateway webhooks.
 *
 * <p>Verifies the {@code x-webhook-signature} (HMAC-SHA256 over
 * {@code timestamp + rawBody}) before processing. Because the Cashfree order id
 * equals our donation id, events resolve directly by id. Replay protection reuses
 * the same in-memory + persistent guards as the Stripe handler, namespaced to
 * avoid id collisions.</p>
 *
 * @see <a href="https://docs.cashfree.com/docs/webhooks">Cashfree Webhooks</a>
 */
@RestController
@RequestMapping("/api/donations/cashfree")
@RequiredArgsConstructor
@Slf4j
public class CashfreeWebhookController {

    private final DonationService donationService;
    private final CashfreePaymentProvider cashfreeProvider;
    private final WebhookReplayGuard webhookReplayGuard;
    private final StripeEventRecordService eventRecordService;
    private final ObjectMapper objectMapper;

    @PostMapping("/webhook")
    public ResponseEntity<String> handleCashfreeWebhook(
            @RequestBody String payload,
            @RequestHeader(value = "x-webhook-signature", required = false) String signature,
            @RequestHeader(value = "x-webhook-timestamp", required = false) String timestamp) {

        log.info("[CF-Webhook] Received Cashfree webhook request");

        if (!cashfreeProvider.verifyWebhookSignature(timestamp, payload, signature)) {
            log.error("[CF-Webhook] Invalid webhook signature - potential security issue");
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("Invalid signature");
        }

        // A valid signature over an old (captured) request is still a replay.
        // Match the Stripe handler's 300s freshness bound so the persistent
        // replay-record TTL is not the only time limit.
        if (!isTimestampFresh(timestamp)) {
            log.warn("[CF-Webhook] Stale webhook timestamp '{}' - rejecting", timestamp);
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("Stale timestamp");
        }

        JsonNode root;
        try {
            root = objectMapper.readTree(payload);
        } catch (Exception e) {
            log.error("[CF-Webhook] Failed to parse webhook payload: {}", e.getMessage());
            // Acknowledge so Cashfree does not retry an unparseable event.
            return ResponseEntity.ok("processing_error");
        }

        String type = text(root, "type");
        JsonNode data = root.path("data");
        String orderId = text(data.path("order"), "order_id");

        // Build a stable event id for idempotency.
        String paymentId = text(data.path("payment"), "cf_payment_id");
        String refundId = text(data.path("refund"), "cf_refund_id");
        String eventKey = "cashfree:" + type + ":" + (paymentId != null ? paymentId
                : refundId != null ? refundId : orderId);

        if (webhookReplayGuard.isReplay(eventKey) || eventRecordService.isReplayAndRecord(eventKey)) {
            log.warn("[CF-Webhook] Replay detected for {}", eventKey);
            return ResponseEntity.ok("ignored");
        }

        log.info("[CF-Webhook] Processing event: {} (order: {})", type, orderId);

        try {
            if (type == null) {
                log.warn("[CF-Webhook] Missing event type - ignoring");
                return ResponseEntity.ok("ignored");
            }
            switch (type) {
                case "PAYMENT_SUCCESS_WEBHOOK":
                    if (orderId != null) {
                        donationService.markDonationSuccess(orderId, paymentId);
                    }
                    break;
                case "PAYMENT_FAILED_WEBHOOK":
                case "PAYMENT_USER_DROPPED_WEBHOOK":
                    if (orderId != null) {
                        donationService.markDonationFailed(orderId);
                    }
                    break;
                case "REFUND_STATUS_WEBHOOK":
                    handleRefund(data);
                    break;
                default:
                    log.info("[CF-Webhook] Unhandled event type: {} - ignoring", type);
            }
        } catch (Exception e) {
            log.error("[CF-Webhook] Error processing event {} (order {}): {}", type, orderId, e.getMessage(), e);
            // The event id was recorded before processing (atomic dedupe). Un-record
            // it and return 500 so Cashfree's automatic retry can reprocess — otherwise
            // a transient failure (e.g. DB blip) would permanently lose this update.
            webhookReplayGuard.forget(eventKey);
            eventRecordService.forget(eventKey);
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("processing_error");
        }

        log.info("[CF-Webhook] Successfully processed event: {}", eventKey);
        return ResponseEntity.ok("ok");
    }

    private void handleRefund(JsonNode data) {
        JsonNode refund = data.path("refund");
        String refundStatus = text(refund, "refund_status");
        String orderId = text(refund, "order_id");
        String cfRefundId = text(refund, "cf_refund_id");

        if (!"SUCCESS".equalsIgnoreCase(refundStatus)) {
            log.info("[CF-Webhook] Refund status '{}' for order {} - no action", refundStatus, orderId);
            return;
        }
        if (orderId != null) {
            donationService.markDonationRefundedById(orderId, cfRefundId, "Cashfree");
        }
    }

    private static String text(JsonNode node, String field) {
        JsonNode v = node.get(field);
        return v != null && !v.isNull() ? v.asText() : null;
    }

    private static final long MAX_TIMESTAMP_SKEW_SECONDS = 300;

    /** Accepts epoch seconds or milliseconds (Cashfree has used both). */
    private static boolean isTimestampFresh(String timestamp) {
        if (timestamp == null || timestamp.isBlank()) {
            return false;
        }
        try {
            long ts = Long.parseLong(timestamp.trim());
            if (ts > 10_000_000_000L) {
                ts = ts / 1000; // milliseconds → seconds
            }
            long now = java.time.Instant.now().getEpochSecond();
            return Math.abs(now - ts) <= MAX_TIMESTAMP_SKEW_SECONDS;
        } catch (NumberFormatException e) {
            return false;
        }
    }
}
