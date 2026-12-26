import balance from './balance.json';
import { generateTerrain, type TerrainStyle } from './terrain';
import type { GameNode } from './nodes';
import type { Pt } from './geom';
import type { Rect } from './villagePlan';
import type { HungarianStyle } from './regionalStyles';
import type { Culture, Resources, WorkJob } from './state';
import type { PendingUpgrade } from './houseUpgrades';

/** A closed counter-clockwise polygon in world units: the lake or the clay pit. */
export interface Region {
  kind: 'pond' | 'clay';
  points: [number, number][];
}

/**
 * A river or creek: a meandering centreline sampled about every half unit (rounded to 1e-3), with the stream's width and
 * water surface height at every point. Levels never rise from the source to the mouth. A stream ends at the map's edge, in the lake,
 * or in another stream. Older saves have none.
 */
export interface Stream {
  kind: 'river' | 'creek';
  points: [number, number][];
  widths: number[];
  levels: number[];
}

/** A street: a curve through control points (world units, rounded to 1e-3). The sampled polyline is derived, see `paths.ts`. */
export interface Path {
  id: number;
  points: [number, number][];
  width: number;
  /** Sections (a metre each) the builders have laid so far, from the first point; absent once the whole path is paved. */
  built?: number;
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

/** The deck of a finished bridge: `w` from bank to bank along `rot`, `h` across (see `decks.ts`). */
export interface BridgeDeck {
  /** The bridge it belongs to. */
  ownerId: number;
  x: number;
  y: number;
  rot: number;
  w: number;
  h: number;
}

export interface GameMap {
  width: number;
  height: number;
  /** The village's streets. */
  paths: Path[];
  /** The lake (maps may have none) and the clay pit as polygons. */
  regions: Region[];
  /** Levelled building sites, which `terrainHeight` pulls the ground toward. */
  pads: Pad[];
  /** The decks of the finished bridges. Absent until the first is built. */
  bridges?: BridgeDeck[];
  /** The height lattice, row by row ((width + 1) × (height + 1) values one unit apart), interpolated between its vertices; maps from older saves have none and are flat. */
  heights?: number[];
  /** The lake's water level: its shore sits at this height. Absent when the map has no lake. */
  waterLevel?: number;
  /** The rivers and creeks. Absent on maps from older saves, and on maps that have none. */
  streams?: Stream[];
  /** The share of the map that carries trees, from a bare plain to thick woods; the trees themselves are nodes (see `forestCells`). */
  forestCover?: number;
  /** How high the hills around the map climb (1 is average). */
  hills?: number;
  /** The height where this region's spruce takes over from oak; older saves have none and use `balance.map.treeLine.height`. */
  treeLine?: number;
  /** The seed the map grew from, for the noise of the hills around it. */
  seed?: number;
  /** The level, open ground the starting village sits in; older saves have the old fixed one from balance.json. */
  clearing?: Rect;
}

/** The kinds the player draws in any shape, as open ground priced and staffed by its size. */
export type DrawnKind = 'field' | 'vineyard' | 'orchard' | 'reedBed';

export type BuildingKind =
  | 'house'
  | 'field'
  | 'woodcutterHut'
  | 'reedBed'
  | 'clayPit'
  | 'villageHall'
  | 'storehouse'
  | 'green'
  | 'quarry'
  | 'gatherersHut'
  | 'spinningHouse'
  | 'well'
  | 'mill'
  | 'bakery'
  | 'sheepfold'
  | 'embroideryWorkshop'
  | 'cowshed'
  | 'dairy'
  | 'saltWorks'
  | 'fishPond'
  | 'carverWorkshop'
  | 'orchard'
  | 'still'
  | 'vineyard'
  | 'goosePen'
  | 'pressHouse'
  | 'waysideCross'
  | 'bench'
  | 'flowerBed'
  | 'fence'
  | 'noticeBoard'
  | 'maypole'
  | 'bridge'
  | 'villageSign'
  | 'catholicChurch'
  | 'reformedChurch'
  | 'unitarianChurch'
  | 'lutheranChurch'
  | 'orthodoxChurch'
  | 'greekCatholicChurch';
export const BUILDING_KINDS = Object.keys(balance.buildings) as BuildingKind[];

export type PlacementRule = 'plot' | 'open' | 'amongTrees' | 'nearPond' | 'onClay' | 'nearStreet' | 'onStone' | 'overRiver';

export interface BuildingSpec {
  cost: Partial<Resources>;
  buildPoints: number;
  size: [number, number];
  /** For `amongTrees`: the ground its walls stand on, within its footprint. Only there does a tree stop it. */
  walls?: [number, number];
  rule: PlacementRule;
  jobs?: Partial<Record<WorkJob, number>>;
  storage?: number;
  /** How far from the building its workers reach for nodes to work, in world units. */
  radius?: number;
  /** A village decoration: placed freely, never levels the ground, and the Remove tool takes it back once built. */
  decoration?: boolean;
  /** A church, and what its walls are built of. */
  church?: 'stone' | 'wood';
  /** The village starts with its one: never built, moved or taken down by the player. */
  founding?: boolean;
  /** The player may pick it up and set it down elsewhere at once, for free. Any other building is moved by the builders (see `moveBuilding`). */
  movable?: boolean;
}
export const BUILDING_SPECS = balance.buildings as unknown as Record<BuildingKind, BuildingSpec>;
/** The kinds the player can build. */
export const BUILDABLE_KINDS = BUILDING_KINDS.filter((k) => !BUILDING_SPECS[k].founding);

export interface HouseOptions {
  size: 'small' | 'large';
  roof: 'thatch' | 'shingle';
  porch: boolean;
  shutters: string;
  /** A carved gate at the street (an upgrade; every house shows a plain one otherwise). */
  gate?: boolean;
  /** Whitewash colour name (a key of `balance.houseUpgrades.washColours`); absent means the house's own shade. */
  wash?: string;
  /** Text carved on the gate. */
  inscription?: string;
}
/** The shutter colours a house can be painted. */
export const SHUTTER_COLOURS = ['#3b6ea5', '#2f7d4f', '#a83a32', '#6b4f2a'];

export const DEFAULT_HOUSE: HouseOptions = { size: 'small', roof: 'thatch', porch: false, shutters: '#3b6ea5' };

const shapeHashes = new WeakMap<Pt[][], number>();

/** A field's outline as one number. Shapes are replaced, never edited, so each is read once. */
export function shapeHash(shape: Pt[][] | undefined): number {
  if (!shape) return 0;
  let h = shapeHashes.get(shape);
  if (h === undefined) {
    h = 0x811c9dc5;
    for (const ring of shape) {
      h = Math.imul(h ^ ring.length, 0x01000193);
      for (const [x, y] of ring) h = Math.imul(Math.imul(h ^ Math.round(x * 1000), 0x01000193) ^ Math.round(y * 1000), 0x01000193);
    }
    shapeHashes.set(shape, h);
  }
  return h;
}

/** Changes when any building is turned where it stands or a field is redrawn, which may add no building and no id, for caches to key on. */
export function turnKey(buildings: readonly Pick<Building, 'id' | 'rot' | 'shape'>[]): number {
  return buildings.reduce((h, b) => Math.imul(h ^ Math.imul(b.id, 0x9e3779b1) ^ Math.round(b.rot * 1e6) ^ shapeHash(b.shape), 0x01000193), 0x811c9dc5);
}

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
  /** How wide the plot a house stands on is, which decides where on it the house, its gate and its fences are; absent in older saves. */
  plotWidth?: number;
  /** A field's outline in world units: the outer ring first, then any holes. Absent: the plain box (older saves, `placeBuilding`). Replaced, never edited in place. */
  shape?: Pt[][];
  /** What the player paid for the site, refunded if it is cancelled. */
  paid?: Partial<Resources>;
  /** Stumps and picked-clean bushes cleared for this site, put back if it is cancelled. Absent in older saves (none). */
  cleared?: GameNode[];
  progress: number;
  required: number;
  done: boolean;
  /** An old building the builders are taking down to move it: the id of the site where it goes up again. */
  takeDown?: number;
  /** A moved building waiting to go up: the id and pose of the old one, and what the move cost. */
  moveFrom?: { id: number; x: number; y: number; rot: number; fee: Partial<Resources> };
  /** While it goes up: the work each family has put in, by family id (see `credit.ts`). */
  crew?: Record<number, number>;
  /** When the builders finished it and the family that did most of the work (none if nobody worked). Absent: the village started with it, or it is older than the credit. */
  built?: { day: number; familyId?: number };
  familyId?: number;
  house?: HouseOptions;
  /** The tower the village is raising, or has raised, on this church (see `tower.ts`). */
  tower?: { progress: number; builtOn?: number };
  /** The day this house was last made sound, if not the day it was built (see `upkeep.ts`). */
  repairedOn?: number;
  /** An upgrade or repair the builders are working on at this finished house. */
  upgrade?: PendingUpgrade;
  /** Days of content family life this house has stored up in decorations (see `decor.ts`). Absent: none. */
  pride?: number;
  /** Who the pride was earned by: a new family starts the house bare, and an empty house keeps the look of the last. */
  prideFamily?: number;
  prideCulture?: Culture;
  /** A Hungarian family's regional style (see `regionalStyles.ts`), kept like `prideCulture`. */
  prideStyle?: HungarianStyle;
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
  /** While the plot is only marked out: the work it needs and has had, and what was paid. All absent once it is built. */
  required?: number;
  progress?: number;
  paid?: Partial<Resources>;
}

/** A new map from the seed alone, around the given village clearing: see `terrain.ts` for how the land is laid out. */
export function generateMap(
  seed: number,
  clearing: Rect = balance.map.clearing,
  style?: TerrainStyle,
  size: { width: number; height: number } = balance.map,
): GameMap {
  const { width, height } = size;
  const { regions, streams, heights, waterLevel, forestCover, hills } = generateTerrain(seed, width, height, clearing, style);
  return { width, height, paths: [], regions, streams, pads: [], heights, waterLevel, forestCover, hills, seed, treeLine: style?.treeLine, clearing: { ...clearing } };
}
