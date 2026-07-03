package com.myfoundation.school.donation.payment;

/**
 * Supported payment gateways. Persisted as a string on the donation record and
 * used as the discriminator for provider resolution.
 */
public enum PaymentProviderType {
    STRIPE,
    CASHFREE;

    public static PaymentProviderType fromString(String value) {
        if (value == null) {
            return null;
        }
        return PaymentProviderType.valueOf(value.trim().toUpperCase());
    }
}
