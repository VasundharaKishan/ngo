package com.myfoundation.school.donation;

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
import com.myfoundation.school.exception.BusinessException;
import com.myfoundation.school.registration.RegistrationInfo;
import com.myfoundation.school.registration.RegistrationInfoService;
import com.myfoundation.school.registration.RegistrationStatus;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class DonationServiceTest {

    @Mock
    private DonationRepository donationRepository;

    @Mock
    private CampaignRepository campaignRepository;

    @Mock
    private PaymentProviderResolver paymentProviderResolver;

    @Mock
    private EmailService emailService;

    @Mock
    private AuditLogService auditLogService;

    @Mock
    private RegistrationInfoService registrationInfoService;

    @InjectMocks
    private DonationService donationService;

    private Campaign testCampaign;
    private DonationRequest testRequest;

    @BeforeEach
    void setUp() {
        testCampaign = Campaign.builder()
                .id("campaign-123")
                .title("Build Classroom")
                .slug("build-classroom")
                .shortDescription("Help us build a new classroom")
                .targetAmount(100000L)
                .currency("USD")
                .active(true)
                .build();

        testRequest = DonationRequest.builder()
                .amount(5000L)
                .currency("USD")
                .donorName("John Doe")
                .donorEmail("john@example.com")
                .campaignId("campaign-123")
                .build();
    }

    /** Stubs a PaymentProvider mock of the given type. */
    private PaymentProvider mockProvider(PaymentProviderType type) {
        PaymentProvider provider = mock(PaymentProvider.class);
        lenient().when(provider.type()).thenReturn(type);
        return provider;
    }

    private RegistrationInfo fcraActiveInfo() {
        return RegistrationInfo.builder()
                .status(RegistrationStatus.APPROVED)
                .fcraNumber("FCRA-2026-001")
                .build();
    }

    private RegistrationInfo fcraInactiveInfo() {
        // APPROVED but no FCRA number -> isFcraActive() == false
        return RegistrationInfo.builder()
                .status(RegistrationStatus.APPROVED)
                .fcraNumber(null)
                .build();
    }

    @Test
    void testCreateStripeCheckoutSession_CampaignNotFound() {
        when(campaignRepository.findById("campaign-123")).thenReturn(Optional.empty());

        RuntimeException exception = assertThrows(RuntimeException.class, () -> {
            donationService.createStripeCheckoutSession(testRequest);
        });

        assertTrue(exception.getMessage().contains("Campaign not found"));
        verify(donationRepository, never()).save(any());
    }

    @Test
    void testCreateStripeCheckoutSession_InactiveCampaign() {
        testCampaign.setActive(false);
        when(campaignRepository.findById("campaign-123")).thenReturn(Optional.of(testCampaign));

        RuntimeException exception = assertThrows(RuntimeException.class, () -> {
            donationService.createStripeCheckoutSession(testRequest);
        });

        assertTrue(exception.getMessage().contains("not accepting donations"));
        verify(donationRepository, never()).save(any());
    }

    @Test
    void testMarkDonationSuccessFromStripe() {
        Donation donation = Donation.builder()
                .id("donation-123")
                .amount(5000L)
                .currency("USD")
                .status(DonationStatus.PENDING)
                .campaign(testCampaign)
                .build();

        when(donationRepository.findByIdForUpdate("donation-123")).thenReturn(Optional.of(donation));
        when(donationRepository.save(any(Donation.class))).thenReturn(donation);

        donationService.markDonationSuccessFromStripe("donation-123", "pi_123");

        verify(donationRepository).save(argThat(d ->
            d.getStatus() == DonationStatus.SUCCESS &&
            "pi_123".equals(d.getStripePaymentIntentId())
        ));
    }

    @Test
    void testMarkDonationFailed() {
        Donation donation = Donation.builder()
                .id("donation-123")
                .amount(5000L)
                .currency("USD")
                .status(DonationStatus.PENDING)
                .campaign(testCampaign)
                .build();

        when(donationRepository.findByIdForUpdate("donation-123")).thenReturn(Optional.of(donation));
        when(donationRepository.save(any(Donation.class))).thenReturn(donation);

        donationService.markDonationFailed("donation-123");

        verify(donationRepository).save(argThat(d -> d.getStatus() == DonationStatus.FAILED));
    }

    // ------------------------------------------------------------------
    // Per-currency minimum amounts
    // ------------------------------------------------------------------

    @Test
    void createCheckout_InrBelowMinimum_Rejected() {
        testRequest.setCurrency("INR");
        testRequest.setAmount(4999L);
        PaymentProvider provider = mockProvider(PaymentProviderType.CASHFREE);
        when(paymentProviderResolver.resolve("INR")).thenReturn(provider);
        when(campaignRepository.findById("campaign-123")).thenReturn(Optional.of(testCampaign));

        BusinessException ex = assertThrows(BusinessException.class,
                () -> donationService.createCheckout(testRequest));

        assertTrue(ex.getMessage().contains("Minimum donation amount is 50.00 INR"));
        verify(donationRepository, never()).save(any());
        verify(provider, never()).createCheckout(any(), any());
    }

    @Test
    void createCheckout_InrAtMinimum_ReachesProvider() {
        testRequest.setCurrency("INR");
        testRequest.setAmount(5000L);
        PaymentProvider provider = mockProvider(PaymentProviderType.CASHFREE);
        when(paymentProviderResolver.resolve("INR")).thenReturn(provider);
        when(campaignRepository.findById("campaign-123")).thenReturn(Optional.of(testCampaign));
        when(donationRepository.save(any(Donation.class))).thenAnswer(inv -> {
            Donation d = inv.getArgument(0);
            if (d.getId() == null) {
                d.setId("donation-inr-1");
            }
            return d;
        });
        CheckoutSessionResponse expected = CheckoutSessionResponse.builder()
                .provider("CASHFREE")
                .sessionId("donation-inr-1")
                .paymentSessionId("session_abc")
                .build();
        when(provider.createCheckout(any(Donation.class), eq(testCampaign))).thenReturn(expected);

        CheckoutSessionResponse response = donationService.createCheckout(testRequest);

        assertSame(expected, response);
        verify(provider).createCheckout(argThat(d ->
                d.getAmount() == 5000L
                        && "inr".equals(d.getCurrency())
                        && d.getStatus() == DonationStatus.PENDING
                        && d.getPaymentProvider() == PaymentProviderType.CASHFREE
        ), eq(testCampaign));
    }

    // ------------------------------------------------------------------
    // FCRA gate for non-INR currencies
    // ------------------------------------------------------------------

    @Test
    void createCheckout_UsdRejectedWhenFcraNotActive() {
        PaymentProvider provider = mockProvider(PaymentProviderType.STRIPE);
        when(paymentProviderResolver.resolve("USD")).thenReturn(provider);
        when(campaignRepository.findById("campaign-123")).thenReturn(Optional.of(testCampaign));
        when(registrationInfoService.getCurrent()).thenReturn(fcraInactiveInfo());

        BusinessException ex = assertThrows(BusinessException.class,
                () -> donationService.createCheckout(testRequest));

        assertTrue(ex.getMessage().contains("INR only"));
        verify(donationRepository, never()).save(any());
        verify(provider, never()).createCheckout(any(), any());
    }

    @Test
    void createCheckout_UsdAcceptedWhenFcraActive() {
        PaymentProvider provider = mockProvider(PaymentProviderType.STRIPE);
        when(paymentProviderResolver.resolve("USD")).thenReturn(provider);
        when(campaignRepository.findById("campaign-123")).thenReturn(Optional.of(testCampaign));
        when(registrationInfoService.getCurrent()).thenReturn(fcraActiveInfo());
        when(donationRepository.save(any(Donation.class))).thenAnswer(inv -> {
            Donation d = inv.getArgument(0);
            if (d.getId() == null) {
                d.setId("donation-usd-1");
            }
            return d;
        });
        CheckoutSessionResponse expected = CheckoutSessionResponse.builder()
                .provider("STRIPE")
                .sessionId("cs_123")
                .url("https://checkout.stripe.com/cs_123")
                .build();
        when(provider.createCheckout(any(Donation.class), eq(testCampaign))).thenReturn(expected);

        CheckoutSessionResponse response = donationService.createCheckout(testRequest);

        assertSame(expected, response);
        verify(provider).createCheckout(any(Donation.class), eq(testCampaign));
    }

    @Test
    void createCheckout_UsdAcceptedWhenForeignGateDisabled() {
        // Entity registered outside India (e.g. Irish charity): gate off, FCRA irrelevant.
        RegistrationInfo ungated = RegistrationInfo.builder()
                .status(RegistrationStatus.UNREGISTERED)
                .fcraNumber(null)
                .foreignDonationsGated(false)
                .build();
        PaymentProvider provider = mockProvider(PaymentProviderType.STRIPE);
        when(paymentProviderResolver.resolve("USD")).thenReturn(provider);
        when(campaignRepository.findById("campaign-123")).thenReturn(Optional.of(testCampaign));
        when(registrationInfoService.getCurrent()).thenReturn(ungated);
        when(donationRepository.save(any(Donation.class))).thenAnswer(inv -> {
            Donation d = inv.getArgument(0);
            if (d.getId() == null) {
                d.setId("donation-usd-2");
            }
            return d;
        });
        CheckoutSessionResponse expected = CheckoutSessionResponse.builder()
                .provider("STRIPE")
                .sessionId("cs_456")
                .url("https://checkout.stripe.com/cs_456")
                .build();
        when(provider.createCheckout(any(Donation.class), eq(testCampaign))).thenReturn(expected);

        CheckoutSessionResponse response = donationService.createCheckout(testRequest);

        assertSame(expected, response);
        verify(provider).createCheckout(any(Donation.class), eq(testCampaign));
    }

    // ------------------------------------------------------------------
    // Provider resolution delegation
    // ------------------------------------------------------------------

    @Test
    void createCheckout_DelegatesToResolverWithRequestCurrency() {
        testRequest.setCurrency("INR");
        PaymentProvider provider = mockProvider(PaymentProviderType.CASHFREE);
        when(paymentProviderResolver.resolve("INR")).thenReturn(provider);
        when(campaignRepository.findById("campaign-123")).thenReturn(Optional.of(testCampaign));
        when(donationRepository.save(any(Donation.class))).thenAnswer(inv -> inv.getArgument(0));
        when(provider.createCheckout(any(), any()))
                .thenReturn(CheckoutSessionResponse.builder().provider("CASHFREE").build());

        donationService.createCheckout(testRequest);

        verify(paymentProviderResolver).resolve("INR");
        verify(paymentProviderResolver, never()).byType(any());
    }

    // ------------------------------------------------------------------
    // markDonationSuccess idempotency
    // ------------------------------------------------------------------

    @Test
    void markDonationSuccess_AlreadySuccessWithPaymentId_SkipsEntirely() {
        Donation donation = Donation.builder()
                .id("donation-123")
                .amount(5000L)
                .currency("inr")
                .donorEmail("john@example.com")
                .status(DonationStatus.SUCCESS)
                .providerPaymentId("cf_pay_existing")
                .campaign(testCampaign)
                .build();
        when(donationRepository.findByIdForUpdate("donation-123")).thenReturn(Optional.of(donation));

        donationService.markDonationSuccess("donation-123", "cf_pay_new");

        verify(donationRepository, never()).save(any());
        verifyNoInteractions(emailService);
        assertEquals("cf_pay_existing", donation.getProviderPaymentId());
    }

    @Test
    void markDonationSuccess_AlreadySuccessWithoutPaymentId_BackfillsWithoutEmails() {
        Donation donation = Donation.builder()
                .id("donation-123")
                .amount(5000L)
                .currency("inr")
                .donorEmail("john@example.com")
                .status(DonationStatus.SUCCESS)
                .providerPaymentId(null)
                .campaign(testCampaign)
                .build();
        when(donationRepository.findByIdForUpdate("donation-123")).thenReturn(Optional.of(donation));
        when(donationRepository.save(any(Donation.class))).thenReturn(donation);

        donationService.markDonationSuccess("donation-123", "cf_pay_123");

        verify(donationRepository, times(1)).save(argThat(d ->
                d.getStatus() == DonationStatus.SUCCESS
                        && "cf_pay_123".equals(d.getProviderPaymentId())
        ));
        verifyNoInteractions(emailService);
    }

    // ------------------------------------------------------------------
    // Provider failure wrapping
    // ------------------------------------------------------------------

    @Test
    void createCheckout_ProviderFailure_WrappedAsBusinessException() {
        testRequest.setCurrency("INR");
        PaymentProvider provider = mockProvider(PaymentProviderType.CASHFREE);
        when(paymentProviderResolver.resolve("INR")).thenReturn(provider);
        when(campaignRepository.findById("campaign-123")).thenReturn(Optional.of(testCampaign));
        when(donationRepository.save(any(Donation.class))).thenAnswer(inv -> inv.getArgument(0));
        when(provider.createCheckout(any(), any()))
                .thenThrow(new PaymentProviderException("Cashfree is down"));

        BusinessException ex = assertThrows(BusinessException.class,
                () -> donationService.createCheckout(testRequest));

        assertTrue(ex.getMessage().contains("Failed to create checkout session"));
        assertInstanceOf(PaymentProviderException.class, ex.getCause());
    }
}
