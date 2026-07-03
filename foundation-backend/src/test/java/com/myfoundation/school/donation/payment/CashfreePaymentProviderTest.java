package com.myfoundation.school.donation.payment;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.myfoundation.school.campaign.Campaign;
import com.myfoundation.school.config.CashfreeConfig;
import com.myfoundation.school.donation.Donation;
import com.myfoundation.school.donation.DonationStatus;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class CashfreePaymentProviderTest {

    private static final String SECRET = "cf_test_secret_key_123";

    private CashfreeConfig config;
    private CashfreePaymentProvider provider;

    @BeforeEach
    void setUp() {
        config = mock(CashfreeConfig.class);
        lenient().when(config.isConfigured()).thenReturn(true);
        lenient().when(config.getClientSecret()).thenReturn(SECRET);
        provider = new CashfreePaymentProvider(config, new ObjectMapper());
    }

    /** Computes base64(HMAC-SHA256(timestamp + body, secret)) — the Cashfree signature scheme. */
    private static String sign(String secret, String timestamp, String body) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        byte[] digest = mac.doFinal((timestamp + body).getBytes(StandardCharsets.UTF_8));
        return Base64.getEncoder().encodeToString(digest);
    }

    // ------------------------------------------------------------------
    // verifyWebhookSignature
    // ------------------------------------------------------------------

    @Test
    void verifyWebhookSignature_ValidSignature_Passes() throws Exception {
        String timestamp = "1719900000";
        String body = "{\"type\":\"PAYMENT_SUCCESS_WEBHOOK\",\"data\":{\"order\":{\"order_id\":\"don-1\"}}}";
        String signature = sign(SECRET, timestamp, body);

        assertTrue(provider.verifyWebhookSignature(timestamp, body, signature));
    }

    @Test
    void verifyWebhookSignature_TamperedBody_Fails() throws Exception {
        String timestamp = "1719900000";
        String body = "{\"amount\":100}";
        String signature = sign(SECRET, timestamp, body);

        assertFalse(provider.verifyWebhookSignature(timestamp, "{\"amount\":999}", signature));
    }

    @Test
    void verifyWebhookSignature_WrongTimestamp_Fails() throws Exception {
        String body = "{\"amount\":100}";
        String signature = sign(SECRET, "1719900000", body);

        assertFalse(provider.verifyWebhookSignature("1719900001", body, signature));
    }

    @Test
    void verifyWebhookSignature_NullSignature_Fails() {
        assertFalse(provider.verifyWebhookSignature("1719900000", "{}", null));
    }

    @Test
    void verifyWebhookSignature_NullTimestamp_Fails() throws Exception {
        String body = "{}";
        String signature = sign(SECRET, "1719900000", body);

        assertFalse(provider.verifyWebhookSignature(null, body, signature));
    }

    @Test
    void verifyWebhookSignature_UnconfiguredSecret_Fails() throws Exception {
        when(config.isConfigured()).thenReturn(false);
        String timestamp = "1719900000";
        String body = "{}";
        String signature = sign(SECRET, timestamp, body);

        assertFalse(provider.verifyWebhookSignature(timestamp, body, signature));
    }

    // ------------------------------------------------------------------
    // mapOrderStatus
    // ------------------------------------------------------------------

    @Test
    void mapOrderStatus_Paid_MapsToSuccess() {
        assertEquals(Optional.of(DonationStatus.SUCCESS), provider.mapOrderStatus("PAID"));
        assertEquals(Optional.of(DonationStatus.SUCCESS), provider.mapOrderStatus("paid")); // case-insensitive
    }

    @Test
    void mapOrderStatus_TerminalFailures_MapToFailed() {
        assertEquals(Optional.of(DonationStatus.FAILED), provider.mapOrderStatus("EXPIRED"));
        assertEquals(Optional.of(DonationStatus.FAILED), provider.mapOrderStatus("TERMINATED"));
        assertEquals(Optional.of(DonationStatus.FAILED), provider.mapOrderStatus("TERMINATION_REQUESTED"));
    }

    @Test
    void mapOrderStatus_ActiveOrUnknown_MapsToEmpty() {
        assertEquals(Optional.empty(), provider.mapOrderStatus("ACTIVE"));
        assertEquals(Optional.empty(), provider.mapOrderStatus("PARTIALLY_PAID"));
        assertEquals(Optional.empty(), provider.mapOrderStatus("SOMETHING_NEW"));
        assertEquals(Optional.empty(), provider.mapOrderStatus(null));
    }

    // ------------------------------------------------------------------
    // toMajorUnits
    // ------------------------------------------------------------------

    @Test
    void toMajorUnits_ConvertsMinorToMajorWithTwoDecimals() {
        assertEquals(new BigDecimal("123.45"),
                ReflectionTestUtils.invokeMethod(provider, "toMajorUnits", 12345L));
        assertEquals(new BigDecimal("50.00"),
                ReflectionTestUtils.invokeMethod(provider, "toMajorUnits", 5000L));
        assertEquals(new BigDecimal("0.01"),
                ReflectionTestUtils.invokeMethod(provider, "toMajorUnits", 1L));
    }

    // ------------------------------------------------------------------
    // createCheckout / type
    // ------------------------------------------------------------------

    @Test
    void createCheckout_Unconfigured_ThrowsPaymentProviderException() {
        when(config.isConfigured()).thenReturn(false);

        Campaign campaign = Campaign.builder().id("c1").title("Build Classroom").build();
        Donation donation = Donation.builder()
                .id("don-1")
                .amount(5000L)
                .currency("inr")
                .status(DonationStatus.PENDING)
                .campaign(campaign)
                .build();

        PaymentProviderException ex = assertThrows(PaymentProviderException.class,
                () -> provider.createCheckout(donation, campaign));
        assertTrue(ex.getMessage().contains("not configured"));
    }

    @Test
    void refund_Unconfigured_ThrowsPaymentProviderException() {
        when(config.isConfigured()).thenReturn(false);

        Donation donation = Donation.builder().id("don-1").amount(5000L).currency("inr").build();

        assertThrows(PaymentProviderException.class, () -> provider.refund(donation, "test"));
    }

    @Test
    void fetchRemoteStatus_Unconfigured_ReturnsEmpty() {
        when(config.isConfigured()).thenReturn(false);

        Donation donation = Donation.builder().id("don-1").amount(5000L).currency("inr").build();

        assertEquals(Optional.empty(), provider.fetchRemoteStatus(donation));
    }

    @Test
    void type_IsCashfree() {
        assertEquals(PaymentProviderType.CASHFREE, provider.type());
    }
}
