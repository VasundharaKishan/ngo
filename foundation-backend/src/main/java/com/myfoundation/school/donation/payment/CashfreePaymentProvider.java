package com.myfoundation.school.donation.payment;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.myfoundation.school.campaign.Campaign;
import com.myfoundation.school.config.CashfreeConfig;
import com.myfoundation.school.donation.Donation;
import com.myfoundation.school.donation.DonationStatus;
import com.myfoundation.school.dto.CheckoutSessionResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Optional;

/**
 * Cashfree Payment Gateway implementation of {@link PaymentProvider}.
 *
 * <p>Uses the Orders API: the backend creates an order and returns a
 * {@code payment_session_id} which the frontend hands to the
 * {@code @cashfree/cashfree-js} SDK to render checkout. The Cashfree order id is
 * set equal to the donation id, so webhooks and status lookups resolve directly
 * by donation id.</p>
 *
 * <p>Uses {@link java.net.http.HttpClient} directly to match the existing
 * outbound-call style ({@code TurnstileVerificationService}) — no extra deps.</p>
 *
 * @see <a href="https://docs.cashfree.com/reference/pg-new-apis-endpoint">Cashfree PG API</a>
 */
@Component
@Slf4j
public class CashfreePaymentProvider implements PaymentProvider {

    private static final Duration TIMEOUT = Duration.ofSeconds(15);

    private final CashfreeConfig config;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    public CashfreePaymentProvider(CashfreeConfig config, ObjectMapper objectMapper) {
        this.config = config;
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder().connectTimeout(TIMEOUT).build();
    }

    @Override
    public PaymentProviderType type() {
        return PaymentProviderType.CASHFREE;
    }

    @Override
    public CheckoutSessionResponse createCheckout(Donation donation, Campaign campaign) {
        requireConfigured();

        ObjectNode body = objectMapper.createObjectNode();
        // Use the donation id as the Cashfree order id so webhooks/verify resolve directly.
        body.put("order_id", donation.getId());
        body.put("order_amount", toMajorUnits(donation.getAmount()));
        body.put("order_currency", donation.getCurrency().toUpperCase());

        ObjectNode customer = body.putObject("customer_details");
        customer.put("customer_id", "donor_" + donation.getId());
        customer.put("customer_name", donation.getDonorName() != null ? donation.getDonorName() : "Anonymous Donor");
        if (donation.getDonorEmail() != null && !donation.getDonorEmail().isBlank()) {
            customer.put("customer_email", donation.getDonorEmail());
        }
        String phone = donation.getDonorPhone() != null && !donation.getDonorPhone().isBlank()
                ? donation.getDonorPhone()
                : config.getDefaultCustomerPhone();
        customer.put("customer_phone", phone);

        ObjectNode meta = body.putObject("order_meta");
        meta.put("return_url", config.getReturnUrl());

        body.put("order_note", "Donation for " + campaign.getTitle());

        JsonNode response = post("/orders", body.toString());

        String paymentSessionId = text(response, "payment_session_id");
        String orderId = text(response, "order_id");
        if (paymentSessionId == null || orderId == null) {
            log.error("Cashfree order response missing fields: {}", response);
            throw new PaymentProviderException("Cashfree did not return a valid order");
        }

        donation.setProviderOrderId(orderId);

        log.info("Cashfree order created: {} (cf_order_id={})", orderId, text(response, "cf_order_id"));

        return CheckoutSessionResponse.builder()
                .provider(type().name())
                .sessionId(orderId)
                .paymentSessionId(paymentSessionId)
                .mode(config.getMode())
                .build();
    }

    @Override
    public String refund(Donation donation, String reason) {
        requireConfigured();

        String orderId = donation.getProviderOrderId() != null ? donation.getProviderOrderId() : donation.getId();
        String refundId = "refund_" + donation.getId();

        ObjectNode body = objectMapper.createObjectNode();
        body.put("refund_amount", toMajorUnits(donation.getAmount()));
        body.put("refund_id", refundId);
        body.put("refund_note", reason != null && !reason.isBlank() ? reason : "Refund requested by administrator");

        JsonNode response = post("/orders/" + orderId + "/refunds", body.toString());

        String cfRefundId = text(response, "cf_refund_id");
        log.info("Cashfree refund created for order {}: cf_refund_id={}, refund_id={}", orderId, cfRefundId, refundId);
        return cfRefundId != null ? cfRefundId : refundId;
    }

