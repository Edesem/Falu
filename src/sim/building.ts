import balance from './balance.json';
import {
  BUILDING_SPECS,
  DEFAULT_HOUSE,
  NEIGHBOURS,
  tileAt,
  type Building,
  type BuildingKind,
  type HouseOptions,
  type Tile,
} from './map';
import type { GameState } from './state';

function isFree(t: Tile | undefined, terrain: Tile['terrain'] = 'meadow'): boolean {
  return !!t && t.terrain === terrain && !t.street && t.plotId === undefined && t.buildingId === undefined;
}

function footprint(x: number, y: number, w: number, h: number): [number, number][] {
  const out: [number, number][] = [];
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) out.push([x + dx, y + dy]);
  return out;
}

export function addBuilding(
  state: GameState,
  kind: BuildingKind,
  x: number,
  y: number,
  opts: { done?: boolean; familyId?: number; house?: HouseOptions } = {},
): Building {
  const spec = BUILDING_SPECS[kind];
  const house = kind === 'house' ? { ...(opts.house ?? DEFAULT_HOUSE) } : undefined;
  const required = spec.buildPoints;
  const b: Building = {
    id: state.nextId++,
    kind,
    x,
    y,
    w: spec.size[0],
    h: spec.size[1],
    required,
    progress: opts.done ? required : 0,
    done: !!opts.done,
    familyId: opts.familyId,
    house,
  };
  state.buildings.push(b);
  for (const [cx, cy] of footprint(x, y, b.w, b.h)) tileAt(state.map, cx, cy)!.buildingId = b.id;
  return b;
}

export function placeStreet(state: GameState, x: number, y: number): string | null {
  const t = tileAt(state.map, x, y);
  if (!isFree(t)) return 'Streets need free open land';
  t!.street = true;
  return null;
}

/** Marks a long house plot reaching away from the street, starting at (x, y). */
export function markPlot(state: GameState, x: number, y: number): string | null {
  const dir = NEIGHBOURS.find(([dx, dy]) => tileAt(state.map, x - dx, y - dy)?.street);
  if (!dir) return 'Plots must start beside the street';
  const cells: [number, number][] = [];
  for (let i = 0; i < balance.map.plotDepth; i++) cells.push([x + dir[0] * i, y + dir[1] * i]);
  if (!cells.every(([cx, cy]) => isFree(tileAt(state.map, cx, cy)))) return 'Plots need free open land';
  const id = state.nextId++;
  state.plots.push({ id, front: [x, y], tiles: cells });
  for (const [cx, cy] of cells) tileAt(state.map, cx, cy)!.plotId = id;
  return null;
}
