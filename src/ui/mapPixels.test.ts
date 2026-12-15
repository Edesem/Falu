import { describe, expect, it } from 'vitest';
import { DASH_SHADES, PALETTE, renderMapPixels } from './mapPixels';
import { GRID_W, TERRAIN } from './transylvaniaMap';

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const px = (img: { width: number; data: Uint8ClampedArray }, x: number, y: number) => {
  const o = (y * img.width + x) * 4;
  return [img.data[o], img.data[o + 1], img.data[o + 2]];
};

describe('renderMapPixels', () => {
  const img = renderMapPixels(1);

  it('is 288 x 240 RGBA', () => {
    expect(img.width).toBe(288);
    expect(img.height).toBe(240);
    expect(img.data.length).toBe(288 * 240 * 4);
  });

  it('is deterministic for a seed and differs between seeds', () => {
    expect(Buffer.from(renderMapPixels(1).data).equals(Buffer.from(img.data))).toBe(true);
    expect(Buffer.from(renderMapPixels(2).data).equals(Buffer.from(img.data))).toBe(false);
  });

  it('leaves a parchment corner pixel parchment', () => {
    expect(px(img, 0, 0)).toEqual(hex(PALETTE.parchment));
  });

  it('draws snow on high peaks', () => {
    const snow = hex(PALETTE.snow);
    let found = false;
    for (let i = 0; i < TERRAIN.length && !found; i++) {
      if (TERRAIN[i] !== 6) continue;
      const cx = (i % GRID_W) * 2, cy = Math.floor(i / GRID_W) * 2;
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
    for (let y = 213; y < 238; y++) for (let x = 259; x < 286; x++) expect(TERRAIN[Math.floor(y / 2) * GRID_W + Math.floor(x / 2)]).toBe(0);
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
