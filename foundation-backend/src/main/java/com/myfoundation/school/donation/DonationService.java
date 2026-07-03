package com.myfoundation.school.donation;

import com.myfoundation.school.audit.AuditAction;
import com.myfoundation.school.audit.AuditLogService;
import com.myfoundation.school.auth.EmailService;
import com.myfoundation.school.campaign.Campaign;
import com.myfoundation.school.campaign.CampaignRepository;
import com.myfoundation.school.donation.payment.PaymentProvider;
import com.myfoundation.school.donation.payment.PaymentProviderException;
import com.myfoundation.school.donation.payment.PaymentProviderResolver;
import com.myfoundation.school.donation.payment.PaymentProviderType;
import com.myfoundation.school.dto.CheckoutSessionResponse;
import com.myfoundation.school.dto.DonationRequest;
import com.myfoundation.school.dto.DonationResponse;
import com.myfoundation.school.dto.DonationPageResponse;
import com.myfoundation.school.exception.BusinessException;
import com.myfoundation.school.exception.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;

/**
 * Service layer for donation processing and Stripe payment integration.
 * 
 * This service handles:
 * - Creating Stripe Checkout Sessions for donation payments
 * - Processing Stripe webhook events (payment success, failure, expiration)
 * - Managing donation lifecycle (PENDING → COMPLETED/FAILED)
 * - Retrieving and filtering donations with pagination
 * - Donation statistics and reporting
 * 
 * <p><strong>Payment Flow:</strong></p>
 * <ol>
 *   <li>Create donation record with PENDING status</li>
 *   <li>Create Stripe Checkout Session with donation metadata</li>
 *   <li>User completes payment on Stripe-hosted page</li>
 *   <li>Stripe sends webhook event (success/failure)</li>
 *   <li>Update donation status to COMPLETED or FAILED</li>
 * </ol>
 * 
 * <p><strong>Webhook Events Handled:</strong></p>
 * <ul>
 *   <li>{@code checkout.session.completed} - Payment succeeded</li>
 *   <li>{@code checkout.session.expired} - Session expired without payment</li>
 *   <li>{@code checkout.session.async_payment_failed} - Payment failed</li>
 * </ul>
 * 
 * @author Foundation Team
 * @version 1.0
 * @since 1.0
 * @see <a href="https://stripe.com/docs/payments/checkout">Stripe Checkout Documentation</a>
 */
@Service
@Slf4j
@RequiredArgsConstructor
public class DonationService {
    
    private final DonationRepository donationRepository;
    private final CampaignRepository campaignRepository;
    private final PaymentProviderResolver paymentProviderResolver;
    private final EmailService emailService;
    private final AuditLogService auditLogService;
    private final com.myfoundation.school.registration.RegistrationInfoService registrationInfoService;
    private final ReceiptTokenService receiptTokenService;

    /** Public origin used to build absolute links in donor emails. */
    @org.springframework.beans.factory.annotation.Value("${app.frontend.url:http://localhost:5173}")
    private String publicBaseUrl;
    
    /**
     * Minimum donation amounts by currency (aligned with Stripe minimums)
     * Amounts are in cents/paise
     */
    private static final Map<String, Long> MINIMUM_AMOUNTS = Map.of(
        "usd", 100L,  // $1.00
        "eur", 100L,  // €1.00
        "gbp", 100L,  // £1.00
        "inr", 5000L, // ₹50.00
        "cad", 100L,  // $1.00 CAD
        "aud", 100L   // $1.00 AUD
    );
    
    /**
     * Create a Stripe Checkout Session for processing a donation.
     * 
     * <p>This method performs the following steps:</p>
     * <ol>
     *   <li>Validates that the campaign exists and is active</li>
     *   <li>Creates a donation record with PENDING status</li>
     *   <li>Creates a Stripe Checkout Session with donation details</li>
     *   <li>Updates donation record with Stripe session ID</li>
     *   <li>Returns session URL for redirect</li>
     * </ol>
     * 
     * <p><strong>Business Rules:</strong></p>
     * <ul>
     *   <li>Campaign must exist and be active</li>
     *   <li>Donation amount must be positive (validated by Stripe)</li>
     *   <li>Currency must be supported by Stripe (usd, eur, gbp, inr, etc.)</li>
     *   <li>Donor name and email are required</li>
     * </ul>
     * 
     * <p><strong>Stripe Metadata:</strong></p>
     * The Checkout Session includes metadata with donationId and campaignId,
     * which are used by webhook handlers to update donation status.
     * 
     * @param request Donation request containing campaign ID, amount, currency, donor info
     * @return CheckoutSessionResponse with Stripe session ID and redirect URL
     * @throws RuntimeException if campaign not found or inactive
     * @throws RuntimeException if Stripe API call fails
     */
    /**
     * Create a checkout session, routing to the appropriate gateway based on the
     * donation currency and the runtime provider configuration.
     *
     * @see PaymentProviderResolver
     */
    @Transactional
    public CheckoutSessionResponse createCheckout(DonationRequest request) {
        PaymentProvider provider = paymentProviderResolver.resolve(request.getCurrency());
        log.info("Routing donation (currency={}) to provider {}", request.getCurrency(), provider.type());
        return createWithProvider(request, provider);
    }

