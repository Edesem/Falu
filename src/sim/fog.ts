import type { Aabb } from './geom';
import balance from './balance.json';
import type { GameMap } from './map';
import type { GameState } from './state';
import { nearestOnStream, streamDistance } from './streams';

/**
 * Fog of war. The map is generated whole, but the player sees only what villagers have walked near.
 * The land is split into square cells (`fog.cell` units a side) and `GameState.explored` holds one 0/1 flag per cell,
 * row by row. The cells are a bookkeeping lattice for the fog only; nothing else on the map uses them.
 */

const F = balance.fog;

/** The fog lattice for a map: how many cells across and down. */
export function fogGrid(map: Pick<GameMap, 'width' | 'height'>): { cols: number; rows: number; cell: number } {
  const key = map.width * 100000 + map.height;
  let grid = grids.get(key);
  if (!grid) {
    grid = { cols: Math.ceil(map.width / F.cell), rows: Math.ceil(map.height / F.cell), cell: F.cell };
    grids.set(key, grid);
  }
  return grid;
}
const grids = new Map<number, { cols: number; rows: number; cell: number }>();

/** A fresh, fully hidden map. */
export function emptyExplored(map: Pick<GameMap, 'width' | 'height'>): number[] {
  const { cols, rows } = fogGrid(map);
  return new Array<number>(cols * rows).fill(0);
}

/** Whether a world point has been seen. Ground off the map counts as seen when the nearest point on the map is. */
export function isExplored(state: Pick<GameState, 'map' | 'explored'>, x: number, y: number): boolean {
  const { cols, rows, cell } = fogGrid(state.map);
  const cx = Math.min(cols - 1, Math.max(0, Math.floor(x / cell)));
  const cy = Math.min(rows - 1, Math.max(0, Math.floor(y / cell)));
  return state.explored[cy * cols + cx] === 1;
}

/** Whether any seen cell overlaps the circle, so no part of it that can be seen is missed. */
export function exploredWithin(state: Pick<GameState, 'map' | 'explored'>, x: number, y: number, radius: number): boolean {
  const { cols, rows, cell } = fogGrid(state.map);
  for (let cy = Math.max(0, Math.floor((y - radius) / cell)); cy <= Math.min(rows - 1, Math.floor((y + radius) / cell)); cy++)
    for (let cx = Math.max(0, Math.floor((x - radius) / cell)); cx <= Math.min(cols - 1, Math.floor((x + radius) / cell)); cx++) {
      if (state.explored[cy * cols + cx] !== 1) continue;
      const dx = Math.max(cx * cell - x, 0, x - (cx + 1) * cell);
      const dy = Math.max(cy * cell - y, 0, y - (cy + 1) * cell);
      if (Math.hypot(dx, dy) <= radius) return true;
    }
  return false;
}

/** The box around all the ground that has been seen; with none seen, its minimum is past its maximum. */
export function exploredBounds(state: Pick<GameState, 'map' | 'explored'>): Aabb {
  const { cols, rows, cell } = fogGrid(state.map);
  let [x0, y0, x1, y1] = [cols, rows, -1, -1];
  for (let cy = 0; cy < rows; cy++)
    for (let cx = 0; cx < cols; cx++) {
      if (state.explored[cy * cols + cx] !== 1) continue;
      x0 = Math.min(x0, cx);
      x1 = Math.max(x1, cx);
      y0 = Math.min(y0, cy);
      y1 = Math.max(y1, cy);
    }
  return { minX: x0 * cell, minY: y0 * cell, maxX: (x1 + 1) * cell, maxY: (y1 + 1) * cell };
}

