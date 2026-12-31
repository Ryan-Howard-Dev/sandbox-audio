import React, { useEffect, useRef } from 'react';
import '../styles/TVOpenVinyl.css';
import { Home, HardDrive, Settings, Sliders, Compass, Podcast, BookOpen } from 'lucide-react';
import { detectTVPlatform } from '../tvDetection';

export type TVStationId = 'home' | 'discover' | 'locker' | 'podcasts' | 'audiobooks' | 'dj' | 'settings';

/** Open nav rail on D-pad Left only from the left edge of a row or control strip. */
export function shouldOpenNavOnArrowLeft(el: HTMLElement | null): boolean {
  if (!el) return true;
  if (el.closest('#tv-drawer-panel')) return false;
  const dialog = el.closest('[role="dialog"]');
  if (dialog && !dialog.closest('#tv-drawer-panel')) return false;

  // A D-pad Left on the seek slider or another value editor belongs to that
  // control, not the station drawer (the TV seek range sits outside the
  // playback button strip). Keep the native caret/value action uncancelled.
  if (el.isContentEditable || el.closest(
    'input, textarea, select, [role="slider"], [role="spinbutton"], [role="textbox"], [role="combobox"]',
  )) return false;

  const card = el.closest<HTMLElement>('[data-tv-card]');
  if (card) {
    const cards = card.parentElement?.querySelectorAll('[data-tv-card]');
    if (cards && cards.length > 0 && cards[0] !== card) return false;
    return true;
  }

  const controls = el.closest('.tv-playback-controls');
  if (controls) {
    const focusables = controls.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input[type="range"]',
    );
    return focusables.length > 0 && focusables[0] === el;
  }

  return true;
}

interface TVNavigationProps {
  activeStation: TVStationId;
  isOpen: boolean;
  onSelectStation: (station: TVStationId) => void;
  onToggleOpen: (open: boolean) => void;
  discoverEnabled?: boolean;
  podcastsEnabled?: boolean;
  audiobooksEnabled?: boolean;
}

const ALL_STATIONS = [
  { id: 'home' as const, label: 'Home', icon: Home },
  { id: 'discover' as const, label: 'Discover', subtitle: 'Feed · Explore · Playlists', icon: Compass },
  { id: 'locker' as const, label: 'Local Library', icon: HardDrive },
  { id: 'podcasts' as const, label: 'Podcasts', icon: Podcast },
  { id: 'audiobooks' as const, label: 'Audiobooks', icon: BookOpen },
  { id: 'dj' as const, label: 'DJ Console', icon: Sliders },
  { id: 'settings' as const, label: 'Settings', icon: Settings },
];

export function useIsTVMode(): boolean {
  const [isTV, setIsTV] = React.useState(false);
  useEffect(() => {
    setIsTV(detectTVPlatform());
  }, []);
  return isTV;
}

