package com.myfoundation.school.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Checkout details returned to the frontend after creating a payment session/order")
public class CheckoutSessionResponse {

    @Schema(description = "Which gateway was selected", example = "CASHFREE")
    private String provider;

    @Schema(description = "Gateway order reference — Stripe checkout session id or Cashfree order id")
    private String sessionId;

    @Schema(description = "Hosted checkout URL to redirect to (Stripe). Null for Cashfree.")
    private String url;

    @Schema(description = "Cashfree payment_session_id for the @cashfree/cashfree-js SDK. Null for Stripe.")
    private String paymentSessionId;

    @Schema(description = "Cashfree SDK environment: 'sandbox' or 'production'. Null for Stripe.")
    private String mode;
}
