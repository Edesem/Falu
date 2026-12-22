import { PALETTE } from './mapPixels';
import { ROADS, SCENE_H, SCENE_W, VILLAGE, layoutTitleScene, renderTitleScene, ridge } from './titleScene';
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

  it('has one wavy snow line for the whole range, over the lower peaks and under the higher ones', () => {
    const { snowLine, peaks } = layoutTitleScene();
    const ys = Array.from({ length: SCENE_W }, (_, x) => snowLine(x));
    expect(new Set(ys).size).toBeGreaterThan(6);
    expect(peaks.some((p) => p.base - p.h > Math.max(...ys))).toBe(true);
    expect(peaks.some((p) => p.base - p.h < Math.min(...ys) - 10)).toBe(true);
  });

  it('grows pines on the high ground and oaks on the low ground', () => {
    const { trees, pineLine } = layoutTitleScene();
    const pines = trees.filter((t) => t.kind === 'pine'), oaks = trees.filter((t) => t.kind === 'oak');
    expect(pines.length).toBeGreaterThan(30);
    expect(oaks.length).toBeGreaterThan(30);
    for (const t of pines) expect(t.y).toBeLessThan(pineLine(t.x));
    for (const t of oaks) expect(t.y).toBeGreaterThanOrEqual(pineLine(t.x));
  });

  it('lays out a village: homes round a church, a windmill, a well, a sign and roads', () => {
    const count = (kind: string) => VILLAGE.filter((p) => p.kind === kind).length;
    expect(count('church')).toBe(1);
    expect(count('mill')).toBe(1);
    expect(count('sign')).toBe(1);
    expect(count('well')).toBe(1);
    expect(count('house') + count('cottage')).toBeGreaterThanOrEqual(5);
    expect(ROADS.length).toBeGreaterThan(1);
  });

  it('keeps the woods off the village and its roads', () => {
    const { trees } = layoutTitleScene();
    for (const t of trees) {
      for (const p of VILLAGE) expect(Math.hypot(t.x - p.x, (t.y - p.y) * 2)).toBeGreaterThan(8);
      for (const road of ROADS) for (const [x, y] of road) expect(Math.hypot(t.x - x, (t.y - y) * 2)).toBeGreaterThan(8);
    }
  });

  it('moves only the sails and the smoke from one step to the next', () => {
    const a = renderTitleScene(7, 0).data, b = renderTitleScene(7, 5).data;
    const moving = VILLAGE.filter((p) => p.kind === 'mill' || p.smoke);
    let changed = 0;
    for (let i = 0; i < SCENE_W * SCENE_H; i++) {
      if (hex(a, i * 4) === hex(b, i * 4)) continue;
      changed++;
      const x = i % SCENE_W, y = Math.floor(i / SCENE_W);
      expect(moving.some((p) => Math.abs(x - p.x) < 24 && y < p.y && y > p.y - 36)).toBe(true);
    }
    expect(changed).toBeGreaterThan(50);
  });
});
