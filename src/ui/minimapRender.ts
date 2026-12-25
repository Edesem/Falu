import { inShape } from '../sim/fieldShape';
import { pointInObb, pointInPolygon } from '../sim/geom';
import { buildingObb } from '../sim/building';
import { isExplored } from '../sim/fog';
import { laidSamples } from '../sim/paths';
import type { GameState } from '../sim/state';

/** Minimap pixels per world unit. */
export const MINIMAP_SCALE = 2;

type Rgba = [number, number, number, number];

export const MINIMAP_COLORS = {
  fog: [0, 0, 0, 255],
  ground: [112, 140, 78, 255],
  pond: [74, 128, 190, 255],
  clay: [196, 128, 70, 255],
  tree: [40, 88, 44, 255],
  stone: [150, 150, 146, 255],
  bush: [86, 120, 60, 255],
  path: [204, 184, 140, 255],
  building: [120, 70, 44, 255],
} as const satisfies Record<string, Rgba>;

export interface MinimapImage {
  width: number;
  height: number;
  /** RGBA bytes, row by row, ready for `ImageData`. */
  data: Uint8ClampedArray;
}

/**
 * A top-down sketch of the whole map: black wherever the fog still lies, and on seen ground the land, water, clay,
 * streets, buildings and the trees and stones. Plain pixels, so it is testable without a canvas.
 */
export function renderMinimap(s: Pick<GameState, 'map' | 'explored' | 'nodes' | 'buildings'>): MinimapImage {
  const width = Math.ceil(s.map.width * MINIMAP_SCALE);
  const height = Math.ceil(s.map.height * MINIMAP_SCALE);
  const data = new Uint8ClampedArray(width * height * 4);
  const put = (px: number, py: number, c: Rgba) => {
    if (px < 0 || py < 0 || px >= width || py >= height) return;
    data.set(c, (py * width + px) * 4);
  };
  const state = s as Pick<GameState, 'map' | 'explored'>;
  const seen = (px: number, py: number) => isExplored(state, (px + 0.5) / MINIMAP_SCALE, (py + 0.5) / MINIMAP_SCALE);

  // Land, water and clay; everything unseen stays black.
  for (let py = 0; py < height; py++)
    for (let px = 0; px < width; px++) {
      if (!seen(px, py)) {
        put(px, py, MINIMAP_COLORS.fog);
        continue;
      }
      const p: [number, number] = [(px + 0.5) / MINIMAP_SCALE, (py + 0.5) / MINIMAP_SCALE];
      const region = s.map.regions.find((r) => pointInPolygon(p, r.points));
      put(px, py, region ? MINIMAP_COLORS[region.kind] : MINIMAP_COLORS.ground);
    }

  // Overlays are drawn only on seen ground.
  const dot = (x: number, y: number, c: Rgba, size = 1) => {
    const cx = Math.floor(x * MINIMAP_SCALE);
    const cy = Math.floor(y * MINIMAP_SCALE);
    for (let dy = 0; dy < size; dy++)
      for (let dx = 0; dx < size; dx++) if (seen(cx + dx, cy + dy)) put(cx + dx, cy + dy, c);
  };
  // Rivers and creeks are drawn along their centreline, as wide as they run.
  for (const stream of s.map.streams ?? []) {
    stream.points.forEach(([x, y], i) => {
      const size = Math.max(1, Math.round(stream.widths[i] * MINIMAP_SCALE));
      const x0 = Math.round(x * MINIMAP_SCALE - size / 2);
      const y0 = Math.round(y * MINIMAP_SCALE - size / 2);
      for (let dy = 0; dy < size; dy++)
        for (let dx = 0; dx < size; dx++) if (seen(x0 + dx, y0 + dy)) put(x0 + dx, y0 + dy, MINIMAP_COLORS.pond);
    });
  }
  for (const path of s.map.paths)
    for (const [x, y] of laidSamples(path)) dot(x, y, MINIMAP_COLORS.path);
  for (const n of s.nodes) {
    if (n.kind === 'tree') dot(n.x, n.y, MINIMAP_COLORS.tree, 2);
    else if (n.kind === 'bush') dot(n.x, n.y, MINIMAP_COLORS.bush);
    else dot(n.x, n.y, MINIMAP_COLORS.stone, 2);
  }
  for (const b of s.buildings) {
    const o = buildingObb(b);
    const r = Math.hypot(o.w, o.h) / 2;
    for (let py = Math.floor((o.y - r) * MINIMAP_SCALE); py <= Math.ceil((o.y + r) * MINIMAP_SCALE); py++)
      for (let px = Math.floor((o.x - r) * MINIMAP_SCALE); px <= Math.ceil((o.x + r) * MINIMAP_SCALE); px++)
        if (px >= 0 && py >= 0 && px < width && py < height && seen(px, py)) {
          const at: [number, number] = [(px + 0.5) / MINIMAP_SCALE, (py + 0.5) / MINIMAP_SCALE];
          if (b.shape ? inShape(at, b.shape) : pointInObb(at, o)) put(px, py, MINIMAP_COLORS.building);
        }
  }
  return { width, height, data };
}
