package rd.sheepskin.sandboxmusic;

import org.junit.Test;
import static org.junit.Assert.*;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.*;

public class NativeReplayGainContractTest {
    @Test public void authoritativeZeroDiffersFromLegacyPlaceholder() {
        assertEquals(-4f, ExoReplayGainUtil.computePlaybackGainDb(0.0), 0f);
        assertEquals(-4f, ExoReplayGainUtil.computePlaybackGainDb(null), 0f);
        assertEquals(0f, ExoReplayGainUtil.computePlaybackGainDb(-5.0, 0.0), 0f);
        assertEquals(1f, ExoReplayGainUtil.linearGainFromNullableDb(0.0, 0.0), 0.00001f);
        assertEquals(-7.5f, ExoReplayGainUtil.computePlaybackGainDb(0.0, -7.5), 0f);
    }

    @Test public void lateGainRequiresCurrentIdentityAndToken() {
        assertTrue(ExoReplayGainUtil.isCurrentResolvedGainUpdate("env:a", "new", "a", "new"));
        assertFalse(ExoReplayGainUtil.isCurrentResolvedGainUpdate("env:b", "new", "a", "new"));
        assertFalse(ExoReplayGainUtil.isCurrentResolvedGainUpdate("env:a", "new", "a", "old"));
        assertFalse(ExoReplayGainUtil.isCurrentResolvedGainUpdate("env:a", null, "a", "old"));
    }

    @Test public void pendingEnqueueSurvivesResetExactlyOnce() {
        ExoQueueEpochAdmission admission = new ExoQueueEpochAdmission();
        List<String> queue = new ArrayList<>(Arrays.asList("old"));
        int[] calls = {0, 0};
        long ticket = admission.begin("new", true);
        admission.submit("new", () -> { calls[0]++; queue.add("next"); }, () -> calls[1]++);
        assertEquals(Arrays.asList("old"), queue);
        queue.clear();
        queue.add("current");
        admission.commit(ticket);
        admission.commit(ticket);
        assertEquals(Arrays.asList("current", "next"), queue);
        assertArrayEquals(new int[]{1, 0}, calls);
    }

    @Test public void supersessionAndStopRejectPendingRequests() {
        ExoQueueEpochAdmission admission = new ExoQueueEpochAdmission();
        int[] calls = {0, 0};
        long old = admission.begin("old", true);
        admission.submit("old", () -> calls[0]++, () -> calls[1]++);
        long next = admission.begin("new", true);
        admission.submit("new", () -> calls[0]++, () -> calls[1]++);
        admission.commit(old);
        admission.invalidate();
        admission.commit(next);
        assertArrayEquals(new int[]{0, 2}, calls);
    }

    @Test public void pendingBacklogHasHardCapacity() {
        ExoQueueEpochAdmission admission = new ExoQueueEpochAdmission();
        int[] calls = {0, 0};
        long ticket = admission.begin("bounded", true);
        for (int i = 0; i < 65; i++) admission.submit("bounded", () -> calls[0]++, () -> calls[1]++);
        assertArrayEquals(new int[]{0, 1}, calls);
        admission.commit(ticket);
        assertArrayEquals(new int[]{64, 1}, calls);
    }

    @Test(timeout = 3000) public void delayedResolverCannotOverwriteNewDirectPlay() throws Exception {
        ExoPlayRequestGeneration generation = new ExoPlayRequestGeneration();
        List<String> events = new ArrayList<>();
        ExecutorService executor = Executors.newSingleThreadExecutor();
        CountDownLatch started = new CountDownLatch(1), release = new CountDownLatch(1);
        long old = generation.reserve();
        try {
            Future<Boolean> delayed = executor.submit(() -> {
                started.countDown();
                release.await();
                return generation.runIfCurrent(old, () -> events.add("old"));
            });
            assertTrue(started.await(1, TimeUnit.SECONDS));
            long current = generation.reserve();
            assertTrue(generation.runIfCurrent(current, () -> events.add("new")));
            release.countDown();
            assertFalse(delayed.get(1, TimeUnit.SECONDS));
            assertEquals(Arrays.asList("new"), events);
        } finally {
            release.countDown();
            executor.shutdownNow();
        }
    }

    @Test(timeout = 3000) public void delayedResolverCannotReviveStoppedPlayback() throws Exception {
        ExoPlayRequestGeneration generation = new ExoPlayRequestGeneration();
        List<String> events = new ArrayList<>();
        ExecutorService executor = Executors.newSingleThreadExecutor();
        CountDownLatch started = new CountDownLatch(1), release = new CountDownLatch(1);
        long old = generation.reserve();
        try {
            Future<Boolean> delayed = executor.submit(() -> {
                started.countDown();
                release.await();
                return generation.runIfCurrent(old, () -> events.add("old"));
            });
            assertTrue(started.await(1, TimeUnit.SECONDS));
            long stop = generation.reserve();
            assertTrue(generation.runIfCurrent(stop, () -> events.add("stop")));
            release.countDown();
            assertFalse(delayed.get(1, TimeUnit.SECONDS));
            assertEquals(Arrays.asList("stop"), events);
        } finally {
            release.countDown();
            executor.shutdownNow();
        }
    }
}
