package com.myfoundation.school.webhook;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class StripeEventRecordServiceTest {

    @Mock
    private StripeEventRecordRepository repository;

    @InjectMocks
    private StripeEventRecordService service;

    @Test
    void nullOrBlankEventId_ReturnsFalse_WithoutRepositoryAccess() {
        assertFalse(service.isReplayAndRecord(null));
        assertFalse(service.isReplayAndRecord(""));
        assertFalse(service.isReplayAndRecord("   "));
        verifyNoInteractions(repository);
    }

    @Test
    void firstDelivery_RecordsAndReturnsFalse() {
        when(repository.existsByEventId("evt_1")).thenReturn(false);

        assertFalse(service.isReplayAndRecord("evt_1"));

        verify(repository).saveAndFlush(argThat(r ->
                "evt_1".equals(r.getEventId()) && r.getReceivedAt() != null));
        verify(repository).deleteByReceivedAtBefore(any(Instant.class));
    }

    @Test
    void alreadySeenEventId_ReturnsTrue_WithoutSaving() {
        when(repository.existsByEventId("evt_2")).thenReturn(true);

        assertTrue(service.isReplayAndRecord("evt_2"));

        verify(repository, never()).saveAndFlush(any());
    }

    @Test
    void concurrentDuplicateInsert_ReturnsTrue() {
        when(repository.existsByEventId("evt_3")).thenReturn(false);
        when(repository.saveAndFlush(any(StripeEventRecord.class)))
                .thenThrow(new DataIntegrityViolationException("duplicate key"));

        assertTrue(service.isReplayAndRecord("evt_3"));
    }

    @Test
    void cleanupFailure_DoesNotPropagate() {
        when(repository.existsByEventId("evt_4")).thenReturn(false);
        doThrow(new RuntimeException("db timeout"))
                .when(repository).deleteByReceivedAtBefore(any(Instant.class));

        assertFalse(assertDoesNotThrow(() -> service.isReplayAndRecord("evt_4")));

        verify(repository).saveAndFlush(any(StripeEventRecord.class));
    }
}