    /**
     * Create a checkout session explicitly via Stripe, regardless of routing config.
     * Retained for backward compatibility with the {@code /api/donations/stripe/create} endpoint.
     */
    @Transactional
    public CheckoutSessionResponse createStripeCheckoutSession(DonationRequest request) {
        return createWithProvider(request, paymentProviderResolver.byType(PaymentProviderType.STRIPE));
    }

    /**
     * Shared checkout flow: validate, persist a PENDING donation, then delegate the
     * gateway-specific session/order creation to the resolved {@link PaymentProvider}.
     */
    private CheckoutSessionResponse createWithProvider(DonationRequest request, PaymentProvider provider) {
        // Validate before any provider interaction so bad requests fail fast and cheaply.
        Campaign campaign = validateCampaignAndAmount(request);

        log.info("Creating {} checkout for campaign: {}, amount: {}",
                provider.type(), request.getCampaignId(), request.getAmount());

        Donation donation = Donation.builder()
                .amount(request.getAmount())
                .currency(request.getCurrency().toLowerCase())
                .donorName(request.getDonorName())
                .donorEmail(request.getDonorEmail())
                .donorPhone(request.getDonorPhone())
                .status(DonationStatus.PENDING)
                .campaign(campaign)
                .paymentProvider(provider.type())
                .build();

        donation = donationRepository.save(donation);
        log.info("Created donation with id: {} (provider={})", donation.getId(), provider.type());

        try {
            CheckoutSessionResponse response = provider.createCheckout(donation, campaign);

            // The gateway order/session is already live at this point — an external
            // side-effect that cannot be rolled back. If persisting the provider
            // references fails (e.g. a transient DB error) we must NOT let the
            // @Transactional rollback silently discard the donation row while the
            // gateway order persists. We log a CRITICAL alert for manual
            // reconciliation and still return the checkout details so the donor can
            // complete payment; the webhook will associate it on success.
            try {
                donationRepository.save(donation);
            } catch (Exception dbEx) {
                log.error("CRITICAL: Failed to persist provider references (order '{}') for donation '{}'. " +
                          "Manual DB reconciliation required. The {} order is live and the donor may complete payment.",
                          donation.getProviderOrderId(), donation.getId(), provider.type(), dbEx);
            }

            return response;

        } catch (PaymentProviderException e) {
            log.error("Failed to create {} checkout for donation {}: {}",
                    provider.type(), donation.getId(), e.getMessage(), e);
            throw new BusinessException("Failed to create checkout session. Please try again.", e);
        }
    }

    /** Validate that the campaign exists, is active, and the amount meets the per-currency minimum. */
    private Campaign validateCampaignAndAmount(DonationRequest request) {
        Campaign campaign = campaignRepository.findById(request.getCampaignId())
                .orElseThrow(() -> new ResourceNotFoundException("Campaign", request.getCampaignId()));

        if (!campaign.getActive()) {
            throw new BusinessException("This campaign is not accepting donations at this time. Please choose another campaign.");
        }

        String currencyLower = request.getCurrency().toLowerCase();

        // Foreign-currency gate: an India-registered trust may not accept foreign-currency
        // donations without FCRA registration; entities in other jurisdictions can disable
        // the gate in admin (registration_info.foreign_donations_gated). Enforced
        // server-side because the API is public — hiding currencies in the UI alone is
        // not a defence.
        if (!"inr".equals(currencyLower) && !registrationInfoService.getCurrent().isForeignCurrencyEnabled()) {
            throw new BusinessException(
                "We can currently accept donations in INR only. " +
                "International donations will open once our FCRA registration is complete.");
        }
        Long minimumAmount = MINIMUM_AMOUNTS.getOrDefault(currencyLower, 100L); // Default $1.00

        if (request.getAmount() < minimumAmount) {
            String formattedMin = String.format("%.2f", minimumAmount / 100.0);
            throw new BusinessException(
                String.format("Minimum donation amount is %s %s", formattedMin, request.getCurrency().toUpperCase())
            );
        }

        return campaign;
    }
    
