import { describe, expect, it } from 'vitest';
import { planCalibreImport } from './calibreLibrary';
import { planCalibreLibraryFiles } from './calibreImportPlan';

function picked(paths: string[]) {
  return paths.map((path) => ({ name: path.split('/').pop()!, webkitRelativePath: path }));
}

describe('plain-folder ebook import', () => {
  it('keeps each distinct book and reports unreadable formats', () => {
    const plan = planCalibreLibraryFiles(picked([
      'Downloads/Alpha.epub', 'Downloads/Beta.epub', 'Downloads/Gamma.pdf',
    ]));
    expect(plan.books.map((book) => book.title)).toEqual(['Alpha', 'Beta', 'Gamma']);
    expect(plan.fresh.map((book) => book.title)).toEqual(['Alpha', 'Beta']);
    expect(plan.skipped).toEqual({ pdf: 1 });
  });
  it('prefers EPUB for one stem without collapsing a different title', () => {
    const candidates = planCalibreImport([
      'Downloads/Alpha.mobi', 'Downloads/Beta.epub', 'Downloads/Alpha.epub',
    ]);
    expect(candidates.map((book) => book.path)).toEqual([
      'Downloads/Alpha.epub', 'Downloads/Beta.epub',
    ]);
  });
  it('does not assign shared root metadata or artwork to unrelated books', () => {
    const candidates = planCalibreImport([
      'Downloads/cover.jpg', 'Downloads/metadata.opf', 'Downloads/Alpha.epub', 'Downloads/Beta.epub',
    ]);
    expect(candidates).toHaveLength(2);
    expect(candidates.every((book) => !book.coverPath && !book.opfPath)).toBe(true);
  });
  it('uses separate filename identities for the import confirmation', () => {
    const plan = planCalibreLibraryFiles(picked([
      'Downloads/Alpha.epub', 'Downloads/Beta.epub',
    ]), [{ name: 'Alpha' }]);
    expect(plan.fresh.map((book) => book.title)).toEqual(['Beta']);
    expect(plan.duplicateCount).toBe(1);
  });
  it('preserves Calibre book identity and adjacent metadata in a true book folder', () => {
    const candidates = planCalibreImport([
      'Library/Author/Book (7)/book.mobi', 'Library/Author/Book (7)/book.epub',
      'Library/Author/Book (7)/cover.jpg', 'Library/Author/Book (7)/metadata.opf',
    ]);
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toEqual({
      path: 'Library/Author/Book (7)/book.epub', author: 'Author', title: 'Book',
      calibreId: 7, format: 'epub', coverPath: 'Library/Author/Book (7)/cover.jpg',
      opfPath: 'Library/Author/Book (7)/metadata.opf',
    });
  });
  it('continues to ignore loose filenames with no picked folder', () => {
    expect(planCalibreImport(['orphan.epub'])).toEqual([]);
  });
});

describe('directly selected identifiable Calibre book folder', () => {
  it('preserves full folder title, id, EPUB preference and adjacent metadata', () => {
    const root = 'A Fictional Long Title (127)';
    expect(planCalibreImport([
      root + '/A Fictional Lon.mobi', root + '/A Fictional Lon.epub',
      root + '/metadata.opf', root + '/cover.jpg',
    ])).toEqual([{
      path: root + '/A Fictional Lon.epub',
      author: undefined,
      title: 'A Fictional Long Title',
      calibreId: 127,
      format: 'epub',
      opfPath: root + '/metadata.opf',
      coverPath: root + '/cover.jpg',
    }]);
  });
  it('does not re-import an already shelved book when directly selected by its title-id folder', () => {
    const plan = planCalibreLibraryFiles(picked([
      'A Fictional Long Title (127)/A Fictional Lon.epub',
    ]), [{ name: 'Earlier Title', calibreId: 127 }]);
    expect(plan.duplicateCount).toBe(1);
    expect(plan.fresh).toHaveLength(0);
  });
});
