import React from 'react';
import { useTranslation } from '../../i18n';

/** Current app guide. Existing settings controls remain the route for configuration. */
export default function GettingStartedGuide() {
  const { t } = useTranslation();
  const sections = [
    { title: 'nav.music', instructions: ['settings.about.guideMusic'] },
    { title: 'nav.podcasts', instructions: ['settings.about.guidePodcasts'] },
    { title: 'nav.audiobooks', instructions: ['settings.about.guideAudiobooks'] },
    { title: 'nowPlaying.title', instructions: ['settings.about.guideAppearance'] },
    { title: 'settings.about.guidePlatformsTitle', instructions: ['settings.about.guideDesktop', 'settings.about.guideMobile', 'settings.about.guideTv'] },
    { title: 'settings.groups.system', instructions: ['settings.about.guideServerVault', 'settings.about.gettingStartedConnect'] },
    { title: 'settings.categories.playback', instructions: ['settings.about.gettingStartedCar'] },
  ];
  return (
    <>
      <h3 className="text-base font-semibold text-[var(--text)]">
        {t('settings.about.gettingStartedTitle')}
      </h3>
      <div className="space-y-1">
        {sections.map((section) => (
          <details key={section.title} className="border-b border-[var(--border)]">
            <summary className="cursor-pointer touch-manipulation min-h-11 py-3 text-sm font-medium text-[var(--text)] focus-visible:outline-2 focus-visible:outline-[var(--accent-focus)]">
              {t(section.title)}
            </summary>
            <ul className="ui-hint ui-hint--desc space-y-2 list-disc pl-4 pb-3">
              {section.instructions.map((key) => <li key={key}>{t(key)}</li>)}
            </ul>
          </details>
        ))}
      </div>
    </>
  );
}
