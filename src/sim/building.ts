import balance from './balance.json';
import { buildSpeedFor, effectiveBuildingCost } from './cultures';
import {
  BUILDING_SPECS,
  DEFAULT_HOUSE,
  NEIGHBOURS,
  tileAt,
  type Building,
  type BuildingKind,
  type BuildingSpec,
  type HouseOptions,
  type Tile,
} from './map';
import { inTile, rockAt } from './nodes';
import { levelGround } from './terrain';
import { lockProblem, noteBuilt } from './unlocks';
import { RESOURCES, type GameState, type Resources } from './state';

/** Material cost of a building, including house choices. */
export function buildingCost(kind: BuildingKind, house: HouseOptions = DEFAULT_HOUSE): Partial<Resources> {
  const cost: Partial<Resources> = { ...BUILDING_SPECS[kind].cost };
  if (kind !== 'house') return cost;
  if (house.roof === 'shingle') {
    cost.wood = (cost.wood ?? 0) + (cost.reed ?? 0);
    delete cost.reed;
  }
  if (house.size === 'large') {
    for (const r of Object.keys(cost) as (keyof Resources)[]) {
      cost[r] = Math.round(cost[r]! * balance.house.largeCostFactor);
    }
  }
  if (house.porch) cost.wood = (cost.wood ?? 0) + balance.house.porchWood;
  return cost;
}

export function buildPointsFor(kind: BuildingKind, house: HouseOptions = DEFAULT_HOUSE): number {
  const base = BUILDING_SPECS[kind].buildPoints;
  return kind === 'house' && house.size === 'large' ? Math.round(base * balance.house.largeCostFactor) : base;
}

function isFree(t: Tile | undefined, terrain: Tile['terrain'] = 'meadow', stone = false): boolean {
  return !stone && !!t && t.terrain === terrain && !t.street && t.plotId === undefined && t.buildingId === undefined;
}

function footprint(x: number, y: number, w: number, h: number): [number, number][] {
  const out: [number, number][] = [];
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) out.push([x + dx, y + dy]);
  return out;
}

function touches(state: GameState, cells: [number, number][], test: (t: Tile) => boolean): boolean {
  return cells.some(([x, y]) =>
    NEIGHBOURS.some(([dx, dy]) => {
      const t = tileAt(state.map, x + dx, y + dy);
      return !!t && test(t);
    }),
  );
}

function nextToOutcrop(state: GameState, cells: [number, number][]): boolean {
  return cells.some(([x, y]) =>
    NEIGHBOURS.some(([dx, dy]) => state.nodes.some((n) => n.kind === 'outcrop' && inTile(n, x + dx, y + dy))),
  );
}

/** Returns null if the building can go at (x, y), otherwise the reason it can't. */
export function placementProblem(state: GameState, kind: BuildingKind, x: number, y: number): string | null {
  const spec = BUILDING_SPECS[kind];
  if (spec.rule === 'plot') {
    const plot = state.plots.find((p) => p.front[0] === x && p.front[1] === y);
    if (!plot) return 'Must go at the front of a house plot';
    if (tileAt(state.map, x, y)!.buildingId !== undefined) return 'This plot is already built on';
    return null;
  }
  const cells = footprint(x, y, spec.size[0], spec.size[1]);
  const terrain = spec.rule === 'onClay' ? 'clay' : 'meadow';
  if (!cells.every(([cx, cy]) => isFree(tileAt(state.map, cx, cy), terrain, !!rockAt(state, cx, cy)))) {
    return spec.rule === 'onClay' ? 'Must go on clay ground' : 'Needs free open land';
  }
  if (spec.rule === 'nearForest' && !touches(state, cells, (t) => t.terrain === 'forest')) return 'Must be next to the forest';
  if (spec.rule === 'nearPond' && !touches(state, cells, (t) => t.terrain === 'pond')) return 'Must be next to the pond';
  if (spec.rule === 'nearStreet' && !touches(state, cells, (t) => !!t.street)) return 'Must be next to the street';
  if (spec.rule === 'nearOutcrop' && !nextToOutcrop(state, cells)) return 'Must be next to a rock outcrop';
  return null;
}

/** Every spot where the building could go, for the build menu. */
export function freeSpots(state: GameState, kind: BuildingKind): [number, number][] {
  const out: [number, number][] = [];
  for (let y = 0; y < state.map.height; y++)
    for (let x = 0; x < state.map.width; x++) if (!placementProblem(state, kind, x, y)) out.push([x, y]);
  return out;
}

