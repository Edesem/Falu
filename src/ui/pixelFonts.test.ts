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
      // The two marks are the contours that sit entirely above the middle of the letter's topmost point.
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
});
