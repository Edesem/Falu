// Vitest blanks CSS imports and the app's tsconfig has no Node types, hence the untyped specifiers and narrow casts.
const fsModule = 'node:fs';
const zlibModule = 'node:zlib';
const { readFileSync } = (await import(/* @vite-ignore */ fsModule)) as {
  readFileSync(path: URL): Uint8Array<ArrayBuffer>;
};
const { inflateSync } = (await import(/* @vite-ignore */ zlibModule)) as {
  inflateSync(data: Uint8Array): Uint8Array<ArrayBuffer>;
};
const text = (name: string) => new TextDecoder().decode(readFileSync(new URL(name, import.meta.url)));

const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** The tables of a WOFF 1 file (each one zlib-compressed unless that would not shrink it). */
function woffTables(file: Uint8Array): Map<string, DataView> {
  const head = view(file);
  const tables = new Map<string, DataView>();
  for (let i = 0; i < head.getUint16(12); i++) {
    const at = 44 + i * 20;
    const tag = String.fromCharCode(...file.subarray(at, at + 4));
    const [offset, packed, size] = [4, 8, 12].map((o) => head.getUint32(at + o));
    const data = file.subarray(offset, offset + packed);
    tables.set(tag, view(packed < size ? inflateSync(data) : data));
  }
  return tables;
}

/** The tags of the layout features a `GSUB` or `GPOS` table offers, none if the face has no such table. */
function features(tables: Map<string, DataView>, tag: 'GSUB' | 'GPOS'): string[] {
  const table = tables.get(tag);
  if (!table) return [];
  const list = table.getUint16(6);
  return Array.from({ length: table.getUint16(list) }, (_, i) =>
    String.fromCharCode(...[0, 1, 2, 3].map((n) => table.getUint8(list + 2 + i * 6 + n))),
  );
}

/** The contours of one character's glyph, as points. The patched glyphs are stored flat (no components). */
function contours(tables: Map<string, DataView>, char: string): { x: number; y: number }[][] {
  const cmap = tables.get('cmap')!;
  let glyph = 0;
  for (let i = 0; i < cmap.getUint16(2); i++) {
    const sub = cmap.getUint32(8 + i * 8);
    if (cmap.getUint16(sub) !== 4) continue;
    const segs = cmap.getUint16(sub + 6) / 2;
    const code = char.charCodeAt(0);
    for (let s = 0; s < segs; s++) {
      const end = cmap.getUint16(sub + 14 + s * 2);
      const start = cmap.getUint16(sub + 16 + segs * 2 + s * 2);
      if (code < start || code > end) continue;
      const delta = cmap.getUint16(sub + 16 + segs * 4 + s * 2);
      const rangeAt = sub + 16 + segs * 6 + s * 2;
      const range = cmap.getUint16(rangeAt);
      glyph = (range ? cmap.getUint16(rangeAt + range + (code - start) * 2) + delta : code + delta) & 0xffff;
    }
  }
  if (!glyph) return [];
  const loca = tables.get('loca')!;
  const long = tables.get('head')!.getInt16(50) === 1;
  const offset = long ? loca.getUint32(glyph * 4) : loca.getUint16(glyph * 2) * 2;
  const g = tables.get('glyf')!;
  const count = g.getInt16(offset);
  const ends = Array.from({ length: count }, (_, i) => g.getUint16(offset + 10 + i * 2));
  const points = ends[count - 1] + 1;
  let at = offset + 10 + count * 2;
  at += 2 + g.getUint16(at); // instructions
  const flags: number[] = [];
  while (flags.length < points) {
    const flag = g.getUint8(at++);
    flags.push(flag);
    if (flag & 8) for (let n = g.getUint8(at++); n > 0; n--) flags.push(flag);
  }
  const read = (short: number, same: number) => {
    let value = 0;
    return flags.map((f) => {
      if (f & short) value += f & same ? g.getUint8(at++) : -g.getUint8(at++);
      else if (!(f & same)) {
        value += g.getInt16(at);
        at += 2;
      }
      return value;
    });
  };
  const xs = read(2, 16);
  const ys = read(4, 32);
  return ends.map((end, i) => {
    const start = i ? ends[i - 1] + 1 : 0;
    return xs.slice(start, end + 1).map((x, j) => ({ x, y: ys[start + j] }));
  });
}

const HUNGARIAN_DOUBLE_ACUTE = ['Ő', 'ő', 'Ű', 'ű'];
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