export default function TVNavigation({
  activeStation,
  isOpen,
  onSelectStation,
  onToggleOpen,
  discoverEnabled = true,
  podcastsEnabled = false,
  audiobooksEnabled = false,
}: TVNavigationProps) {
  const stations = ALL_STATIONS.filter((station) => {
    if (station.id === 'discover') return discoverEnabled;
    if (station.id === 'podcasts') return podcastsEnabled;
    if (station.id === 'audiobooks') return audiobooksEnabled;
    return true;
  });

  const isAndroidTV = detectTVPlatform();
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      const previous = previousFocusRef.current;
      previousFocusRef.current = null;
      if (panelRef.current?.contains(document.activeElement) || document.activeElement === document.body) {
        if (previous?.isConnected) previous.focus();
        else {
          // The selected station may have unmounted the previous focus owner.
          const first = panelRef.current?.closest('.shell-root--tv')?.querySelector<HTMLElement>(
            '.tv-home [data-tv-card], .tv-now-playing-pill, .tv-primary-play:not(:disabled), main button:not(:disabled)',
          );
          first?.focus();
        }
      }
      return;
    }
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const activeBtn =
      panelRef.current?.querySelector<HTMLButtonElement>(
        `button[data-tv-station="${activeStation}"]`,
      ) ?? panelRef.current?.querySelector<HTMLButtonElement>('nav button');
    activeBtn?.focus();
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const key = e.key;
      const code = e.keyCode;
      const active = document.activeElement as HTMLElement | null;
      if (isOpen && key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey && panelRef.current?.contains(active)) {
        const targets = Array.from<HTMLButtonElement>(panelRef.current.querySelectorAll<HTMLButtonElement>('button[data-tv-station]:not(:disabled)'));
        if (!targets.length) return;
        const focusedIndex = targets.indexOf(active as HTMLButtonElement);
        if (focusedIndex < 0) return;
        e.preventDefault();
        targets[(focusedIndex + (e.shiftKey ? -1 : 1) + targets.length) % targets.length]?.focus();
        return;
      }
      if (key === 'ArrowLeft' || code === 37) {
        if (!isOpen && shouldOpenNavOnArrowLeft(active)) {
          e.preventDefault();
          onToggleOpen(true);
        }
      } else if ((key === 'ArrowRight' || code === 39) && isOpen) {
        e.preventDefault();
        onToggleOpen(false);
      } else if (isOpen && (key === 'ArrowUp' || code === 38 || key === 'ArrowDown' || code === 40)) {
        e.preventDefault();
        const targets = Array.from<HTMLButtonElement>(panelRef.current?.querySelectorAll<HTMLButtonElement>('button[data-tv-station]') ?? []);
        if (!targets.length) return;
        const focusedIndex = targets.indexOf(active as HTMLButtonElement);
        const offset = key === 'ArrowUp' || code === 38 ? -1 : 1;
        // A direction moves focus only. Confirming with Enter/OK selects the station;
        // the shell's onSelectStation closes the drawer on selection.
        targets[(Math.max(0, focusedIndex) + offset + targets.length) % targets.length]?.focus();
      } else if (isOpen && (key === 'Enter' || code === 13)) {
        const button = active?.closest<HTMLButtonElement>('button[data-tv-station]');
        if (button && panelRef.current?.contains(button)) {
          e.preventDefault();
          button.click();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onToggleOpen]);

  const drawerTransformClass = isOpen
    ? 'translate-x-0'
    : isAndroidTV
      ? '-translate-x-full opacity-0 pointer-events-none'
      : '-translate-x-full';

  return (
    <>
      <div
        id="tv-drawer-panel"
        ref={panelRef}
        aria-hidden={!isOpen}
        inert={!isOpen}
        className={`fixed top-0 left-0 bottom-0 w-80 bg-[#02050B] z-50 transform transition-all duration-300 flex flex-col justify-between p-8 border-r border-[#C2410C]/10 ${drawerTransformClass} text-text-primary shadow-2xl`}
      >
        <div className="flex flex-col gap-8 mt-12">
          <div>
            <h2 className="font-display font-black text-2xl uppercase tracking-wider text-text-heading">
              Sandbox
            </h2>
            <p className="text-[10px] text-gray-500 font-mono tracking-widest mt-1">
              {isAndroidTV ? '• TV ENGINE' : '• REMOTE NAV'}
            </p>
          </div>

          <nav aria-label="TV stations" className="flex flex-col gap-3">
            {stations.map((s) => {
              const Icon = s.icon;
              const isActive = s.id === activeStation;
              return (
                <button
                  key={s.id}
                  type="button"
                  data-tv-station={s.id}
                  tabIndex={isOpen ? 0 : -1}
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => {
                    onSelectStation(s.id);
                    onToggleOpen(false);
                  }}
                  className={`flex items-center gap-4 py-3 px-4 rounded-xl text-left cursor-pointer transition-all duration-200 outline-none border focus:border-[#C2410C] focus:ring-2 focus:ring-[#C2410C]/35 ${
                    isActive
                      ? 'bg-orange-950/25 border-[#C2410C] text-text-heading font-bold shadow-[0_0_15px_rgba(194,65,12,0.2)]'
                      : 'bg-transparent border-transparent text-gray-400 hover:text-text-primary hover:bg-white/5 hover:border-[#C2410C]/40'
                  }`}
                >
                  <Icon
                    className={`w-5 h-5 shrink-0 ${isActive ? 'text-[#C2410C]' : 'text-gray-400'}`}
                  />
                  <span className="min-w-0">
                    <span className="text-sm font-medium tracking-wide block">{s.label}</span>
                    {'subtitle' in s && s.subtitle ? (
                      <span className="text-[9px] text-gray-500 font-mono uppercase tracking-wide block mt-0.5">
                        {s.subtitle}
                      </span>
                    ) : null}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {isOpen ? (
        <div
          id="tv-drawer-overlay-void"
          onClick={() => onToggleOpen(false)}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-20 cursor-pointer"
          title="Close drawer"
        />
      ) : null}
    </>
  );
}