    @Override
    public Optional<DonationStatus> fetchRemoteStatus(Donation donation) {
        if (!config.isConfigured()) {
            return Optional.empty();
        }
        String orderId = donation.getProviderOrderId() != null ? donation.getProviderOrderId() : donation.getId();
        try {
            JsonNode response = get("/orders/" + orderId);
            String orderStatus = text(response, "order_status");
            return mapOrderStatus(orderStatus);
        } catch (Exception e) {
            log.warn("Could not fetch Cashfree status for order {}: {}", orderId, e.getMessage());
            return Optional.empty();
        }
    }

    /** Maps a Cashfree order_status to our donation status (PAID -> SUCCESS, EXPIRED -> FAILED). */
    public Optional<DonationStatus> mapOrderStatus(String orderStatus) {
        if (orderStatus == null) {
            return Optional.empty();
        }
        switch (orderStatus.toUpperCase()) {
            case "PAID":
                return Optional.of(DonationStatus.SUCCESS);
            case "EXPIRED":
            case "TERMINATED":
            case "TERMINATION_REQUESTED":
                return Optional.of(DonationStatus.FAILED);
            default:
                return Optional.empty(); // ACTIVE / PARTIALLY_PAID — still pending
        }
    }

    /**
     * Verify a Cashfree webhook signature.
     * Cashfree computes: base64( HMAC-SHA256( timestamp + rawBody, clientSecret ) ).
     */
    public boolean verifyWebhookSignature(String timestamp, String rawBody, String signature) {
        if (signature == null || timestamp == null || !config.isConfigured()) {
            return false;
        }
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(config.getClientSecret().getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            byte[] digest = mac.doFinal((timestamp + rawBody).getBytes(StandardCharsets.UTF_8));
            String computed = java.util.Base64.getEncoder().encodeToString(digest);
            return constantTimeEquals(computed, signature);
        } catch (Exception e) {
            log.error("Cashfree signature verification error: {}", e.getMessage(), e);
            return false;
        }
    }

    // --- HTTP helpers -------------------------------------------------------

    private JsonNode post(String path, String jsonBody) {
        HttpRequest request = baseRequest(path)
                .POST(HttpRequest.BodyPublishers.ofString(jsonBody, StandardCharsets.UTF_8))
                .header("Content-Type", "application/json")
                .build();
        return send(request, "POST " + path);
    }

    private JsonNode get(String path) {
        HttpRequest request = baseRequest(path).GET().build();
        return send(request, "GET " + path);
    }

    private HttpRequest.Builder baseRequest(String path) {
        return HttpRequest.newBuilder()
                .uri(URI.create(config.getBaseUrl() + path))
                .timeout(TIMEOUT)
                .header("x-client-id", config.getClientId())
                .header("x-client-secret", config.getClientSecret())
                .header("x-api-version", config.getApiVersion())
                .header("Accept", "application/json");
    }

    private JsonNode send(HttpRequest request, String label) {
        try {
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            JsonNode node = response.body() != null && !response.body().isBlank()
                    ? objectMapper.readTree(response.body())
                    : objectMapper.createObjectNode();
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                String message = text(node, "message");
                log.error("Cashfree {} failed (HTTP {}): {}", label, response.statusCode(), response.body());
                throw new PaymentProviderException("Cashfree error: "
                        + (message != null ? message : "HTTP " + response.statusCode()));
            }
            return node;
        } catch (PaymentProviderException e) {
            throw e;
        } catch (Exception e) {
            log.error("Cashfree {} request error: {}", label, e.getMessage(), e);
            throw new PaymentProviderException("Could not reach Cashfree. Please try again.", e);
        }
    }

    private void requireConfigured() {
        if (!config.isConfigured()) {
            throw new PaymentProviderException("Cashfree is not configured on the server");
        }
    }

    /** Convert minor units (paise/cents) to Cashfree's major-unit decimal amount. */
    private BigDecimal toMajorUnits(long minorUnits) {
        return BigDecimal.valueOf(minorUnits).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
    }

    private static String text(JsonNode node, String field) {
        JsonNode v = node.get(field);
        return v != null && !v.isNull() ? v.asText() : null;
    }

    private static boolean constantTimeEquals(String a, String b) {
        if (a == null || b == null || a.length() != b.length()) {
            return false;
        }
        int result = 0;
        for (int i = 0; i < a.length(); i++) {
            result |= a.charAt(i) ^ b.charAt(i);
        }
        return result == 0;
    }
}
