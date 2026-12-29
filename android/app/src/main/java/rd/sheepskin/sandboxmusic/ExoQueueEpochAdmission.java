package rd.sheepskin.sandboxmusic;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * Main-thread-only queue lifecycle. A tagged enqueue for an in-progress transition is
 * deferred until the new queue is committed, rather than being added to the old
 * player queue and then erased by clearMediaItems(). Every deferred callback is
 * admitted or rejected once; supersession, stop and timeout invalidate old tickets.
 */
final class ExoQueueEpochAdmission {
    private static final int MAX_PENDING = 64;

    private static final class Pending {
        final Runnable admit;
        final Runnable reject;

        Pending(Runnable admit, Runnable reject) {
            this.admit = admit;
            this.reject = reject;
        }
    }

    private final List<Pending> pending = new ArrayList<>();
    private String activeEpoch;
    private String pendingEpoch;
    private boolean transitioning;
    private long ticket;

    String activeEpoch() {
        return transitioning ? null : activeEpoch;
    }

    long begin(String requestedEpoch, boolean reset) {
        String next = requestedEpoch != null ? requestedEpoch : (reset ? null : activeEpoch);
        List<Pending> rejected = new ArrayList<>();
        if (transitioning && (reset || !Objects.equals(pendingEpoch, next))) {
            rejected.addAll(pending);
            pending.clear();
        }
        pendingEpoch = next;
        transitioning = true;
        long nextTicket = ++ticket;
        rejectAll(rejected);
        return nextTicket;
    }

    boolean canCommit(long expectedTicket) {
        return transitioning && ticket == expectedTicket;
    }

    void submit(String expectedEpoch, Runnable admit, Runnable reject) {
        if (expectedEpoch != null && expectedEpoch.isEmpty()) {
            reject.run();
            return;
        }
        if (transitioning) {
            if (!Objects.equals(expectedEpoch, pendingEpoch) || pending.size() >= MAX_PENDING) {
                reject.run();
                return;
            }
            pending.add(new Pending(admit, reject));
            return;
        }
        if (expectedEpoch != null && !Objects.equals(expectedEpoch, activeEpoch)) {
            reject.run();
            return;
        }
        admit.run();
    }

    void commit(long expectedTicket) {
        if (!canCommit(expectedTicket)) return;
        List<Pending> ready = new ArrayList<>(pending);
        pending.clear();
        activeEpoch = pendingEpoch;
        pendingEpoch = null;
        transitioning = false;
        for (Pending entry : ready) {
            // A re-entrant callback may start a newer transition. Never admit the old tail.
            if (ticket != expectedTicket || transitioning) entry.reject.run();
            else entry.admit.run();
        }
    }

    void abort(long expectedTicket) {
        if (canCommit(expectedTicket)) invalidate();
    }

    void invalidate() {
        List<Pending> rejected = new ArrayList<>(pending);
        pending.clear();
        activeEpoch = null;
        pendingEpoch = null;
        transitioning = false;
        ticket++;
        rejectAll(rejected);
    }

    private static void rejectAll(List<Pending> rejected) {
        for (Pending entry : rejected) entry.reject.run();
    }
}
