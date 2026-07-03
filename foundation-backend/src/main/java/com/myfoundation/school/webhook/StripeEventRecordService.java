package com.myfoundation.school.webhook;

import java.time.Instant;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;

/**
 * Persistent webhook replay guard, keyed by (namespaced) event id.
 *
 * <p>Dedupe is enforced by the {@code UNIQUE} constraint on
 * {@code stripe_event_records.event_id}: we insert first and treat a
 * constraint violation as "another delivery got there first". A plain
 * exists-then-save check would race under concurrent duplicate deliveries
 * (two instances, or gateway retries in flight simultaneously).</p>
 *
 * <p>Deliberately NOT {@code @Transactional} at this level — each repository
 * call runs in its own short transaction, so catching the constraint
 * violation here doesn't poison an outer transaction.</p>
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class StripeEventRecordService {

    private static final long TTL_SECONDS = 48 * 60 * 60;

    private final StripeEventRecordRepository repository;

    /**
     * Records the event id and reports whether it was already seen.
     *
     * @return {@code true} if this event id was processed before (replay)
     */
    public boolean isReplayAndRecord(String eventId) {
        if (eventId == null || eventId.isBlank()) {
            return false;
        }
        if (repository.existsByEventId(eventId)) {
            return true;
        }
        StripeEventRecord record = new StripeEventRecord();
        record.setEventId(eventId);
        record.setReceivedAt(Instant.now());
        try {
            repository.saveAndFlush(record);
        } catch (DataIntegrityViolationException e) {
            // Concurrent duplicate delivery won the insert — treat as replay.
            log.warn("Concurrent duplicate webhook delivery detected for event {}", eventId);
            return true;
        }

        cleanupOld();
        return false;
    }

    /**
     * Un-record an event so a gateway retry can reprocess it. Used when
     * processing failed AFTER the event id was recorded — otherwise the
     * replay guard would swallow the retry and the update would be lost.
     */
    public void forget(String eventId) {
        if (eventId == null || eventId.isBlank()) {
            return;
        }
        try {
            repository.deleteByEventId(eventId);
        } catch (Exception e) {
            log.warn("Failed to forget webhook event record {}: {}", eventId, e.getMessage());
        }
    }

    private void cleanupOld() {
        try {
            Instant cutoff = Instant.now().minusSeconds(TTL_SECONDS);
            repository.deleteByReceivedAtBefore(cutoff);
        } catch (Exception e) {
            // Housekeeping only — never fail webhook processing over it.
            log.warn("Failed to clean up old webhook event records: {}", e.getMessage());
        }
    }
}
