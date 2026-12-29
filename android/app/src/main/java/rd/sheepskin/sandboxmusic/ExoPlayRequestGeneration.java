package rd.sheepskin.sandboxmusic;

/**
 * Thread-safe reservation at native play/stop admission, before asynchronous URL
 * resolution. Main-thread mutations run under the same short generation lock
 * used by reserve(), so a delayed completion cannot mutate a newer request.
 * Never hold this lock during URL resolution or network/cache work.
 */
final class ExoPlayRequestGeneration {
    private long generation;

    synchronized long reserve() {
        return ++generation;
    }

    synchronized boolean isCurrent(long ticket) {
        return ticket == generation;
    }

    synchronized boolean runIfCurrent(long ticket, Runnable action) {
        if (ticket != generation) return false;
        action.run();
        return true;
    }
}