    @Transactional
    public void markDonationSuccessFromStripe(String donationId, String paymentIntentId) {
        log.info("[Webhook] Attempting to mark donation {} as SUCCESS with paymentIntent: {}", donationId, paymentIntentId);

        // Row lock: serialise concurrent webhook deliveries for the same donation
        // so the idempotency check below can't race (double emails / double writes).
        Donation donation = donationRepository.findByIdForUpdate(donationId)
                .orElseThrow(() -> new ResourceNotFoundException("Donation", donationId));

        // Idempotency check: if already SUCCESS, skip update (duplicate webhook)
        if (donation.getStatus() == DonationStatus.SUCCESS) {
            log.info("[Webhook] Donation {} already marked as SUCCESS - idempotent webhook, skipping", donationId);
            return;
        }
        
        donation.setStripePaymentIntentId(paymentIntentId);
        applySuccess(donation, paymentIntentId);
    }

    /**
     * Mark a donation as SUCCESS from any provider's webhook (provider-agnostic).
     * Used by Cashfree; the order id equals the donation id.
     */
    @Transactional
    public void markDonationSuccess(String donationId, String providerPaymentId) {
        log.info("[Webhook] Attempting to mark donation {} as SUCCESS with providerPaymentId: {}", donationId, providerPaymentId);

        Donation donation = donationRepository.findByIdForUpdate(donationId)
                .orElseThrow(() -> new ResourceNotFoundException("Donation", donationId));

        if (donation.getStatus() == DonationStatus.SUCCESS) {
            // The verify-endpoint path can confirm success before the webhook
            // arrives, without a payment reference. Backfill it from the webhook
            // so the record stays reconcilable, but skip everything else.
            if (donation.getProviderPaymentId() == null && providerPaymentId != null) {
                donation.setProviderPaymentId(providerPaymentId);
                donationRepository.save(donation);
                log.info("[Webhook] Donation {} already SUCCESS - backfilled providerPaymentId", donationId);
            } else {
                log.info("[Webhook] Donation {} already marked as SUCCESS - idempotent webhook, skipping", donationId);
            }
            return;
        }

        applySuccess(donation, providerPaymentId);
    }

    /** Shared success transition: set status + payment reference, persist, then send emails. */
    private void applySuccess(Donation donation, String providerPaymentId) {
        log.info("[Webhook] Updating donation {} from {} to SUCCESS", donation.getId(), donation.getStatus());
        donation.setStatus(DonationStatus.SUCCESS);
        if (providerPaymentId != null) {
            donation.setProviderPaymentId(providerPaymentId);
        }
        donationRepository.save(donation);

        log.info("[Webhook] Donation {} successfully marked as SUCCESS. Campaign totals will be derived from this donation.", donation.getId());

        sendDonationSuccessEmails(donation);
    }

    /** Send donor acknowledgement + admin notification emails (best-effort; failures never affect status). */
    private void sendDonationSuccessEmails(Donation donation) {
        String donationId = donation.getId();
        if (donation.getDonorEmail() != null && !donation.getDonorEmail().trim().isEmpty()) {
            try {
                String campaignTitle = donation.getCampaign() != null ? donation.getCampaign().getTitle() : "General Donation";
                String donationDate = donation.getCreatedAt()
                    .atZone(java.time.ZoneId.of("UTC"))
                    .format(DateTimeFormatter.ofPattern("MMMM dd, yyyy 'at' hh:mm a z"));

                log.debug("[Webhook] Sending donation acknowledgement email for donation: {}", donationId);
                emailService.sendDonationAcknowledgement(
                    donation.getDonorEmail(),
                    donation.getDonorName() != null ? donation.getDonorName() : "Anonymous Donor",
                    donation.getAmount(),
                    donation.getCurrency(),
                    campaignTitle,
                    donation.getId(),
                    donationDate,
                    buildReceiptUrl(donation.getId())
                );

                log.info("[Webhook] Sending donation notification to admin");
                emailService.sendDonationNotificationToAdmin(
                    donation.getDonorName() != null ? donation.getDonorName() : "Anonymous Donor",
                    donation.getDonorEmail(),
                    donation.getAmount(),
                    donation.getCurrency(),
                    campaignTitle,
                    donation.getId(),
                    donationDate
                );

                log.info("[Webhook] Donation emails sent successfully for donation {}", donationId);
            } catch (Exception e) {
                log.error("[Webhook] Failed to send donation emails for donation {}, but donation was still successful", donationId, e);
                // Don't throw - email failure shouldn't affect donation status
            }
        } else {
            log.info("[Webhook] Donor email not provided for donation {} - skipping email notifications", donationId);
        }
    }

