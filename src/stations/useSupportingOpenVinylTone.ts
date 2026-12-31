import { useEffect, useState } from 'react';
import { readOpenVinylTone, type OpenVinylTone } from '../openVinylAppearance';

export type SupportingOpenVinylTone = OpenVinylTone;

/** Presentation-only gate; no migrations, theme writes, or audio changes. */
export function readSupportingOpenVinylTone(): SupportingOpenVinylTone {
  return readOpenVinylTone();
}

export function useSupportingOpenVinylTone(): SupportingOpenVinylTone {
  const [tone, setTone] = useState(readSupportingOpenVinylTone);
  useEffect(() => {
    const sync = () => setTone(readSupportingOpenVinylTone());
    window.addEventListener('sandbox-theme-change', sync);
    window.addEventListener('storage', sync);
    sync();
    return () => {
      window.removeEventListener('sandbox-theme-change', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return tone;
}
