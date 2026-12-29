package rd.sheepskin.sandboxmusic;

import androidx.annotation.Nullable;

/** Mirrors src/replayGainPlayback.ts — EBU R128 proxy at playback time. */
final class ExoReplayGainUtil {

    /** Applied when track metadata has no ReplayGain tag (0 dB placeholder). */
    static final float FALLBACK_LUFS_GAIN_DB = -4f;

    private ExoReplayGainUtil() {}

    static float computePlaybackGainDb(@Nullable Double replayGainDb) {
        if (replayGainDb != null && replayGainDb != 0.0) {
            return replayGainDb.floatValue();
        }
        return FALLBACK_LUFS_GAIN_DB;
    }

    /** Resolved values carry provenance: finite zero is unity, not a missing tag. */
    static float computePlaybackGainDb(@Nullable Double legacyDb, @Nullable Double resolvedDb) {
        if (resolvedDb != null && Double.isFinite(resolvedDb)) {
            return resolvedDb.floatValue();
        }
        return computePlaybackGainDb(legacyDb);
    }

    static boolean isCurrentResolvedGainUpdate(@Nullable String currentMediaId, @Nullable String currentToken, @Nullable String expectedEnvelopeId, @Nullable String expectedToken) {
        return expectedEnvelopeId != null && !expectedEnvelopeId.trim().isEmpty()
            && expectedToken != null && !expectedToken.trim().isEmpty()
            && ("env:" + expectedEnvelopeId.trim()).equals(currentMediaId)
            && expectedToken.equals(currentToken);
    }

    // Untagged legacy callers preserve their previous behaviour. A tagged enqueue
    // must belong to the currently active native queue, including after stop/reset.
    static boolean isCurrentQueueEpoch(@Nullable String active, @Nullable String expected) {
        return expected == null || (!expected.isEmpty() && expected.equals(active));
    }

    static boolean isCurrentPlayRequest(@Nullable String active, @Nullable String expected) {
        return expected == null || (!expected.isEmpty() && expected.equals(active));
    }

    static float linearGainFromDb(float replayGainDb) {
        float linear = (float) Math.pow(10.0, replayGainDb / 20.0);
        return Math.max(0.05f, Math.min(4f, linear));
    }

    static float linearGainFromNullableDb(@Nullable Double legacyDb, @Nullable Double resolvedDb) {
        return linearGainFromDb(computePlaybackGainDb(legacyDb, resolvedDb));
    }

    static float linearGainFromNullableDb(@Nullable Double replayGainDb) {
        return linearGainFromDb(computePlaybackGainDb(replayGainDb));
    }
}
