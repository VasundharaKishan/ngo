package com.myfoundation.school.emailoutbox;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;

public interface EmailOutboxRepository extends JpaRepository<EmailOutbox, Long> {

    /** Due retries, oldest first, bounded by the caller's page size. */
    List<EmailOutbox> findByStatusAndNextAttemptAtBeforeOrderByNextAttemptAtAsc(
            EmailOutbox.Status status, Instant cutoff, Pageable pageable);
}