    /**
     * Absolute, tokenized receipt-download link for donor emails.
     * Best-effort: a failure here must never block the acknowledgement email.
     */
    private String buildReceiptUrl(String donationId) {
        try {
            String token = receiptTokenService.generateToken(donationId);
            String base = publicBaseUrl != null && publicBaseUrl.endsWith("/")
                    ? publicBaseUrl.substring(0, publicBaseUrl.length() - 1)
                    : publicBaseUrl;
            return base + "/api/donations/" + donationId + "/receipt?token="
                    + java.net.URLEncoder.encode(token, java.nio.charset.StandardCharsets.UTF_8);
        } catch (Exception e) {
            log.warn("Could not build receipt URL for donation {}: {}", donationId, e.getMessage());
            return null;
        }
    }

    @Transactional
    public void markDonationFailed(String donationId) {
        log.info("[Webhook] Attempting to mark donation {} as FAILED", donationId);

        Donation donation = donationRepository.findByIdForUpdate(donationId)
                .orElseThrow(() -> new ResourceNotFoundException("Donation", donationId));

        // Idempotency check: if already SUCCESS, don't change it (payment succeeded)
        if (donation.getStatus() == DonationStatus.SUCCESS) {
            log.warn("[Webhook] Donation {} already marked as SUCCESS - cannot mark as FAILED, skipping", donationId);
            return;
        }
        
        // Idempotency check: if already FAILED, skip update (duplicate webhook)
        if (donation.getStatus() == DonationStatus.FAILED) {
            log.info("[Webhook] Donation {} already marked as FAILED - idempotent webhook, skipping", donationId);
            return;
        }
        
        log.info("[Webhook] Updating donation {} from {} to FAILED", donationId, donation.getStatus());
        donation.setStatus(DonationStatus.FAILED);
        donationRepository.save(donation);
        
        log.info("[Webhook] Donation {} successfully marked as FAILED", donationId);
    }
    
    @Transactional(readOnly = true)
    public List<DonationResponse> getAllDonations() {
        log.info("Fetching all donations");
        return donationRepository.findAllWithCampaign().stream()
                .map(this::toDonationResponse)
                .collect(Collectors.toList());
    }
    
    @Transactional(readOnly = true)
    public DonationPageResponse getDonationsPaginated(
            String searchQuery, 
            DonationStatus status, 
            Pageable pageable) {
        log.info("Fetching donations with pagination - query: {}, status: {}, page: {}, size: {}", 
                searchQuery, status, pageable.getPageNumber(), pageable.getPageSize());
        
        Specification<Donation> spec = DonationSpecification.filterDonations(searchQuery, status);
        Page<Donation> donationPage = donationRepository.findAll(spec, pageable);
        
        List<DonationResponse> items = donationPage.getContent().stream()
                .map(this::toDonationResponse)
                .collect(Collectors.toList());
        
        return DonationPageResponse.builder()
                .items(items)
                .page(donationPage.getNumber())
                .size(donationPage.getSize())
                .totalItems(donationPage.getTotalElements())
                .totalPages(donationPage.getTotalPages())
                .build();
    }
    
