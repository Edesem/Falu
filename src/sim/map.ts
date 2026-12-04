import balance from './balance.json';
import { generateTerrain } from './terrain';
import type { Rect } from './villagePlan';
import type { Resources, WorkJob } from './state';

export type Terrain = 'meadow' | 'forest' | 'pond' | 'clay';

export interface Tile {
  terrain: Terrain;
  street?: boolean;
  plotId?: number;
  buildingId?: number;
}

/** A closed counter-clockwise polygon in world units: the lake or the clay pit. */
export interface Region {
  kind: 'pond' | 'clay';
  points: [number, number][];
}

/** A street: a curve through control points (world units, rounded to 1e-3). The sampled polyline is derived, see `paths.ts`. */
export interface Path {
  id: number;
  points: [number, number][];
  width: number;
}

/** A levelled building site: the ground is `level` inside the oriented rectangle and blends into the land over `blend` outside it. */
export interface Pad {
  x: number;
  y: number;
  rot: number;
  w: number;
  h: number;
  level: number;
  blend: number;
  /** The building the pad was made for. */
  ownerId: number;
}

export interface GameMap {
  width: number;
  height: number;
  tiles: Tile[];
  /** The village's streets. A tile's `street` flag is derived from them (its centre lies within half a path's width). */
  paths: Path[];
  /** The lake and the clay pit as polygons; the tiles' pond and clay terrain is derived from them (tile centre inside). */
  regions: Region[];
  /** Levelled building sites, which `terrainHeight` pulls the ground toward. */
  pads: Pad[];
  /** Height of every tile corner, row by row ((width + 1) × (height + 1)); maps from older saves have none and are flat. */
  heights?: number[];
  /** The lake's water level: its shore sits at this height. */
  waterLevel?: number;
  /** How high the hills around the map climb (1 is average). */
  hills?: number;
  /** The seed the map grew from, for the noise of the hills around it. */
  seed?: number;
  /** The level, open ground the starting village sits in; older saves have the old fixed one from balance.json. */
  clearing?: Rect;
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
/** The shutter colours a house can be painted. */
export const SHUTTER_COLOURS = ['#3b6ea5', '#2f7d4f', '#a83a32', '#6b4f2a'];

export const DEFAULT_HOUSE: HouseOptions = { size: 'small', roof: 'thatch', porch: false, shutters: '#3b6ea5' };

export interface Building {
  id: number;
  kind: BuildingKind;
  /** Its centre in world units. */
  x: number;
  y: number;
  /** Rotation in radians; the depth axis (local +y) points away from the path it faces. */
  rot: number;
  w: number;
  h: number;
  /** What the player paid for the site, refunded if it is cancelled. */
  paid?: Partial<Resources>;
  progress: number;
  required: number;
  done: boolean;
  familyId?: number;
  house?: HouseOptions;
}

/**
 * A house plot: an oriented box whose front (local -y edge) faces the nearest point of a path.
 * Local +y, (-sin rot, cos rot), runs away from the path, so `h` is the plot's depth and `w` its width along the path.
 */
export interface Plot {
  id: number;
  x: number;
  y: number;
  rot: number;
  w: number;
  h: number;
  pathId: number;
}

export function tileAt(map: GameMap, x: number, y: number): Tile | undefined {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return undefined;
  return map.tiles[y * map.width + x];
}

/** A new map from the seed alone, around the given village clearing: see `terrain.ts` for how the land is laid out. */
export function generateMap(seed: number, clearing: Rect = balance.map.clearing): GameMap {
  const M = balance.map;
  const { tiles, regions, heights, waterLevel, hills } = generateTerrain(seed, M.width, M.height, clearing);
  return { width: M.width, height: M.height, tiles, paths: [], regions, pads: [], heights, waterLevel, hills, seed, clearing: { ...clearing } };
}

export const NEIGHBOURS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
