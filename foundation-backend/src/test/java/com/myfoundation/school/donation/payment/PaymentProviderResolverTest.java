package com.myfoundation.school.donation.payment;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.myfoundation.school.exception.BusinessException;
import com.myfoundation.school.settings.SiteSettingService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class PaymentProviderResolverTest {

    private SiteSettingService settings;
    private PaymentProviderResolver resolver;

    private final PaymentProvider stripe = stubProvider(PaymentProviderType.STRIPE);
    private final PaymentProvider cashfree = stubProvider(PaymentProviderType.CASHFREE);

    private static PaymentProvider stubProvider(PaymentProviderType type) {
        PaymentProvider p = mock(PaymentProvider.class);
        when(p.type()).thenReturn(type);
        return p;
    }

    @BeforeEach
    void setUp() {
        settings = mock(SiteSettingService.class);
        // Default routing: INR -> Cashfree, everything else -> Stripe.
        when(settings.getSettingValue(eq(PaymentProviderResolver.KEY_ROUTING), anyString()))
                .thenReturn(PaymentProviderResolver.DEFAULT_ROUTING_JSON);
        resolver = new PaymentProviderResolver(List.of(stripe, cashfree), settings, new ObjectMapper());
    }

    private void enable(PaymentProviderType type, boolean enabled) {
        when(settings.getSettingValue(eq("payment." + type.name().toLowerCase() + ".enabled"), anyString()))
                .thenReturn(Boolean.toString(enabled));
    }

    @Test
    void routesInrToCashfreeWhenEnabled() {
        enable(PaymentProviderType.STRIPE, true);
        enable(PaymentProviderType.CASHFREE, true);

        assertEquals(PaymentProviderType.CASHFREE, resolver.resolve("inr").type());
        assertEquals(PaymentProviderType.CASHFREE, resolver.resolve("INR").type()); // case-insensitive
    }

    @Test
    void routesForeignCurrencyToStripe() {
        enable(PaymentProviderType.STRIPE, true);
        enable(PaymentProviderType.CASHFREE, true);

        assertEquals(PaymentProviderType.STRIPE, resolver.resolve("usd").type());
        assertEquals(PaymentProviderType.STRIPE, resolver.resolve("eur").type());
    }

    @Test
    void inrDoesNotFallBackCrossProviderWhenCashfreeDisabled() {
        enable(PaymentProviderType.CASHFREE, false);

        // INR routes to Cashfree, but it's disabled. Cross-provider fallback is
        // deliberately refused for INR (settlement rails), so this hard-fails.
        assertThrows(BusinessException.class, () -> resolver.resolve("inr"));
    }

    @Test
    void nonInrFallsBackToAnotherEnabledProviderWhenRoutedProviderDisabled() {
        enable(PaymentProviderType.STRIPE, false);
        enable(PaymentProviderType.CASHFREE, true);

        // USD routes to Stripe (default), which is disabled -> falls back to enabled Cashfree.
        assertEquals(PaymentProviderType.CASHFREE, resolver.resolve("usd").type());
    }

    @Test
    void malformedRoutingJsonFallsBackToDefaultRouting() {
        when(settings.getSettingValue(eq(PaymentProviderResolver.KEY_ROUTING), anyString()))
                .thenReturn("{not valid json!!");
        enable(PaymentProviderType.STRIPE, true);
        enable(PaymentProviderType.CASHFREE, true);

        // Default routing applies: INR -> Cashfree, everything else -> Stripe.
        assertEquals(PaymentProviderType.CASHFREE, resolver.resolve("inr").type());
        assertEquals(PaymentProviderType.STRIPE, resolver.resolve("usd").type());
    }

    @Test
    void unknownProviderNameInRoutingIsHandledSafely() {
        when(settings.getSettingValue(eq(PaymentProviderResolver.KEY_ROUTING), anyString()))
                .thenReturn("{\"usd\":\"PAYPAL\",\"inr\":\"PAYPAL\",\"default\":\"STRIPE\"}");
        enable(PaymentProviderType.STRIPE, true);
        enable(PaymentProviderType.CASHFREE, true);

        // Non-INR: unknown provider name -> falls back to an enabled provider, no crash.
        assertNotNull(resolver.resolve("usd"));

        // INR: unknown provider name -> no cross-provider fallback allowed -> business error.
        assertThrows(BusinessException.class, () -> resolver.resolve("inr"));
    }

    @Test
    void throwsWhenNoProviderEnabled() {
        enable(PaymentProviderType.STRIPE, false);
        enable(PaymentProviderType.CASHFREE, false);

        assertThrows(BusinessException.class, () -> resolver.resolve("usd"));
    }

    @Test
    void byTypeReturnsRequestedProvider() {
        assertEquals(PaymentProviderType.CASHFREE, resolver.byType(PaymentProviderType.CASHFREE).type());
        assertEquals(PaymentProviderType.STRIPE, resolver.byType(PaymentProviderType.STRIPE).type());
    }
}
