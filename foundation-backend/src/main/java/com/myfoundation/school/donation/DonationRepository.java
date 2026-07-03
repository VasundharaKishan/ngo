package com.myfoundation.school.donation;

import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

@Repository
public interface DonationRepository extends JpaRepository<Donation, String>, JpaSpecificationExecutor<Donation> {
    
    List<Donation> findByCampaignId(String campaignId);

    /** Count all donations (any status) for a campaign — used as a pre-delete guard. */
    long countByCampaignId(String campaignId);

    /**
     * Load all donations with their campaign eagerly fetched in a single JOIN query.
     * Use this in place of {@link #findAll()} wherever {@link #toDonationResponse} is called
     * in a loop, to prevent the N+1 SELECT pattern caused by the LAZY campaign association.
     */
    @Query("SELECT d FROM Donation d JOIN FETCH d.campaign ORDER BY d.createdAt DESC")
    List<Donation> findAllWithCampaign();
    
    List<Donation> findByDonorEmailIgnoreCase(String donorEmail);

    /**
     * Load a donation with a row lock for status transitions.
     *
     * <p>Webhook handlers do read → status check → write; two concurrent
     * deliveries of the same payment (e.g. Stripe's {@code checkout.session.completed}
     * and {@code async_payment_succeeded}) would both see PENDING and both send
     * acknowledgement emails. The pessimistic lock serialises them so the second
     * transaction sees the final status and skips.</p>
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT d FROM Donation d WHERE d.id = :id")
    Optional<Donation> findByIdForUpdate(@Param("id") String id);

    Optional<Donation> findByStripeSessionId(String stripeSessionId);

    Optional<Donation> findByStripePaymentIntentId(String stripePaymentIntentId);
    
    /**
     * Calculate the total amount raised for a campaign from successful donations only.
     * Returns 0 if no successful donations exist.
     */
    @Query("SELECT COALESCE(SUM(d.amount), 0L) FROM Donation d WHERE d.campaign.id = :campaignId AND d.status = 'SUCCESS'")
    Long sumSuccessfulDonationsByCampaignId(@Param("campaignId") String campaignId);

    /** Sum of all successful donations (total raised). */
    @Query("SELECT COALESCE(SUM(d.amount), 0L) FROM Donation d WHERE d.status = 'SUCCESS'")
    Long sumAllSuccessfulDonations();

    /** Count of all successful donations. */
    @Query("SELECT COUNT(d) FROM Donation d WHERE d.status = 'SUCCESS'")
    Long countSuccessfulDonations();

    /** Count of distinct donor emails in successful donations. */
    @Query("SELECT COUNT(DISTINCT d.donorEmail) FROM Donation d WHERE d.status = 'SUCCESS' AND d.donorEmail IS NOT NULL")
    Long countDistinctDonors();

    /** Sum of successful donations created after a given instant. */
    @Query("SELECT COALESCE(SUM(d.amount), 0L) FROM Donation d WHERE d.status = 'SUCCESS' AND d.createdAt >= :since")
    Long sumSuccessfulDonationsSince(@Param("since") Instant since);

    /** Count of successful donations created after a given instant. */
    @Query("SELECT COUNT(d) FROM Donation d WHERE d.status = 'SUCCESS' AND d.createdAt >= :since")
    Long countSuccessfulDonationsSince(@Param("since") Instant since);

    /** Last N donations (any status), eager-fetching campaign. */
    @Query("SELECT d FROM Donation d JOIN FETCH d.campaign ORDER BY d.createdAt DESC")
    List<Donation> findRecentDonations(Pageable pageable);

    /** Top campaigns by amount raised — returns [campaignId, campaignTitle, totalRaised, donationCount]. */
    @Query("SELECT d.campaign.id, d.campaign.title, COALESCE(SUM(d.amount), 0L), COUNT(d) " +
           "FROM Donation d WHERE d.status = 'SUCCESS' " +
           "GROUP BY d.campaign.id, d.campaign.title ORDER BY SUM(d.amount) DESC")
    List<Object[]> findTopCampaignsByAmountRaised(Pageable pageable);

    /**
     * Batch-fetch donation sums for multiple campaigns in a single query.
     * Returns a list of [campaignId, totalAmount] pairs for campaigns that have at least one successful donation.
     * Campaigns with no successful donations will NOT appear in the result; callers should default missing IDs to 0.
     *
     * Use this instead of calling {@link #sumSuccessfulDonationsByCampaignId} in a loop to avoid N+1 queries.
     */
    @Query("SELECT d.campaign.id, COALESCE(SUM(d.amount), 0L) FROM Donation d " +
           "WHERE d.campaign.id IN :campaignIds AND d.status = 'SUCCESS' " +
           "GROUP BY d.campaign.id")
    List<Object[]> sumSuccessfulDonationsByCampaignIds(@Param("campaignIds") List<String> campaignIds);

}

