package com.myfoundation.school.donation.payment;

import com.myfoundation.school.campaign.Campaign;
import com.myfoundation.school.donation.Donation;
import com.myfoundation.school.donation.DonationStatus;
import com.myfoundation.school.dto.CheckoutSessionResponse;

import java.util.Optional;

/**
 * Strategy abstraction over a payment gateway. Each implementation owns all
 * gateway-specific concerns (SDK/REST calls, reference formats, refund APIs);
 * {@code DonationService} stays gateway-agnostic and delegates through here.
 *
 * <p>Implementations are stateless Spring beans, discovered by
 * {@link PaymentProviderResolver} via their {@link #type()}.</p>
 */
public interface PaymentProvider {

    /** Discriminator identifying this gateway. */
    PaymentProviderType type();

    /**
     * Create a checkout/order for an already-persisted PENDING donation.
     *
     * <p>The implementation MUST populate the provider reference fields on the
     * supplied {@code donation} (at minimum {@link Donation#setProviderOrderId})
     * so the caller can persist them. The donation is NOT saved by this method.</p>
     *
     * @return the response to hand back to the frontend (redirect url and/or
     *         payment session id, tagged with the provider).
     * @throws PaymentProviderException if the gateway call fails.
     */
    CheckoutSessionResponse createCheckout(Donation donation, Campaign campaign);

    /**
     * Issue a full refund for a successful donation via the gateway.
     *
     * @return the gateway refund reference (stored as providerRefundId).
     * @throws PaymentProviderException if the gateway call fails.
     */
    String refund(Donation donation, String reason);

    /**
     * Optionally query the gateway for the authoritative current status of a
     * donation. Used by the verify endpoint to confirm payment without waiting
     * for the asynchronous webhook.
     *
     * <p>Default returns empty (status is derived from webhooks only).</p>
     */
    default Optional<DonationStatus> fetchRemoteStatus(Donation donation) {
        return Optional.empty();
    }
}
