package com.myfoundation.school.donation.payment;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.myfoundation.school.exception.BusinessException;
import com.myfoundation.school.settings.SiteSettingService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.EnumMap;
import java.util.List;
import java.util.Map;

/**
 * Decides which {@link PaymentProvider} handles a given donation.
 *
 * <p>Resolution is driven entirely by runtime settings in the {@code site_settings}
 * table, so admins can re-route or kill a provider without a redeploy:</p>
 * <ul>
 *   <li>{@code payment.stripe.enabled}   (boolean) — master switch for Stripe</li>
 *   <li>{@code payment.cashfree.enabled} (boolean) — master switch for Cashfree</li>
 *   <li>{@code payment.currency_routing} (json)    — currency&rarr;provider map,
 *       e.g. {@code {"inr":"CASHFREE","default":"STRIPE"}}</li>
 * </ul>
 *
 * <p>Routing picks the provider mapped to the currency (falling back to
 * {@code "default"}). If that provider is disabled or unconfigured, it falls back
 * to any other enabled provider so donations are never hard-blocked by a single
 * gateway outage.</p>
 */
@Component
@Slf4j
public class PaymentProviderResolver {

    static final String KEY_ROUTING = "payment.currency_routing";
    static final String DEFAULT_ROUTING_JSON = "{\"inr\":\"CASHFREE\",\"default\":\"STRIPE\"}";
    private static final String ROUTING_DEFAULT_KEY = "default";

    private final Map<PaymentProviderType, PaymentProvider> providers = new EnumMap<>(PaymentProviderType.class);
    private final SiteSettingService settingService;
    private final ObjectMapper objectMapper;

    public PaymentProviderResolver(List<PaymentProvider> providerBeans,
                                   SiteSettingService settingService,
                                   ObjectMapper objectMapper) {
        for (PaymentProvider p : providerBeans) {
            this.providers.put(p.type(), p);
        }
        this.settingService = settingService;
        this.objectMapper = objectMapper;
        log.info("PaymentProviderResolver initialised with providers: {}", providers.keySet());
    }

    /**
     * Resolve the provider for a donation in the given currency, honouring the
     * runtime routing map and enablement switches.
     */
    public PaymentProvider resolve(String currency) {
        Map<String, String> routing = parseRouting();
        String cur = currency == null ? "" : currency.toLowerCase();

        String target = routing.getOrDefault(cur, routing.getOrDefault(ROUTING_DEFAULT_KEY, PaymentProviderType.STRIPE.name()));
        PaymentProviderType desired = safeParse(target);

        if (desired != null && isEnabled(desired) && providers.containsKey(desired)) {
            return providers.get(desired);
        }

        // Cross-provider fallback is only safe where both gateways settle
        // equivalently. INR is deliberately excluded: silently pushing INR
        // donations through Stripe when Cashfree is down changes the settlement
        // rails for an Indian entity (and may breach the gateway agreement), so
        // INR hard-fails with a donor-friendly message instead.
        if ("inr".equals(cur)) {
            log.error("Provider {} is unavailable for INR — refusing cross-provider fallback", desired);
            throw new BusinessException("Online donations are temporarily unavailable. Please try again later.");
        }

        // Desired provider is disabled or not configured — fall back to any enabled one.
        for (PaymentProviderType type : PaymentProviderType.values()) {
            if (isEnabled(type) && providers.containsKey(type)) {
                log.warn("Provider {} is unavailable for currency '{}' — falling back to {}", desired, cur, type);
                return providers.get(type);
            }
        }

        throw new BusinessException("Online donations are temporarily unavailable. Please try again later.");
    }

    /** Look up a specific provider (e.g. for refunding a donation by its stored provider). */
    public PaymentProvider byType(PaymentProviderType type) {
        PaymentProvider provider = providers.get(type);
        if (provider == null) {
            throw new BusinessException("Payment provider is not configured: " + type);
        }
        return provider;
    }

    /** Whether a provider is enabled via {@code site_settings} (Stripe defaults on, Cashfree off). */
    public boolean isEnabled(PaymentProviderType type) {
        String key = "payment." + type.name().toLowerCase() + ".enabled";
        String fallback = type == PaymentProviderType.STRIPE ? "true" : "false";
        return Boolean.parseBoolean(settingService.getSettingValue(key, fallback));
    }

    private Map<String, String> parseRouting() {
        String json = settingService.getSettingValue(KEY_ROUTING, DEFAULT_ROUTING_JSON);
        try {
            @SuppressWarnings("unchecked")
            Map<String, String> raw = objectMapper.readValue(json, Map.class);
            Map<String, String> normalised = new java.util.HashMap<>();
            raw.forEach((k, v) -> {
                if (k != null && v != null) {
                    normalised.put(k.toLowerCase(), v.toUpperCase());
                }
            });
            return normalised;
        } catch (Exception e) {
            log.error("Invalid '{}' setting ('{}') — falling back to default routing. {}",
                    KEY_ROUTING, json, e.getMessage());
            try {
                @SuppressWarnings("unchecked")
                Map<String, String> def = objectMapper.readValue(DEFAULT_ROUTING_JSON, Map.class);
                return def;
            } catch (Exception ignored) {
                return Map.of(ROUTING_DEFAULT_KEY, PaymentProviderType.STRIPE.name());
            }
        }
    }

    private PaymentProviderType safeParse(String value) {
        try {
            return PaymentProviderType.fromString(value);
        } catch (Exception e) {
            log.warn("Unknown provider '{}' in routing config", value);
            return null;
        }
    }
}
