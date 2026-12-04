import balance from './balance.json';
import { createRng } from './rng';
import type { Resources, WorkJob } from './state';

export type Terrain = 'meadow' | 'forest' | 'pond' | 'clay';

export interface Tile {
  terrain: Terrain;
  street?: boolean;
  plotId?: number;
  buildingId?: number;
}

export interface GameMap {
  width: number;
  height: number;
  tiles: Tile[];
}

export type BuildingKind =
  | 'house'
  | 'field'
  | 'woodcutterHut'
  | 'reedBed'
  | 'clayPit'
  | 'storehouse'
  | 'green'
  | 'quarry'
  | 'gatherersHut';
export const BUILDING_KINDS = Object.keys(balance.buildings) as BuildingKind[];

export type PlacementRule = 'plot' | 'open' | 'nearForest' | 'nearPond' | 'onClay' | 'nearStreet' | 'nearOutcrop';

export interface BuildingSpec {
  cost: Partial<Resources>;
  buildPoints: number;
  size: [number, number];
  rule: PlacementRule;
  jobs?: Partial<Record<WorkJob, number>>;
  storage?: number;
  /** How far from the building its workers reach for nodes to work, in tiles. */
  radius?: number;
}
export const BUILDING_SPECS = balance.buildings as unknown as Record<BuildingKind, BuildingSpec>;

export interface HouseOptions {
  size: 'small' | 'large';
  roof: 'thatch' | 'shingle';
  porch: boolean;
  shutters: string;
}
export const DEFAULT_HOUSE: HouseOptions = { size: 'small', roof: 'thatch', porch: false, shutters: '#3b6ea5' };

export interface Building {
  id: number;
  kind: BuildingKind;
  x: number;
  y: number;
  w: number;
  h: number;
  progress: number;
  required: number;
  done: boolean;
  familyId?: number;
  house?: HouseOptions;
}

export interface Plot {
  id: number;
  front: [number, number];
  tiles: [number, number][];
}

export function tileAt(map: GameMap, x: number, y: number): Tile | undefined {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return undefined;
  return map.tiles[y * map.width + x];
}

export function generateMap(seed: number): GameMap {
  const M = balance.map;
  const rng = createRng(seed);
  const tiles: Tile[] = [];
  for (let y = 0; y < M.height; y++) {
    for (let x = 0; x < M.width; x++) {
      let terrain: Terrain = 'meadow';
      const dx = (x - M.pond.x) / M.pond.rx;
      const dy = (y - M.pond.y) / M.pond.ry;
      if (x <= M.forestEdge && !(x === M.forestEdge && rng() < 0.3)) terrain = 'forest';
      else if (dx * dx + dy * dy <= 1) terrain = 'pond';
      else if (x >= M.clay.x && x < M.clay.x + M.clay.w && y >= M.clay.y && y < M.clay.y + M.clay.h) terrain = 'clay';
      tiles.push({ terrain });
    }
  }
  return { width: M.width, height: M.height, tiles };
}

export const NEIGHBOURS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
