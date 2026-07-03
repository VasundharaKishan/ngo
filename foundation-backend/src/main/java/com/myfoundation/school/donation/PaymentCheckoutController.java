package com.myfoundation.school.donation;

import com.myfoundation.school.donation.payment.PaymentProviderType;
import com.myfoundation.school.dto.CheckoutSessionResponse;
import com.myfoundation.school.dto.DonationRequest;
import com.myfoundation.school.dto.DonationResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * Provider-agnostic donation checkout endpoints.
 *
 * <p>{@code POST /api/donations/checkout} routes the donation to Stripe or Cashfree
 * based on currency and runtime configuration (see {@code PaymentProviderResolver}),
 * and returns a response tagged with the chosen provider so the frontend knows
 * whether to redirect (Stripe) or open the Cashfree JS SDK.</p>
 */
@RestController
@RequestMapping("/api/donations")
@RequiredArgsConstructor
@Slf4j
@Tag(name = "Donations", description = "Provider-agnostic donation checkout")
public class PaymentCheckoutController {

    private final DonationService donationService;
    private final ReceiptTokenService receiptTokenService;

    @Operation(summary = "Create a donation checkout (auto-routed to Stripe or Cashfree)")
    @PostMapping("/checkout")
    public ResponseEntity<CheckoutSessionResponse> createCheckout(@Valid @RequestBody DonationRequest request) {
        log.info("POST /api/donations/checkout - campaign: {}, currency: {}",
                request.getCampaignId(), request.getCurrency());
        return ResponseEntity.ok(donationService.createCheckout(request));
    }

    @Operation(summary = "Verify a donation by provider + order reference")
    @GetMapping("/checkout/verify")
    public ResponseEntity<DonationResponse> verify(
            @RequestParam String provider,
            @RequestParam String reference) {
        log.info("GET /api/donations/checkout/verify - provider: {}, reference: {}", provider, reference);

        PaymentProviderType type;
        try {
            type = PaymentProviderType.fromString(provider);
        } catch (IllegalArgumentException e) {
            // Public endpoint: an unknown provider string is a bad request, not a 500.
            throw new com.myfoundation.school.exception.BusinessException("Unknown payment provider: " + provider);
        }
        DonationResponse response = donationService.verifyDonation(type, reference);

        if (response.getId() != null && response.getStatus() == DonationStatus.SUCCESS) {
            response.setReceiptToken(receiptTokenService.generateToken(response.getId()));
        }
        return ResponseEntity.ok(response);
    }
}