export function canAfford(state: GameState, cost: Partial<Resources>): boolean {
  return RESOURCES.every((r) => state.resources[r] >= (cost[r] ?? 0));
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
  const required = buildPointsFor(kind, house);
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
  levelGround(state.map, x, y, b.w, b.h, b.id);
  return b;
}

/** Player places a building: checks the spot and materials, then starts a construction site. */
export function placeBuilding(
  state: GameState,
  kind: BuildingKind,
  x: number,
  y: number,
  house?: HouseOptions,
): string | null {
  const locked = lockProblem(state, kind);
  if (locked) return locked;
  const problem = placementProblem(state, kind, x, y);
  if (problem) return problem;
  const cost = effectiveBuildingCost(state, kind, house);
  if (!canAfford(state, cost)) return 'Not enough materials';
  for (const r of RESOURCES) state.resources[r] -= cost[r] ?? 0;
  addBuilding(state, kind, x, y, { house });
  return null;
}

export function placeStreet(state: GameState, x: number, y: number): string | null {
  return lockProblem(state, 'street') ?? layStreet(state, x, y);
}

/** Lays a street tile without asking whether streets are unlocked (the starting village has one). */
export function layStreet(state: GameState, x: number, y: number): string | null {
  const t = tileAt(state.map, x, y);
  if (!isFree(t, 'meadow', !!rockAt(state, x, y))) return 'Streets need free open land';
  t!.street = true;
  return null;
}

/** Marks a long house plot reaching away from the street, starting at (x, y). */
export function markPlot(state: GameState, x: number, y: number): string | null {
  const dir = NEIGHBOURS.find(([dx, dy]) => tileAt(state.map, x - dx, y - dy)?.street);
  if (!dir) return 'Plots must start beside the street';
  const cells: [number, number][] = [];
  for (let i = 0; i < balance.map.plotDepth; i++) cells.push([x + dir[0] * i, y + dir[1] * i]);
  if (!cells.every(([cx, cy]) => isFree(tileAt(state.map, cx, cy), 'meadow', !!rockAt(state, cx, cy)))) return 'Plots need free open land';
  const id = state.nextId++;
  state.plots.push({ id, front: [x, y], tiles: cells });
  for (const [cx, cy] of cells) tileAt(state.map, cx, cy)!.plotId = id;
  return null;
}

export type Stage = 'foundation' | 'walls' | 'roof' | 'whitewash' | 'done';

export function constructionStage(b: Building): Stage {
  if (b.done) return 'done';
  const f = b.progress / b.required;
  if (f < 0.25) return 'foundation';
  if (f < 0.5) return 'walls';
  if (f < 0.75) return 'roof';
  return 'whitewash';
}

/** Builders' daily work goes to the oldest unfinished site first, spilling over to the next. */
export function applyBuilderWork(state: GameState, points: number): void {
  for (const b of state.buildings) {
    if (points <= 0) return;
    if (b.done) continue;
    const speed = buildSpeedFor(state, b.kind);
    const spent = Math.min(points, (b.required - b.progress) / speed);
    b.progress += spent * speed;
    points -= spent;
    if (b.progress >= b.required - 1e-9) {
      b.progress = b.required;
      b.done = true;
      noteBuilt(state, b.kind);
    }
  }
}

/** How many workers a job can take, from finished buildings (Infinity if unlimited). */
export function jobCapacity(state: GameState, job: string): number {
  if (job === 'fisher') return balance.fishersPerPond;
  let limited = false;
  let cap = 0;
  for (const kind of Object.keys(BUILDING_SPECS) as BuildingKind[]) {
    const slots = BUILDING_SPECS[kind].jobs?.[job as keyof NonNullable<BuildingSpec['jobs']>];
    if (slots === undefined) continue;
    limited = true;
    cap += slots * state.buildings.filter((b) => b.kind === kind && b.done).length;
  }
  return limited ? cap : Infinity;
}

export function storageCap(state: GameState): number {
  const extra = state.buildings
    .filter((b) => b.done)
    .reduce((sum, b) => sum + (BUILDING_SPECS[b.kind].storage ?? 0), 0);
  return balance.storage.base + extra;
}
