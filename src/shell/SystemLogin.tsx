/**
 * Profile chooser shown before the shell mounts.
 *
 * Lifted out of sandboxLayer3 (R-011). It is a whole component with its own state that happened
 * to live in the shell file; it takes three props, touches nothing else, and is the last piece
 * above the shell body that can move without unpicking component state.
 */

import '../components/OnboardingOpenVinyl.css';
import React, { useState } from 'react';
import { User } from 'lucide-react';
import type { useProfile } from '../sandboxLayer1';
import { useTranslation } from '../i18n';
import { useSupportingOpenVinylTone } from '../stations/useSupportingOpenVinylTone';

export default function SystemLogin({
  profiles,
  onEnter,
  onSelect,
}: {
  profiles: ReturnType<typeof useProfile>['profiles'];
  onEnter: (name: string) => void;
  onSelect: (id: string) => void;
}) {
  const [name, setName] = useState('');
  const [saveError, setSaveError] = useState(false);
  const { t } = useTranslation();
  const openVinylTone = useSupportingOpenVinylTone();

  const attemptProfileEntry = (action: () => void): void => {
    setSaveError(false);
    try {
      action();
    } catch {
      setSaveError(true);
    }
  };

  return (
    <div className="onboarding-root profile-entry-root" data-ov-onboarding-tone={openVinylTone}>
      <main className="profile-entry-shell" aria-labelledby="profile-entry-heading">
        <header className="profile-entry-header">
          <p className="onboarding-brand">Sandbox Audio</p>
          <h1 id="profile-entry-heading" className="onboarding-headline">{t('onboarding.steps.name')}</h1>
          <p className="onboarding-body-text">{t('onboarding.name.title')}</p>
        </header>
        <form
          className="profile-entry-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) {
              attemptProfileEntry(() => onEnter(name.trim()));
            }
          }}
        >
          <label className="profile-entry-label" htmlFor="profile-entry-name">{t('onboarding.name.placeholder')}</label>
          <input
            id="profile-entry-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('login.placeholder')}
            className="onboarding-input"
          />
          <button
            type="submit"
            disabled={!name.trim()}
            className="onboarding-btn onboarding-btn--primary profile-entry-continue touch-manipulation"
          >
            {t('serverSetup.continue')}
          </button>
        </form>
        {saveError && (
          <p role="alert" className="onboarding-hint">
            {t('onboarding.finish.saveFailed')}
          </p>
        )}
        {profiles.length > 0 && (
          <ul className="profile-entry-existing music-scrollbar" aria-label={t('settings.profile')}>
            {profiles.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => attemptProfileEntry(() => onSelect(p.id))}
                  className="profile-entry-existing-button touch-manipulation"
                >
                  <User className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span className="profile-entry-name">{p.displayName}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
