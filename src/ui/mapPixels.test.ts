import { describe, expect, it } from 'vitest';
import { MAP_H, MAP_W, PALETTE, SCALE, renderMapPixels } from './mapPixels';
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

  /** A pixel with no ink at all: the map has no background of its own, so it shows the page behind it. */
  const clear = (x: number, y: number) => x < 0 || y < 0 || x >= MAP_W || y >= MAP_H || img.data[(y * MAP_W + x) * 4 + 3] === 0;

  it('keeps the traced borders: the centre pixel of a cell is land exactly where the grid says so', () => {
    let wrong = 0;
    for (let gy = 0; gy < GRID_H; gy++)
      for (let gx = 0; gx < GRID_W; gx++) {
        if (clear(gx * SCALE + 1, gy * SCALE + 1) === (TERRAIN[gy * GRID_W + gx] > 0)) wrong++;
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

  it('has no background: the corners and the sea around the land are fully transparent', () => {
    for (const [x, y] of [[0, 0], [MAP_W - 1, 0], [0, MAP_H - 1], [MAP_W / 2, 3]]) expect(clear(x, y)).toBe(true);
    let opaque = 0;
    for (let i = 3; i < img.data.length; i += 4) if (img.data[i] === 255) opaque++;
    expect(opaque / (MAP_W * MAP_H)).toBeLessThan(0.55); // only land, coast and the compass are painted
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

  const is = (x: number, y: number, h: string) => {
    if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return false;
    const p = px(img, x, y), c = hex(h);
    return p[0] === c[0] && p[1] === c[1] && p[2] === c[2];
  };

  it('joins the snow along the ridges into long connected caps, not isolated dots', () => {
    const seen = new Uint8Array(MAP_W * MAP_H);
    let biggest = 0;
    for (let y = 0; y < MAP_H; y++)
      for (let x = 0; x < MAP_W; x++) {
        if (seen[y * MAP_W + x] || !is(x, y, PALETTE.snow)) continue;
        let size = 0;
        const stack = [[x, y]];
        seen[y * MAP_W + x] = 1;
        while (stack.length) {
          const [cx, cy] = stack.pop()!;
          size++;
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const nx = cx + dx, ny = cy + dy;
              if (!is(nx, ny, PALETTE.snow) || seen[ny * MAP_W + nx]) continue;
              seen[ny * MAP_W + nx] = 1;
              stack.push([nx, ny]);
            }
        }
        biggest = Math.max(biggest, size);
      }
    expect(biggest).toBeGreaterThan(400);
  });

  it('gives the woods dark undersides: ink teeth hang below the forest masses', () => {
    let teeth = 0;
    for (let y = 1; y < MAP_H; y++)
      for (let x = 0; x < MAP_W; x++) if (is(x, y, PALETTE.ink) && (is(x, y - 1, PALETTE.forestShade) || is(x, y - 1, PALETTE.forest))) teeth++;
    expect(teeth).toBeGreaterThan(400);
  });

  it('hatches band borders with short horizontal dashes of the neighbouring band', () => {
    const bands = [PALETTE.lowland, PALETTE.plain, PALETTE.meadow, PALETTE.upland, PALETTE.foothill, PALETTE.snowShade];
    let dashes = 0;
    for (let y = 0; y < MAP_H; y++)
      for (let x = 1; x < MAP_W - 6; x++)
        for (const a of bands) {
          if (!is(x, y, a) || is(x - 1, y, a)) continue;
          let n = 0;
          while (n < 7 && is(x + n, y, a)) n++;
          const around = bands.find((b) => b !== a && is(x - 1, y, b));
          if (n >= 2 && n <= 5 && around && is(x + n, y, around)) dashes++;
        }
    expect(dashes).toBeGreaterThan(600);
  });

  it('draws ink contour and hill strokes across the open ground, not only along the coast', () => {
    let strokes = 0;
    for (let y = 1; y < MAP_H - 1; y++)
      for (let x = 1; x < MAP_W - 1; x++) {
        if (!is(x, y, PALETTE.ink)) continue;
        const nearGround = [PALETTE.lowland, PALETTE.plain, PALETTE.meadow, PALETTE.upland].some((h) => is(x, y - 1, h) || is(x, y + 1, h));
        const nearCoast = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => clear(x + dx, y + dy));
        if (nearGround && !nearCoast) strokes++;
      }
    expect(strokes).toBeGreaterThan(1500);
  });

  it('draws the compass as a solid ink star in a heavy ring', () => {
    const cx = MAP_W - 25, cy = MAP_H - 25;
    let solid = 0;
    for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) if (is(cx + dx, cy + dy, PALETTE.ink)) solid++;
    expect(solid).toBeGreaterThan(80);
  });

  it('uses only palette colours', () => {
    const allowed = new Set(Object.values(PALETTE).map((h) => hex(h).join(',')));
    const bad = new Set<string>();
    for (let i = 0; i < img.data.length; i += 4) {
      if (img.data[i + 3] === 0) continue; // the transparent background
      const k = `${img.data[i]},${img.data[i + 1]},${img.data[i + 2]}`;
      if (img.data[i + 3] !== 255) bad.add('alpha');
      if (!allowed.has(k)) bad.add(k);
    }
    expect([...bad]).toEqual([]);
  });
});
