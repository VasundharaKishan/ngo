package com.myfoundation.school.config;

import jakarta.annotation.PostConstruct;
import lombok.Getter;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;

/**
 * Configuration for the Cashfree Payment Gateway (PG) integration.
 *
 * <p>Credentials come from env vars; the runtime enable/disable switch lives in
 * {@code site_settings} ({@code payment.cashfree.enabled}) so it can be toggled
 * without a redeploy. Webhook signatures are verified using the client secret.</p>
 *
 * <p>Sandbox base URL: {@code https://sandbox.cashfree.com/pg} —
 * Production: {@code https://api.cashfree.com/pg}.</p>
 */
@Configuration
@Slf4j
@Getter
public class CashfreeConfig {

    @Value("${cashfree.client-id:}")
    private String clientId;

    @Value("${cashfree.client-secret:}")
    private String clientSecret;

    @Value("${cashfree.api-version:2023-08-01}")
    private String apiVersion;

    @Value("${cashfree.base-url:https://sandbox.cashfree.com/pg}")
    private String baseUrl;

    /** SDK environment passed to @cashfree/cashfree-js on the frontend: 'sandbox' | 'production'. */
    @Value("${cashfree.mode:sandbox}")
    private String mode;

    /** Donor is redirected here after payment. {order_id} is substituted by Cashfree. */
    @Value("${cashfree.return-url:http://localhost:5173/donate/success?order_id={order_id}&provider=cashfree}")
    private String returnUrl;

    /**
     * Cashfree requires a customer phone on the order. The donation form collects
     * one; this is only a fallback for donations created without a phone (e.g. via
     * API or legacy callers).
     */
    @Value("${cashfree.default-customer-phone:9999999999}")
    private String defaultCustomerPhone;

    public boolean isConfigured() {
        return clientId != null && !clientId.isBlank()
                && clientSecret != null && !clientSecret.isBlank();
    }

    @PostConstruct
    public void init() {
        if (isConfigured()) {
            log.info("Cashfree PG configured (env={}, apiVersion={}, baseUrl={})", mode, apiVersion, baseUrl);
        } else {
            log.warn("Cashfree PG credentials not set — Cashfree donations will fail until "
                    + "CASHFREE_CLIENT_ID / CASHFREE_CLIENT_SECRET are configured.");
        }
    }
}
