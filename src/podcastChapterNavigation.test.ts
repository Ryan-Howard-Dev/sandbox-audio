/** @vitest-environment node */
import { describe, expect, it } from 'vitest';
import {
  findActiveChapterIndex,
  getActiveChapter,
  seekSecondsForNextChapter,
  seekSecondsForPreviousChapter,
  type PodcastChapter,
} from './podcastChapters';

const chapters: PodcastChapter[] = [
  { title: 'First chapter', startSeconds: 12 },
  { title: 'Second chapter', startSeconds: 120 },
];

describe('podcast chapter navigation before the first marker', () => {
  it('does not display a future chapter as active', () => {
    expect(findActiveChapterIndex(chapters, 0)).toBe(-1);
    expect(getActiveChapter(chapters, 0)).toBeNull();
  });
  it('navigates to the first rather than the second marker', () => {
    expect(seekSecondsForNextChapter(chapters, 0)).toBe(12);
  });
  it('offers the first marker even when it is less than one second away', () => {
    expect(seekSecondsForNextChapter(chapters, 11.5)).toBe(12);
  });
  it('offers a single delayed chapter instead of disabling next', () => {
    expect(seekSecondsForNextChapter(chapters.slice(0, 1), 0)).toBe(12);
  });
  it('preserves the existing quarter-second active-marker tolerance', () => {
    expect(findActiveChapterIndex(chapters, 11.8)).toBe(0);
    expect(getActiveChapter(chapters, 11.8)).toEqual(chapters[0]);
  });
  it('preserves navigation inside established chapters', () => {
    expect(getActiveChapter(chapters, 30)).toEqual(chapters[0]);
    expect(seekSecondsForNextChapter(chapters, 30)).toBe(120);
    expect(seekSecondsForPreviousChapter(chapters, 130)).toBe(12);
  });
  it('preserves episode start and no-next semantics', () => {
    expect(seekSecondsForPreviousChapter(chapters, 0)).toBe(0);
    expect(seekSecondsForNextChapter(chapters, 130)).toBeNull();
    expect(findActiveChapterIndex([], 0)).toBe(-1);
    expect(seekSecondsForNextChapter([], 0)).toBeNull();
  });
});