/** Opens every cell whose centre lies within `radius` of the point. Returns whether any cell was newly opened. */
export function reveal(state: Pick<GameState, 'map' | 'explored'>, x: number, y: number, radius: number): boolean {
  const { cols, rows, cell } = fogGrid(state.map);
  const x0 = Math.max(0, Math.floor((x - radius) / cell));
  const x1 = Math.min(cols - 1, Math.floor((x + radius) / cell));
  const y0 = Math.max(0, Math.floor((y - radius) / cell));
  const y1 = Math.min(rows - 1, Math.floor((y + radius) / cell));
  let changed = false;
  for (let cy = y0; cy <= y1; cy++)
    for (let cx = x0; cx <= x1; cx++) {
      const i = cy * cols + cx;
      if (state.explored[i] === 1) continue;
      if (Math.hypot((cx + 0.5) * cell - x, (cy + 0.5) * cell - y) > radius) continue;
      state.explored[i] = 1;
      changed = true;
    }
  return changed;
}

/** What someone standing at a point sees: the ground round them and, beside a river or creek, over the water to the other bank. */
export function lookRound(state: Pick<GameState, 'map' | 'explored'>, x: number, y: number): boolean {
  let changed = reveal(state, x, y, F.sightRadius);
  for (const s of state.map.streams ?? []) {
    if (streamDistance(s, x, y, F.sightRadius) >= F.sightRadius) continue;
    const { point, half } = nearestOnStream(s, x, y);
    if (reveal(state, point[0], point[1], half + F.farBank)) changed = true;
  }
  return changed;
}

/** The share (0..1) of the map that has been seen. */
export function exploredFraction(state: Pick<GameState, 'explored'>): number {
  return state.explored.reduce((t, v) => t + v, 0) / state.explored.length;
}

/** Opens the ground around everything the village has built (houses, plots, paths) and where villagers on orders are going. Used for a new game and for older saves. */
export function revealVillage(state: Pick<GameState, 'map' | 'explored' | 'buildings' | 'plots' | 'villagers'>): void {
  for (const b of state.buildings) reveal(state, b.x, b.y, b.kind === 'house' ? F.startRadius : F.buildingRadius);
  for (const p of state.plots) reveal(state, p.x, p.y, F.buildingRadius);
  for (const path of state.map.paths)
    for (const [x, y] of path.points) reveal(state, x, y, F.buildingRadius);
  // Villagers out on a hand order (older saves): open the ground they are heading to, leaving from, or were led to.
  for (const v of state.villagers) {
    const pts: { x: number; y: number }[] = [];
    const t = v.task;
    if (t?.type === 'gather') pts.push(t, ...(t.from ? [t.from] : []), ...(t.dusk ? [t.dusk] : []));
    else if (t?.type === 'go') pts.push(t, { x: t.fromX, y: t.fromY });
    if (v.lead) pts.push(v.lead);
    if (t?.type === 'build' && t.lead) pts.push(t.lead);
    for (const p of pts) reveal(state, p.x, p.y, F.buildingRadius);
  }
  // The lake and clay pit the family can see from its door are part of the starting view, so a new game is never stuck without clay or water.
  const home = state.buildings.find((b) => b.kind === 'house');
  if (!home) return;
  for (const r of state.map.regions) {
    if (r.kind !== 'pond' && r.kind !== 'clay') continue;
    const cx = r.points.reduce((t, p) => t + p[0], 0) / r.points.length;
    const cy = r.points.reduce((t, p) => t + p[1], 0) / r.points.length;
    if (Math.hypot(cx - home.x, cy - home.y) > F.waterClayRadius) continue;
    for (const [x, y] of r.points) reveal(state, x, y, F.buildingRadius);
    reveal(state, cx, cy, F.buildingRadius);
  }
  // Rivers and creeks within the same sight of the door are seen too, opened every few units along their course.
  for (const stream of state.map.streams ?? []) {
    // Step along by distance (not by index), and take the last point too.
    let last: [number, number] | undefined;
    stream.points.forEach(([x, y], i) => {
      if (last && i < stream.points.length - 1 && Math.hypot(x - last[0], y - last[1]) < F.buildingRadius) return;
      last = [x, y];
      if (Math.hypot(x - home.x, y - home.y) <= F.waterClayRadius) reveal(state, x, y, F.buildingRadius);
    });
  }
}
