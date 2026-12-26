import { describe, expect, it } from 'vitest';
import { t } from './index';

describe('translation parameter interpolation', () => {
  it('preserves literal dollar replacement tokens in names and accessible labels', () => {
    expect(t('playlists.confirm.deleteMessage', 'en', { name: 'Sale $& Mix' }))
      .toBe('Delete "Sale $& Mix"? This cannot be undone.');
    expect(t('playlists.confirm.deleteMessage', 'en', { name: 'Budget $$' }))
      .toBe('Delete "Budget $$"? This cannot be undone.');
    expect(t('locker.menu.trackOptionsAria', 'en', { title: "Literal $` / $'" }))
      .toBe("Options for Literal $` / $'");
  });

  it('does not reinterpret inserted text as a second translation placeholder', () => {
    expect(t('settings.architect.recordPlayerAddonActiveCredit', 'en', { name: '{author}', author: 'Alex' }))
      .toBe('{author} — by Alex');
    expect(t('locker.confirm.removeAlbumMessage', 'en', { name: '{count} Set', count: 3 }))
      .toBe('Remove "{count} Set" and all 3 tracks from your locker?');
    expect(t('shell.profile', 'en', { name: 'Label {name}' }))
      .toBe('Profile: Label {name}');
  });

  it('preserves ordinary parameters, unresolved placeholders and existing plural handling', () => {
    expect(t('locker.confirm.removeAlbumMessage', 'en', { name: 'Sample', count: 3 }))
      .toBe('Remove "Sample" and all 3 tracks from your locker?');
    expect(t('locker.confirm.removeAlbumMessage', 'en', { name: 'Sample' }))
      .toBe('Remove "Sample" and all {count} tracks from your locker?');
    expect(t('player.queueSheet.remove', 'en', { title: 'Folder 7' }))
      .toBe('Remove Folder 7 from queue');
    expect(t('audiobooks.chaptersCount', 'en', { count: 1 })).toBe('1 chapter');
    expect(t('audiobooks.chaptersCount', 'en', { count: 2 })).toBe('2 chapters');
  });

  it('ignores inherited and non-enumerable parameter keys', () => {
    const params = Object.create({ title: 'inherited' }) as Record<string, string>;
    Object.defineProperty(params, 'source', { value: 'hidden', enumerable: false });
    params.artist = 'Visible';
    expect(t('settings.playback.resolutionLastSourceDetail', 'en', params))
      .toBe('{source} — {title} by Visible');
  });
});