    /**
     * Verify a donation by its provider order reference.
     *
     * <p>For Stripe this is the checkout session id; for Cashfree the order id
     * (which equals the donation id). If the donation is still PENDING, the
     * provider is queried for the authoritative status so the success page is
     * accurate even before the webhook arrives.</p>
     */
    @Transactional
    public DonationResponse verifyDonation(PaymentProviderType providerType, String reference) {
        log.info("Verifying {} donation for reference: {}", providerType, reference);

        Donation donation = (providerType == PaymentProviderType.STRIPE
                ? donationRepository.findByStripeSessionId(reference)
                : donationRepository.findById(reference))
                .orElseThrow(() -> new ResourceNotFoundException("Donation", "reference:" + reference));

        // If still pending, ask the gateway directly rather than waiting on the webhook.
        if (donation.getStatus() == DonationStatus.PENDING) {
            final Donation pending = donation;
            try {
                paymentProviderResolver.byType(pending.getPaymentProvider())
                        .fetchRemoteStatus(pending)
                        .ifPresent(remote -> {
                            if (remote == DonationStatus.SUCCESS) {
                                markDonationSuccess(pending.getId(), pending.getProviderPaymentId());
                            } else if (remote == DonationStatus.FAILED) {
                                markDonationFailed(pending.getId());
                            }
                        });
            } catch (Exception e) {
                log.warn("Could not refresh remote status for donation {}: {}", pending.getId(), e.getMessage());
            }
            // Reload to reflect any status change applied above.
            donation = donationRepository.findById(pending.getId()).orElse(pending);
        }

        // Public endpoint: the order reference is the only credential presented,
        // so never echo donor contact details back (IDOR — a leaked/guessed
        // reference must not disclose the donor's email).
        DonationResponse response = toDonationResponse(donation);
        response.setDonorEmail(null);
        return response;
    }

    /**
     * Verify a donation by Stripe session ID (backward-compatible wrapper).
     */
    @Transactional
    public DonationResponse verifyDonationBySessionId(String sessionId) {
        return verifyDonation(PaymentProviderType.STRIPE, sessionId);
    }

    /**
     * Refund a donation via its original payment provider and update the record.
     *
     * @param donationId    the donation ID to refund
     * @param reason        optional reason for the refund
     * @param adminUsername the admin who initiated the refund
     * @return the updated Donation entity
     * @throws ResourceNotFoundException if donation not found
     * @throws BusinessException         if donation cannot be refunded or the gateway call fails
     */
    @Transactional
    public Donation refundDonation(String donationId, String reason, String adminUsername) {
        log.info("Initiating refund for donation {} by admin {}", donationId, adminUsername);

        Donation donation = donationRepository.findById(donationId)
                .orElseThrow(() -> new ResourceNotFoundException("Donation", donationId));

        if (donation.getStatus() != DonationStatus.SUCCESS) {
            throw new BusinessException("Only successful donations can be refunded");
        }

        PaymentProvider provider = paymentProviderResolver.byType(donation.getPaymentProvider());

        try {
            String refundId = provider.refund(donation, reason);

            donation.setStatus(DonationStatus.REFUNDED);
            donation.setRefundedAt(Instant.now());
            donation.setRefundReason(reason);
            donation.setProviderRefundId(refundId);
            if (donation.getPaymentProvider() == PaymentProviderType.STRIPE) {
                donation.setStripeRefundId(refundId);
            }
            donation = donationRepository.save(donation);

            log.info("Donation {} refunded successfully via {}. Refund ID: {}",
                    donationId, provider.type(), refundId);

            sendRefundEmail(donation);

            auditLogService.log(
                    AuditAction.DONATION_REFUNDED,
                    "Donation",
                    donationId,
                    adminUsername,
                    "Refunded donation of " + donation.getAmount() + " " + donation.getCurrency()
                            + " via " + provider.type()
                            + (reason != null ? ". Reason: " + reason : "")
            );

            return donation;

        } catch (PaymentProviderException e) {
            log.error("Refund failed for donation {} via {}: {}", donationId, provider.type(), e.getMessage(), e);
            throw new BusinessException(e.getMessage(), e);
        }
    }

    /** Send a refund notification email to the donor (best-effort). */
    private void sendRefundEmail(Donation donation) {
        if (donation.getDonorEmail() == null || donation.getDonorEmail().trim().isEmpty()) {
            return;
        }
        try {
            String campaignTitle = donation.getCampaign() != null
                    ? donation.getCampaign().getTitle() : "General Donation";
            emailService.sendRefundNotificationEmail(
                    donation.getDonorEmail(),
                    donation.getDonorName() != null ? donation.getDonorName() : "Donor",
                    donation.getAmount(),
                    donation.getCurrency(),
                    campaignTitle,
                    donation.getId()
            );
        } catch (Exception e) {
            log.error("Failed to send refund notification email for donation {}, but refund was still processed",
                    donation.getId(), e);
        }
    }

