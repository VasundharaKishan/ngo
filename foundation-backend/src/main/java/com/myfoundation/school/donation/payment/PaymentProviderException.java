package com.myfoundation.school.donation.payment;

/**
 * Raised when an outbound call to a payment gateway (checkout creation, refund,
 * status lookup) fails. The service layer translates this into a user-facing
 * {@code BusinessException} so gateway internals never leak to the client.
 */
public class PaymentProviderException extends RuntimeException {

    public PaymentProviderException(String message) {
        super(message);
    }

    public PaymentProviderException(String message, Throwable cause) {
        super(message, cause);
    }
}
