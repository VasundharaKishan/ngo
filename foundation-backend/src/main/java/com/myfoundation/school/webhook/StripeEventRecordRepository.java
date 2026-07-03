package com.myfoundation.school.webhook;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.transaction.annotation.Transactional;

public interface StripeEventRecordRepository extends JpaRepository<StripeEventRecord, String> {
    boolean existsByEventId(String eventId);

    // Transactional here because the service intentionally has no
    // class-level transaction (see StripeEventRecordService).
    @Transactional
    void deleteByReceivedAtBefore(java.time.Instant cutoff);

    @Transactional
    void deleteByEventId(String eventId);
}