    /**
     * Mark a donation as refunded from a Cashfree REFUND_STATUS webhook.
     * The Cashfree order id equals the donation id.
     */
    @Transactional
    public void markDonationRefundedById(String donationId, String refundId, String source) {
        log.info("[Webhook] Processing {} refund for donation: {}", source, donationId);

        Optional<Donation> optDonation = donationRepository.findById(donationId);
        if (optDonation.isEmpty()) {
            log.warn("[Webhook] No donation found for id: {} - cannot mark as refunded", donationId);
            return;
        }

        Donation donation = optDonation.get();

        if (donation.getStatus() == DonationStatus.REFUNDED) {
            log.info("[Webhook] Donation {} already REFUNDED - idempotent webhook, skipping", donationId);
            return;
        }
        if (donation.getStatus() != DonationStatus.SUCCESS) {
            log.warn("[Webhook] Donation {} has status {} - expected SUCCESS for refund, skipping",
                    donationId, donation.getStatus());
            return;
        }

        donation.setStatus(DonationStatus.REFUNDED);
        donation.setRefundedAt(Instant.now());
        donation.setProviderRefundId(refundId);
        donation.setRefundReason("Refunded via " + source);
        donationRepository.save(donation);

        log.info("[Webhook] Donation {} successfully marked as REFUNDED", donationId);

        sendRefundEmail(donation);

        auditLogService.log(
                AuditAction.DONATION_REFUNDED,
                "Donation",
                donationId,
                "cashfree-webhook",
                "Refunded via " + source + ". Refund ID: " + refundId
        );
    }

    /**
     * Mark a donation as refunded from a Stripe webhook event (e.g. charge.refunded).
     * Used when a refund is initiated directly from the Stripe dashboard.
     */
    @Transactional
    public void markDonationRefundedFromWebhook(String paymentIntentId, String stripeRefundId) {
        log.info("[Webhook] Processing refund for paymentIntent: {}", paymentIntentId);

        Optional<Donation> optDonation = donationRepository.findByStripePaymentIntentId(paymentIntentId);
        if (optDonation.isEmpty()) {
            log.warn("[Webhook] No donation found for paymentIntent: {} - cannot mark as refunded", paymentIntentId);
            return;
        }

        Donation donation = optDonation.get();

        if (donation.getStatus() == DonationStatus.REFUNDED) {
            log.info("[Webhook] Donation {} already marked as REFUNDED - idempotent webhook, skipping", donation.getId());
            return;
        }

        if (donation.getStatus() != DonationStatus.SUCCESS) {
            log.warn("[Webhook] Donation {} has status {} - expected SUCCESS for refund, skipping",
                    donation.getId(), donation.getStatus());
            return;
        }

        donation.setStatus(DonationStatus.REFUNDED);
        donation.setRefundedAt(Instant.now());
        donation.setStripeRefundId(stripeRefundId);
        donation.setProviderRefundId(stripeRefundId);
        donation.setRefundReason("Refunded via Stripe Dashboard");
        donationRepository.save(donation);

        log.info("[Webhook] Donation {} successfully marked as REFUNDED", donation.getId());

        // Send refund notification email to donor
        if (donation.getDonorEmail() != null && !donation.getDonorEmail().trim().isEmpty()) {
            try {
                String campaignTitle = donation.getCampaign() != null
                        ? donation.getCampaign().getTitle() : "General Donation";
                emailService.sendRefundNotificationEmail(
                        donation.getDonorEmail(),
                        donation.getDonorName() != null ? donation.getDonorName() : "Donor",
                        donation.getAmount(),
                        donation.getCurrency(),
                        campaignTitle,
                        donation.getId()
                );
            } catch (Exception e) {
                log.error("[Webhook] Failed to send refund notification email for donation {}",
                        donation.getId(), e);
            }
        }

        auditLogService.log(
                AuditAction.DONATION_REFUNDED,
                "Donation",
                donation.getId(),
                "stripe-webhook",
                "Refunded via Stripe Dashboard. Stripe refund ID: " + stripeRefundId
        );
    }

    private DonationResponse toDonationResponse(Donation donation) {
        Campaign campaign = donation.getCampaign();
        
        return DonationResponse.builder()
                .id(donation.getId())
                .donorName(donation.getDonorName())
                .donorEmail(donation.getDonorEmail())
                .amount(donation.getAmount())
                .currency(donation.getCurrency())
                .status(donation.getStatus())
                .campaignId(campaign != null ? campaign.getId() : null)
                .campaignTitle(campaign != null ? campaign.getTitle() : "Unknown Campaign")
                .createdAt(donation.getCreatedAt())
                .build();
    }
}
