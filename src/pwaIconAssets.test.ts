import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const read = (relative: string) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)));
const config = ts.createSourceFile(
  'vite.config.ts',
  read('../vite.config.ts').toString('utf8'),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TS,
);
const property = (obj: ts.ObjectLiteralExpression, name: string) =>
  obj.properties.find((p): p is ts.PropertyAssignment =>
    ts.isPropertyAssignment(p) && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) && p.name.text === name,
  )?.initializer;

function manifestIcons(): Array<{ src: string; sizes: string; type: string; purpose: string }> {
  let result: ts.ArrayLiteralExpression | undefined;
  function visit(node: ts.Node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'VitePWA') {
      const options = node.arguments[0];
      if (options && ts.isObjectLiteralExpression(options)) {
        const manifest = property(options, 'manifest');
        if (manifest && ts.isObjectLiteralExpression(manifest)) {
          const icons = property(manifest, 'icons');
          if (icons && ts.isArrayLiteralExpression(icons)) result = icons;
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(config);
  if (!result) throw new Error('VitePWA manifest.icons array missing');
  return result.elements.map((icon) => {
    if (!ts.isObjectLiteralExpression(icon)) throw new Error('Manifest icon must be a literal');
    const string = (key: string) => {
      const value = property(icon, key);
      if (!value || !ts.isStringLiteral(value)) throw new Error('Missing manifest icon ' + key);
      return value.text;
    };
    return { src: string('src'), sizes: string('sizes'), type: string('type'), purpose: string('purpose') };
  });
}

describe('PWA icon assets', () => {
  const icons = manifestIcons();

  it('declares both general PNG sizes and the 512px maskable icon', () => {
    expect(icons).toEqual(expect.arrayContaining([
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    ]));
  });

  it.each(icons)('ships $src ($sizes, $purpose) with the declared image dimensions', ({ src, sizes, type }) => {
    // The install manifest is public-root relative; require a local file, not a network URL.
    expect(src).toMatch(/^\/[A-Za-z0-9._-]+$/);
    const bytes = read('../public' + src);
    expect(bytes.byteLength).toBeGreaterThan(24);
    if (type === 'image/png') {
      expect(bytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      expect(bytes.readUInt32BE(8)).toBe(13); // IHDR payload size
      expect(bytes.subarray(12, 16).toString('ascii')).toBe('IHDR');
      const [width, height] = sizes.split('x').map(Number);
      expect(bytes.readUInt32BE(16)).toBe(width);
      expect(bytes.readUInt32BE(20)).toBe(height);
    } else {
      expect(type).toBe('image/svg+xml');
      expect(bytes.toString('utf8')).toMatch(/<svg\b/);
    }
  });
});
