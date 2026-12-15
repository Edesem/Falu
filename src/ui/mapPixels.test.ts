import { describe, expect, it } from 'vitest';
import { DASH_SHADES, MAP_H, MAP_W, PALETTE, SCALE, renderMapPixels } from './mapPixels';
import { GRID_H, GRID_W, TERRAIN } from './transylvaniaMap';

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const px = (img: { width: number; data: Uint8ClampedArray }, x: number, y: number) => {
  const o = (y * img.width + x) * 4;
  return [img.data[o], img.data[o + 1], img.data[o + 2]];
};

describe('renderMapPixels', () => {
  const img = renderMapPixels(1);

  it('is 432 x 360 RGBA, 3 pixels per grid cell', () => {
    expect(SCALE).toBe(3);
    expect(img.width).toBe(432);
    expect(img.height).toBe(360);
    expect(MAP_W * MAP_H * 4).toBe(img.data.length);
  });

  const count = (hex: string) => {
    const [r, g, b] = hex.match(/\w\w/g)!.map((h) => parseInt(h, 16));
    let n = 0;
    for (let i = 0; i < img.data.length; i += 4) if (img.data[i] === r && img.data[i + 1] === g && img.data[i + 2] === b) n++;
    return n;
  };

  it('keeps the traced borders: the centre pixel of a cell is land exactly where the grid says so', () => {
    let wrong = 0;
    for (let gy = 0; gy < GRID_H; gy++)
      for (let gx = 0; gx < GRID_W; gx++) {
        const [r, g, b] = px(img, gx * SCALE + 1, gy * SCALE + 1);
        const bare = [PALETTE.parchment, PALETTE.parchmentShadow].some((h) => hex(h)[0] === r && hex(h)[1] === g && hex(h)[2] === b);
        if (bare === (TERRAIN[gy * GRID_W + gx] > 0)) wrong++;
      }
    expect(wrong / (GRID_W * GRID_H)).toBeLessThan(0.01);
  });

  it('is richly shaded: many palette colours, forest masses with lit tops, lit and shadowed peaks, hill marks and a coast line', () => {
    const used = Object.values(PALETTE).filter((h) => count(h) > 0);
    expect(used.length).toBeGreaterThanOrEqual(14);
    for (const k of ['forest', 'forestLight', 'forestShade', 'peakLight', 'mountainShadow', 'snowShade', 'meadow'] as const) expect(count(PALETTE[k]), k).toBeGreaterThan(30);
    expect(count(PALETTE.ink)).toBeGreaterThan(800);
  });

  it('is deterministic for a seed and differs between seeds', () => {
    expect(Array.from(renderMapPixels(1).data)).toEqual(Array.from(img.data));
    expect(Array.from(renderMapPixels(2).data)).not.toEqual(Array.from(img.data));
  });

  it('leaves a parchment corner pixel parchment', () => {
    expect(px(img, 0, 0)).toEqual(hex(PALETTE.parchment));
  });

  it('draws snow on high peaks', () => {
    const snow = hex(PALETTE.snow);
    let found = false;
    for (let i = 0; i < TERRAIN.length && !found; i++) {
      if (TERRAIN[i] !== 6) continue;
      const cx = (i % GRID_W) * SCALE, cy = Math.floor(i / GRID_W) * SCALE;
      for (let dy = -6; dy <= 6 && !found; dy++)
        for (let dx = -6; dx <= 6; dx++) {
          const p = px(img, cx + dx, cy + dy);
          if (p[0] === snow[0] && p[1] === snow[1] && p[2] === snow[2]) { found = true; break; }
        }
    }
    expect(found).toBe(true);
  });

  it('draws rivers in river blue', () => {
    const blue = hex(PALETTE.river);
    let n = 0;
    for (let i = 0; i < img.data.length; i += 4) if (img.data[i] === blue[0] && img.data[i + 1] === blue[1] && img.data[i + 2] === blue[2]) n++;
    expect(n).toBeGreaterThan(100);
  });

  it('keeps the compass corner free of land', () => {
    for (let y = MAP_H - 49; y < MAP_H; y++) for (let x = MAP_W - 49; x < MAP_W; x++) expect(TERRAIN[Math.floor(y / SCALE) * GRID_W + Math.floor(x / SCALE)]).toBe(0);
  });

  it('uses only palette colours plus the dash shades', () => {
    const allowed = new Set(Object.values(PALETTE).map((h) => hex(h).join(',')));
    for (const h of Object.values(DASH_SHADES)) allowed.add(hex(h).join(','));
    const bad = new Set<string>();
    for (let i = 0; i < img.data.length; i += 4) {
      const k = `${img.data[i]},${img.data[i + 1]},${img.data[i + 2]}`;
      if (img.data[i + 3] !== 255) bad.add('alpha');
      if (!allowed.has(k)) bad.add(k);
    }
    expect([...bad]).toEqual([]);
  });
});
