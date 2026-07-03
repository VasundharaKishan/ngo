package com.myfoundation.school.donation.payment;

import com.myfoundation.school.campaign.Campaign;
import com.myfoundation.school.config.StripeConfig;
import com.myfoundation.school.donation.Donation;
import com.myfoundation.school.dto.CheckoutSessionResponse;
import com.stripe.exception.StripeException;
import com.stripe.model.Refund;
import com.stripe.model.checkout.Session;
import com.stripe.param.RefundCreateParams;
import com.stripe.param.checkout.SessionCreateParams;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

/**
 * Stripe Checkout implementation of {@link PaymentProvider}.
 *
 * <p>Holds the gateway-specific logic previously inlined in {@code DonationService}.
 * Status updates are driven by {@code StripeWebhookController}; this provider only
 * creates sessions and issues refunds.</p>
 */
@Component
@Slf4j
@RequiredArgsConstructor
public class StripePaymentProvider implements PaymentProvider {

    private final StripeConfig stripeConfig;

    @Override
    public PaymentProviderType type() {
        return PaymentProviderType.STRIPE;
    }

    @Override
    public CheckoutSessionResponse createCheckout(Donation donation, Campaign campaign) {
        try {
            SessionCreateParams params = SessionCreateParams.builder()
                    .setMode(SessionCreateParams.Mode.PAYMENT)
                    .setSuccessUrl(stripeConfig.getSuccessUrl())
                    .setCancelUrl(stripeConfig.getCancelUrl())
                    .addLineItem(
                            SessionCreateParams.LineItem.builder()
                                    .setPriceData(
                                            SessionCreateParams.LineItem.PriceData.builder()
                                                    .setCurrency(donation.getCurrency())
                                                    .setUnitAmount(donation.getAmount())
                                                    .setProductData(
                                                            SessionCreateParams.LineItem.PriceData.ProductData.builder()
                                                                    .setName("Donation for " + campaign.getTitle())
                                                                    .setDescription(campaign.getShortDescription())
                                                                    .build()
                                                    )
                                                    .build()
                                    )
                                    .setQuantity(1L)
                                    .build()
                    )
                    .putMetadata("donationId", donation.getId())
                    .putMetadata("campaignId", campaign.getId())
                    .build();

            Session session = Session.create(params);

            // Populate both the legacy Stripe column and the provider-agnostic column.
            donation.setStripeSessionId(session.getId());
            donation.setProviderOrderId(session.getId());

            log.info("Stripe checkout session created: {}", session.getId());

            return CheckoutSessionResponse.builder()
                    .provider(type().name())
                    .sessionId(session.getId())
                    .url(session.getUrl())
                    .build();

        } catch (StripeException e) {
            log.error("Failed to create Stripe checkout session: {} (code: {})", e.getMessage(), e.getCode(), e);
            throw new PaymentProviderException("Stripe checkout creation failed", e);
        }
    }

    @Override
    public String refund(Donation donation, String reason) {
        String paymentIntentId = donation.getStripePaymentIntentId() != null
                ? donation.getStripePaymentIntentId()
                : donation.getProviderPaymentId();

        if (paymentIntentId == null || paymentIntentId.isBlank()) {
            throw new PaymentProviderException("No Stripe payment found for this donation");
        }

        try {
            RefundCreateParams params = RefundCreateParams.builder()
                    .setPaymentIntent(paymentIntentId)
                    .build();
            Refund refund = Refund.create(params);
            log.info("Stripe refund created: {} for donation {}", refund.getId(), donation.getId());
            return refund.getId();
        } catch (StripeException e) {
            log.error("Stripe refund failed for donation {}: {} (code: {})",
                    donation.getId(), e.getMessage(), e.getCode(), e);
            throw new PaymentProviderException("Failed to process refund via Stripe: " + e.getMessage(), e);
        }
    }
}