describe('pixel fonts', () => {
  it('takes ß Ő ő Ű ű from the corrected face before Pixelify Sans', () => {
    expect(text('./styles.css')).toMatch(/--pixel:[^;]*'Falu Pixel Accents',\s*'Pixelify Sans'/);
    const faces = [...text('./pixelFonts.css').matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]);
    for (const weight of [400, 600, 700]) {
      const face = faces.find((f) => f.includes('Falu Pixel Accents') && f.includes(`font-weight: ${weight};`));
      expect(face, `${weight}`).toContain(`./fonts/falu-pixel-accents-${weight}.woff`);
      expect(face, `${weight}`).toContain('unicode-range: U+00DF, U+0150-0151, U+0170-0171;');
    }
  });

  it.each([400, 600, 700])('draws both long accents leaning right at weight %i', (weight) => {
    const tables = woffTables(readFileSync(new URL(`./fonts/falu-pixel-accents-${weight}.woff`, import.meta.url)));
    for (const char of HUNGARIAN_DOUBLE_ACUTE) {
      // The two marks are the only contours lying wholly within 200 font units of the glyph's top.
      const all = contours(tables, char);
      const top = Math.max(...all.flat().map((p) => p.y));
      const marks = all.filter((c) => Math.min(...c.map((p) => p.y)) > top - 200);
      expect(marks, char).toHaveLength(2);
      for (const mark of marks) {
        const ys = mark.map((p) => p.y);
        const xAt = (y: number) => mean(mark.filter((p) => p.y === y).map((p) => p.x));
        expect(xAt(Math.max(...ys)), char).toBeGreaterThan(xAt(Math.min(...ys)));
      }
    }
  });

  it.each([400, 600, 700])('rounds the top left of ß so it is not a B at weight %i', (weight) => {
    const tables = woffTables(readFileSync(new URL(`./fonts/falu-pixel-accents-${weight}.woff`, import.meta.url)));
    const points = contours(tables, 'ß').flat();
    const left = Math.min(...points.map((p) => p.x));
    const top = Math.max(...points.map((p) => p.y));
    expect(points.length).toBeGreaterThan(0);
    expect(points.some((p) => p.x === left && p.y === top)).toBe(false);
  });

  // Its "fi" ligature reads as an A ("Arst" for "first"). The faces themselves are fixed, so canvas text is too.
  it.each([400, 600, 700])('sets basic Latin in a face without ligatures at weight %i', (weight) => {
    const css = text('./pixelFonts.css');
    const faces = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)];
    const face = faces.find((f) => f[1].includes(`./fonts/falu-pixel-latin-${weight}.woff`));
    expect(face?.[1]).toContain("font-family: 'Pixelify Sans';");
    expect(face?.[1]).toContain(`font-weight: ${weight};`);
    expect(face?.[1]).toContain('unicode-range: U+0000-00FF,');

    const tables = woffTables(readFileSync(new URL(`./fonts/falu-pixel-latin-${weight}.woff`, import.meta.url)));
    expect(features(tables, 'GSUB')).not.toContain('liga');
    expect(features(tables, 'GPOS')).toEqual(expect.arrayContaining(['kern', 'mark', 'mkmk']));
    for (const char of 'fil') expect(contours(tables, char).length, char).toBeGreaterThan(0);
  });

  // A browser fetches every face whose range covers the text, drawn or not, so the package's Latin is not declared.
  it('declares the package’s other subsets only, with its own ranges', () => {
    const css = text('./pixelFonts.css');
    expect(css).not.toMatch(/@import|pixelify-sans-latin-\d/);
    const ranges = JSON.parse(text('../../node_modules/@fontsource/pixelify-sans/unicode.json')) as Record<string, string>;
    expect(Object.keys(ranges).sort()).toEqual(['cyrillic', 'latin', 'latin-ext']);
    const faces = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]);
    for (const subset of ['cyrillic', 'latin-ext']) {
      for (const weight of [400, 600, 700]) {
        const file = `pixelify-sans-${subset}-${weight}-normal.woff2`;
        const face = faces.find((f) => f.includes(file));
        expect(face, file).toContain("font-family: 'Pixelify Sans';");
        expect(face, file).toContain(`font-weight: ${weight};`);
        expect(face?.match(/unicode-range: ([^;]*);/)?.[1].replace(/\s/g, ''), file).toBe(ranges[subset]);
      }
    }
  });
});
