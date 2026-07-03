package com.myfoundation.school.donation;

import com.myfoundation.school.campaign.Campaign;
import com.myfoundation.school.donation.payment.PaymentProviderType;
import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;

@Entity
@Table(name = "donations")
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Donation {
    
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private String id;
    
    @Column
    private String donorName;
    
    @Column
    private String donorEmail;

    @Column(name = "donor_phone", length = 20)
    private String donorPhone;

    @Column(nullable = false)
    private Long amount;
    
    @Column(nullable = false, length = 3)
    private String currency;
    
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private DonationStatus status;
    
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "campaign_id", nullable = false)
    private Campaign campaign;

    /** Which gateway processed this donation. Defaults to STRIPE for legacy rows. */
    @Enumerated(EnumType.STRING)
    @Column(name = "payment_provider", nullable = false, length = 20)
    @Builder.Default
    private PaymentProviderType paymentProvider = PaymentProviderType.STRIPE;

    /** Provider-agnostic order reference: Stripe checkout session id / Cashfree order id. */
    @Column(name = "provider_order_id")
    private String providerOrderId;

    /** Provider-agnostic payment reference: Stripe payment intent id / Cashfree cf_payment_id. */
    @Column(name = "provider_payment_id")
    private String providerPaymentId;

    /** Provider-agnostic refund reference: Stripe refund id / Cashfree cf_refund_id. */
    @Column(name = "provider_refund_id")
    private String providerRefundId;

    @Column
    private String stripeSessionId;

    @Column
    private String stripePaymentIntentId;

    @Column(name = "refunded_at")
    private Instant refundedAt;

    @Column(name = "refund_reason")
    private String refundReason;

    @Column(name = "stripe_refund_id")
    private String stripeRefundId;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;
    
    @PrePersist
    protected void onCreate() {
        createdAt = Instant.now();
    }
}
