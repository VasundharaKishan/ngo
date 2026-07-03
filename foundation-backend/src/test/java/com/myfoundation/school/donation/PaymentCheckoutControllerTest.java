package com.myfoundation.school.donation;

import com.myfoundation.school.donation.payment.PaymentProviderType;
import com.myfoundation.school.dto.CheckoutSessionResponse;
import com.myfoundation.school.dto.DonationRequest;
import com.myfoundation.school.dto.DonationResponse;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class PaymentCheckoutControllerTest {

    @Mock
    private DonationService donationService;

    @Mock
    private ReceiptTokenService receiptTokenService;

    @InjectMocks
    private PaymentCheckoutController controller;

    @Test
    void createCheckout_DelegatesToDonationService() {
        DonationRequest request = DonationRequest.builder()
                .amount(5000L)
                .currency("INR")
                .donorName("John Doe")
                .donorEmail("john@example.com")
                .campaignId("campaign-123")
                .build();
        CheckoutSessionResponse expected = CheckoutSessionResponse.builder()
                .provider("CASHFREE")
                .sessionId("don-1")
                .paymentSessionId("session_abc")
                .build();
        when(donationService.createCheckout(request)).thenReturn(expected);

        ResponseEntity<CheckoutSessionResponse> response = controller.createCheckout(request);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertSame(expected, response.getBody());
        verify(donationService).createCheckout(request);
    }

    @Test
    void verify_SuccessfulDonation_AttachesReceiptToken() {
        DonationResponse donationResponse = DonationResponse.builder()
                .id("don-1")
                .status(DonationStatus.SUCCESS)
                .amount(5000L)
                .currency("inr")
                .build();
        when(donationService.verifyDonation(PaymentProviderType.CASHFREE, "don-1"))
                .thenReturn(donationResponse);
        when(receiptTokenService.generateToken("don-1")).thenReturn("receipt-token-xyz");

        ResponseEntity<DonationResponse> response = controller.verify("cashfree", "don-1");

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals("receipt-token-xyz", response.getBody().getReceiptToken());
        verify(receiptTokenService).generateToken("don-1");
    }

    @Test
    void verify_PendingDonation_DoesNotAttachReceiptToken() {
        DonationResponse donationResponse = DonationResponse.builder()
                .id("don-2")
                .status(DonationStatus.PENDING)
                .build();
        when(donationService.verifyDonation(PaymentProviderType.STRIPE, "cs_123"))
                .thenReturn(donationResponse);

        ResponseEntity<DonationResponse> response = controller.verify("stripe", "cs_123");

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertNull(response.getBody().getReceiptToken());
        verifyNoInteractions(receiptTokenService);
    }

    @Test
    void verify_FailedDonation_DoesNotAttachReceiptToken() {
        DonationResponse donationResponse = DonationResponse.builder()
                .id("don-3")
                .status(DonationStatus.FAILED)
                .build();
        when(donationService.verifyDonation(PaymentProviderType.CASHFREE, "don-3"))
                .thenReturn(donationResponse);

        ResponseEntity<DonationResponse> response = controller.verify("cashfree", "don-3");

        assertNull(response.getBody().getReceiptToken());
        verifyNoInteractions(receiptTokenService);
    }

    @Test
    void verify_SuccessWithNullId_DoesNotAttachReceiptToken() {
        DonationResponse donationResponse = DonationResponse.builder()
                .id(null)
                .status(DonationStatus.SUCCESS)
                .build();
        when(donationService.verifyDonation(PaymentProviderType.CASHFREE, "don-4"))
                .thenReturn(donationResponse);

        ResponseEntity<DonationResponse> response = controller.verify("cashfree", "don-4");

        assertNull(response.getBody().getReceiptToken());
        verifyNoInteractions(receiptTokenService);
    }
}
