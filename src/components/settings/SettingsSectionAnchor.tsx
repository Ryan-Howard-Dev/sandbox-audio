import React from 'react';

/** Scroll target for settings search — place at the start of a searchable section. */
export default function SettingsSectionAnchor({ id }: { id: string }) {
  return (
    <span
      className="settings-section-anchor"
      data-settings-anchor={id}
      aria-hidden
    />
  );
}

/** Reveal only explicitly marked settings disclosures when a search result targets a hidden section. */
export function revealSettingsDisclosure(anchor: Element): void {
  for (let node = anchor.parentElement; node; node = node.parentElement) {
    if (node instanceof HTMLDetailsElement && node.hasAttribute('data-settings-disclosure')) {
      node.open = true;
    }
  }
}
