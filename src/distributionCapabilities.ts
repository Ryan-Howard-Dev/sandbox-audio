/** Build-time distribution capability; default targets retain their existing features. */
export const isFdroidDistribution = import.meta.env.VITE_SANDBOX_FDROID === 'true';
