import { PALETTE } from './mapPixels';
import { SCENE_H, SCENE_W, renderTitleScene, ridge } from './titleScene';
import { createRng } from '../sim/rng';

const hex = (data: Uint8ClampedArray, o: number) =>
  '#' + [data[o], data[o + 1], data[o + 2]].map((v) => v.toString(16).padStart(2, '0')).join('');

describe('renderTitleScene', () => {
  const img = renderTitleScene();

  it('is a wide landscape of the stated size, every pixel painted', () => {
    expect([img.width, img.height]).toEqual([SCENE_W, SCENE_H]);
    expect(SCENE_W / SCENE_H).toBeCloseTo(16 / 9, 1);
    for (let o = 3; o < img.data.length; o += 4) expect(img.data[o]).toBe(255);
  });

  it('draws only with the location map palette', () => {
    const allowed = new Set<string>(Object.values(PALETTE));
    const used = new Set<string>();
    for (let o = 0; o < img.data.length; o += 4) used.add(hex(img.data, o));
    for (const c of used) expect(allowed).toContain(c);
  });

  it('has a lilac sky on top, snowy peaks, woods, a river and red village roofs', () => {
    const count = (c: string) => {
      let n = 0;
      for (let o = 0; o < img.data.length; o += 4) if (hex(img.data, o) === c) n++;
      return n;
    };
    expect(hex(img.data, 0)).toBe(PALETTE.snowShade);
    for (const c of [PALETTE.snow, PALETTE.forest, PALETTE.river, PALETTE.red]) expect(count(c)).toBeGreaterThan(20);
  });

  it('gives ridge noise a value anywhere, even past the scene width', () => {
    const n = ridge(createRng(1), 34);
    for (let x = 0; x < SCENE_W * 2; x += 7) expect(Number.isFinite(n(x))).toBe(true);
  });

  it('is the same picture every time', () => {
    expect(renderTitleScene().data).toEqual(img.data);
  });
});
