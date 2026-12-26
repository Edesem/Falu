import { plotUnbuilt } from '../sim/sites';
import { fieldPlaces } from '../sim/fieldShape';
import { slotPoint } from '../sim/slots';
import * as THREE from 'three';
import balance from '../sim/balance.json';
import { buildingObb, constructionStage } from '../sim/building';
import { calendarOf, type Season } from '../sim/calendar';
import { fenceEdges, type Edge } from './fences';
import { BUILDING_SPECS, type Building, type GameMap, shapeHash } from '../sim/map';
import { isDrawn } from '../sim/fieldShape';
import { TIERS } from '../sim/progression';
import { buildVillageSign } from './villageSign';
import { localToWorld, obbCorners, type Obb } from '../sim/geom';
import type { DecorKind } from '../sim/decor';
import type { Culture, GameState } from '../sim/state';
import { embroideredGoods } from './embroideredGoods';
import type { Home } from './houseStyles';
import { buildHouse } from './house/house';
import { paling } from './house/gates';
import { firewood, well } from './house/yard';
import { HouseMesh, paint } from './house/houseMesh';
import { houseDice, houseLayout, PLOT_FRONT } from '../sim/houseLayout';
import { fonoGlass, litGlass } from './glass';
import { VINE_EARTH, VINE_LEAVES } from './looks';
import { field, plotGround, plotSpots, type Ground } from './crops';
import { carverWorkshop, fishPond, saltWorks, still } from './productBuildings';
import { box, cyl, geo, markShared, mat, part } from './materials';
import { addHall, hallModel } from './hallModel';
import { hash2 } from './noise';
import { buildGreen } from './greenModel';
import { treeLibraryLoaded } from './plantedTrees';
import { greenScale } from '../sim/greenLayout';
import { mergeStatic } from './mergeStatic';
import { freeze } from './staticMatrix';
import { terrainHeight } from '../sim/terrain';
import { groundKey } from './fieldOutline';
import { ownShapes } from './disposeInstances';
import { buildBridge } from './bridgeModel';
import { buildMill } from './mill';
import { buildChurch } from './churches';
import { DARK_WOOD, SNOW, gableRoof, roofMaterial } from './roofs';
import { isChurch } from '../sim/churches';

const WOOD = '#6b4a2e';
const PLASTER = '#f7f3ea';
const RAW_CLAY = '#b99a76';
const PLINTH = '#8d8478';

/**
 * How much bigger than its drawing each small building stands, so its door (0.38) is a little over a grown-up's
 * height (`ADULT_HEIGHT`, 0.345) and the walls match: 1 unit is 5 m, so a door is about 1.9 m.
 * The footprints in balance.json are the same size bigger. The mill is drawn at full size in `mill.ts` instead.
 */
export const BUILDING_SCALE: Partial<Record<Building['kind'], number>> = {
  woodcutterHut: 1.5,
  quarry: 1.7,
  gatherersHut: 1.8,
  spinningHouse: 1.5,
  bakery: 1.7,
  cowshed: 1.7,
  dairy: 1.5,
  pressHouse: 1.5,
  saltWorks: 1.5,
  carverWorkshop: 1.5,
  still: 1.5,
  sheepfold: 2,
  embroideryWorkshop: 1.5,
  storehouse: 1.15,
  well: 1.4,
};

export interface BuildingLook {
  season: Season;
  familyColor?: string;
  inhabited: boolean;
  festive: boolean;
  /** The height a building stands at, where that is not the ground at its middle. */
  standsAt?: number;
  /** How far back the plot of a house runs, where that is not the common depth. */
  plotDepth?: number;
  /** The house needs repair (see `sim/upkeep.ts`). */
  worn?: boolean;
  /** What the family has added to a house, in its culture's colours (see `sim/decor.ts`). */
  decor?: { culture: Culture; kinds: DecorKind[] };
  /** A vineyard whose vines have not yet matured. */
  young?: boolean;
  /** Whose house it is: its people decide how its parts look (see `houseStyles.ts`). */
  home?: Home;
  /** For the embroidery workshop: whose costume file its goods are stitched from (see `embroideredGoods.ts`). */
  stitchers?: string;
}

export { fonoGlass, litGlass };

function window(g: THREE.Object3D, shutters: string, x: number, y: number, z: number, rotY: number, lit: boolean | THREE.Material = false): THREE.Group {
  const w = new THREE.Group();
  w.name = 'window';
  w.position.set(x, y, z);
  w.rotation.y = rotY;
  part(w, box(0.1, 0.12, 0.012), mat('#efe6d6'), 0, 0, 0);
  part(w, box(0.075, 0.095, 0.014), lit === true ? litGlass : lit || mat('#2c3a4a', { rough: 0.25 }), 0, 0, 0.002);
  part(w, box(0.075, 0.008, 0.016), mat('#efe6d6'), 0, 0, 0.004);
  for (const side of [-1, 1]) part(w, box(0.045, 0.12, 0.012), mat(shutters), side * 0.075, 0, 0.004);
  g.add(w);
  return w;
}

/** A low stone shed with cut blocks and a pick leaning on the wall. */
function quarry(g: THREE.Group, look: BuildingLook): void {
  const hw = 0.22;
  const len = 0.46;
  const wallH = 0.28;
  part(g, box(hw * 2, wallH, len), mat('#8f8a80', { flat: true }), 0, wallH / 2, 0);
  gableRoof(g, hw, len, wallH, 0.2, roofMaterial('shingle', look.season), mat('#6b4a2e', { map: 'planks', side: THREE.DoubleSide }), 0.07);
  part(g, box(0.1, 0.225, 0.012), mat(DARK_WOOD, { map: 'planks' }), 0.04, 0.1125, -len / 2 - 0.006).name = 'door';
  for (let i = 0; i < 4; i++) part(g, box(0.12, 0.07, 0.1), mat(i % 2 ? '#a39d92' : '#9b958a', { flat: true }), -0.36, 0.035 + Math.floor(i / 2) * 0.07, -0.1 + (i % 2) * 0.12);
  part(g, box(0.012, 0.012, 0.2), mat('#5a3a20'), 0.3, 0.14, -0.3, [0.5, 0, 0]);
  part(g, box(0.07, 0.025, 0.012), mat('#9aa3aa', { rough: 0.4 }), 0.3, 0.23, -0.37, [0.5, 0, 0]);
}

/** A small wattle hut with baskets of berries by the door. */
function gatherersHut(g: THREE.Group, look: BuildingLook): void {
  const hw = 0.2;
  const len = 0.4;
  const wallH = 0.26;
  part(g, box(hw * 2, wallH, len), mat('#b89a6a', { map: 'planks' }), 0, wallH / 2, 0);
  gableRoof(g, hw, len, wallH, 0.24, roofMaterial('thatch', look.season), mat('#b89a6a', { map: 'planks', side: THREE.DoubleSide }), 0.08);
  part(g, box(0.09, 0.215, 0.012), mat(DARK_WOOD, { map: 'planks' }), 0.04, 0.1075, -len / 2 - 0.006).name = 'door';
  for (const x of [-0.34, -0.24]) {
    part(g, cyl(0.055, 0.045, 0.07, 8), mat('#a77b46'), x, 0.035, -0.3);
    part(g, cyl(0.048, 0.048, 0.01, 8), mat('#b3213b', { rough: 0.4 }), x, 0.075, -0.3);
  }
}

/** The winter spinning house (fonó): a long whitewashed house with a row of windows along its side. */
function spinningHouse(g: THREE.Group, look: BuildingLook): void {
  const hw = 0.3;
  const len = 0.8;
  const wallH = 0.3;
  part(g, box(hw * 2, wallH, len), mat('#ece3d0'), 0, wallH / 2, 0);
  gableRoof(g, hw, len, wallH, 0.3, roofMaterial('thatch', look.season), mat('#ece3d0', { side: THREE.DoubleSide }), 0.09);
  part(g, box(0.1, 0.255, 0.012), mat(DARK_WOOD, { map: 'planks' }), 0, 0.1275, -len / 2 - 0.006).name = 'door';
  for (const z of [-0.2, 0.1, 0.3]) for (const side of [-1, 1]) window(g, '#a83a32', side * (hw + 0.006), 0.17, z, (side * Math.PI) / 2, fonoGlass);
}

/** The bakery: a small whitewashed house with a chimney and the round bread oven built on to its side. */
function bakery(g: THREE.Group, look: BuildingLook): void {
  const hw = 0.24;
  const len = 0.5;
  const wallH = 0.28;
  part(g, box(hw * 2, wallH, len), mat('#ece3d0'), 0, wallH / 2, 0);
  gableRoof(g, hw, len, wallH, 0.24, roofMaterial('thatch', look.season), mat('#ece3d0', { side: THREE.DoubleSide }), 0.08);
  part(g, box(0.1, 0.225, 0.012), mat(DARK_WOOD, { map: 'planks' }), 0, 0.1125, -len / 2 - 0.006).name = 'door';
  window(g, '#8a6440', hw + 0.006, 0.17, 0, Math.PI / 2);
  part(g, box(0.07, 0.3, 0.07), mat('#9a6a4a', { map: 'stone' }), -0.12, 0.38, 0.15);
  part(g, geo('ovenDome', () => new THREE.SphereGeometry(0.13, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2)), mat('#c9a77c', { rough: 0.9 }), -hw - 0.1, 0.02, 0.05);
  part(g, box(0.07, 0.05, 0.012), mat('#2a1f18'), -hw - 0.1, 0.07, -0.07);
}

/** A stack of cheese wheels at (x, z): `n` wheels, one on the other (props for the dairy). */
function cheeseWheels(g: THREE.Object3D, x: number, z: number, n: number, r = 0.045): void {
  for (let i = 0; i < n; i++) {
    part(g, cyl(r, r, 0.03, 12), mat(i % 2 ? '#e3b64a' : '#d9a93a', { rough: 0.7 }), x, 0.015 + i * 0.032, z);
    part(g, cyl(r * 1.005, r * 1.005, 0.008, 12), mat('#b9852c', { rough: 0.8 }), x, 0.006 + i * 0.032, z); // darker rind at the foot of each wheel
  }
}

/** The cowshed: a low timber barn open at the front, with a hay loft and a trough. */
function cowshed(g: THREE.Group, look: BuildingLook): void {
  const hw = 0.3;
  const len = 0.7;
  const wallH = 0.26;
  part(g, box(hw * 2, wallH, len), mat('#9a7048', { map: 'planks' }), 0, wallH / 2, 0.04);
  gableRoof(g, hw, len, wallH, 0.24, roofMaterial('thatch', look.season, 0.9), mat('#6b4a2e', { map: 'planks', side: THREE.DoubleSide }), 0.09);
  part(g, box(0.2, 0.225, 0.012), mat(DARK_WOOD, { map: 'planks' }), 0, 0.1125, -len / 2 + 0.046).name = 'door'; // wide door
  // A trough and a haystack outside.
  part(g, box(0.22, 0.05, 0.07), mat('#7a5a38', { map: 'planks' }), 0.05, 0.025, -0.5);
  part(g, cyl(0.001, 0.09, 0.12, 9), mat(look.season === 'winter' ? '#e8e2cf' : '#d8bd5e'), -0.3, 0.06, -0.48);
}

/** The goose pen: a low wattle fence round trodden ground, a small thatched hut at the back and a trough. */
function goosePen(g: THREE.Group, look: BuildingLook): void {
  const [hw, hd] = [0.76, 0.66];
  const stake = mat('#7a5a38');
  const wattle = new THREE.Group();
  wattle.name = 'wattle';
  // Stakes with two withies woven between them, round all four sides.
  for (const s of [-1, 1]) {
    for (const y of [0.04, 0.08]) {
      part(wattle, box(hw * 2, 0.014, 0.014), mat('#9a7048'), 0, y, s * hd);
      part(wattle, box(0.014, 0.014, hd * 2), mat('#9a7048'), s * hw, y, 0);
    }
    for (let i = 0; i <= 8; i++) part(wattle, box(0.018, 0.11, 0.018), stake, -hw + (i * hw) / 4, 0.055, s * hd);
    for (let i = 1; i < 7; i++) part(wattle, box(0.018, 0.11, 0.018), stake, s * hw, 0.055, -hd + (i * hd) / 3.5);
  }
  g.add(wattle);
  const hut = new THREE.Group();
  hut.name = 'hut';
  hut.position.set(-0.42, 0, 0.36);
  part(hut, box(0.34, 0.14, 0.28), mat('#8a6440', { map: 'planks' }), 0, 0.07, 0);
  gableRoof(hut, 0.17, 0.28, 0.14, 0.13, roofMaterial('thatch', look.season), mat('#6b4a2e', { map: 'planks', side: THREE.DoubleSide }), 0.05);
  part(hut, box(0.08, 0.09, 0.012), mat(DARK_WOOD), 0, 0.045, -0.146); // the low way in
  g.add(hut);
  const trough = new THREE.Group();
  trough.name = 'trough';
  trough.position.set(0.4, 0, -0.38);
  part(trough, box(0.3, 0.045, 0.09), mat('#7a5a38', { map: 'planks' }), 0, 0.023, 0);
  part(trough, box(0.26, 0.006, 0.06), mat(look.season === 'winter' ? '#dfe8ee' : '#3a5563', { rough: 0.2 }), 0, 0.046, 0);
  g.add(trough);
}

/** The dairy: a whitewashed stone house with a small cheese stack by the door. */
function dairy(g: THREE.Group, look: BuildingLook): void {
  const hw = 0.25;
  const len = 0.6;
  const wallH = 0.3;
  part(g, box(hw * 2, wallH, len), mat('#ece3d0'), 0, wallH / 2, 0);
  gableRoof(g, hw, len, wallH, 0.28, roofMaterial('shingle', look.season), mat('#ece3d0', { side: THREE.DoubleSide }), 0.08);
  part(g, box(0.1, 0.255, 0.012), mat(DARK_WOOD, { map: 'planks' }), 0, 0.1275, -len / 2 - 0.006).name = 'door';
  // A shelf of wheels against the front, and a stack on the ground beside the door.
  part(g, box(0.24, 0.015, 0.07), mat('#7a5a38', { map: 'planks' }), 0.18, 0.2, -len / 2 - 0.04).name = 'shelf';
  for (const dx of [0.14, 0.2, 0.26]) part(g, cyl(0.035, 0.035, 0.025, 12), mat('#e3b64a', { rough: 0.7 }), dx, 0.22, -len / 2 - 0.04);
  cheeseWheels(g, -0.3, -len / 2 - 0.06, 3);
}

/**
 * A vineyard: rows of vines tied to stakes, running front to back. Young vines are short and thin with no grapes; old ones
 * are leafy, hang with grapes in autumn and are bare stakes and stems in winter. `fill` is how much has been planted.
 */
function vineyard(g: THREE.Group, b: Building, look: BuildingLook, fill: number): void {
  const vines = new THREE.Group();
  vines.name = 'vines';
  g.add(vines);
  const rows = Math.max(3, Math.round(b.w / 0.45));
  const perRow = Math.max(3, Math.round(b.h / 0.32));
  const planted = Math.ceil(rows * perRow * fill);
  const stakeH = look.young ? 0.16 : 0.26;
  const leaf = VINE_LEAVES[look.season];
  // Each planted row has its strip of dug earth, and old vines a wire to climb along.
  for (let row = 0; row < Math.ceil(planted / perRow); row++) {
    const x = -b.w / 2 + (row + 0.5) * (b.w / rows);
    part(g, box(0.16, 0.01, b.h - 0.1), mat(VINE_EARTH[look.season]), x, 0.005, 0);
    if (!look.young) part(vines, box(0.008, 0.008, b.h - b.h / perRow), mat('#6b5238'), x, stakeH * 0.8, 0);
  }
  for (let i = 0; i < planted; i++) {
    const x = -b.w / 2 + (Math.floor(i / perRow) + 0.5) * (b.w / rows);
    const z = -b.h / 2 + ((i % perRow) + 0.5) * (b.h / perRow);
    part(vines, box(0.016, stakeH, 0.016), mat('#7a5a38'), x, stakeH / 2, z);
    if (!leaf) continue;
    const r = look.young ? 0.04 : 0.085;
    part(vines, geo(`vine${r}`, () => new THREE.IcosahedronGeometry(r, 0)), mat(leaf, { rough: 0.9 }), x, stakeH - r * 0.6, z);
    if (!look.young && look.season === 'autumn') part(vines, geo('grapes', () => new THREE.IcosahedronGeometry(0.038, 0)), mat('#5b2a5e', { rough: 0.6 }), x + 0.06, stakeH - 0.14, z - 0.04);
  }
}

/**
 * An orchard: fruit trees in three rows of three. Young trees are small and bare of fruit; grown ones blossom in spring,
 * hang with fruit in summer and autumn and are bare in winter. `fill` is how much has been planted.
 */
function orchard(g: THREE.Group, b: Building, look: BuildingLook, fill: number): void {
  const trees = new THREE.Group();
  trees.name = 'trees';
  g.add(trees);
  const n = 3;
  const planted = Math.ceil(n * n * fill);
  const trunk = look.young ? 0.14 : 0.28;
  const r = look.young ? 0.11 : 0.27;
  const leaf = look.season === 'autumn' ? '#8f8a2e' : look.season === 'spring' ? '#6f9e42' : '#4f8a34';
  for (let i = 0; i < planted; i++) {
    const x = -b.w / 2 + (Math.floor(i / n) + 0.5) * (b.w / n);
    // The rows stand back from the front, where the growers work (`slotPoint`).
    const z = b.h * (-0.15 + (i % n) * 0.27);
    part(trees, cyl(0.025, 0.035, trunk, 6), mat('#6b4a30'), x, trunk / 2, z);
    if (look.season === 'winter') {
      for (const lean of [-0.6, 0.6]) part(trees, box(0.014, r, 0.014), mat('#6b4a30'), x - lean * r * 0.3, trunk + r * 0.3, z, [0, 0, lean]);
      continue;
    }
    part(trees, geo(`crown${r}`, () => new THREE.IcosahedronGeometry(r, 1)), mat(leaf, { rough: 0.9 }), x, trunk + r * 0.7, z);
    if (look.young) continue;
    // Blossom in spring; apples and plums, row about, the rest of the warm year.
    const spring = look.season === 'spring';
    const dot = spring ? '#f3e6e8' : i % 2 ? '#c0392b' : '#6b2d6e';
    for (const [dx, dy, dz] of [[0.9, 0, 0.1], [-0.7, -0.4, 0.5], [0, -0.3, -0.95], [-0.5, 0.5, -0.6], [0.3, 0.9, 0.2], [0.3, 0.2, 0.92]]) {
      part(trees, geo('orchardFruit', () => new THREE.IcosahedronGeometry(0.035, 0)), mat(dot, { rough: 0.6 }), x + dx * r, trunk + r * 0.7 + dy * r, z + dz * r);
    }
  }
}

/** Many of one shape, each at its own place (and, given an angle, leaning). */
function many(parent: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, at: [number, number, number, number?][]): void {
  if (!at.length) return;
  const inst = new THREE.InstancedMesh(geometry, material, at.length);
  const m = new THREE.Matrix4();
  at.forEach(([x, y, z, lean = 0], i) => inst.setMatrixAt(i, m.makeRotationZ(lean).setPosition(x, y, z)));
  inst.castShadow = true;
  inst.receiveShadow = true;
  parent.add(inst);
}

/** A vineyard drawn in any shape: rows of vines along its longest side. */
function drawnVineyard(g: THREE.Group, b: Building, look: BuildingLook, fill: number, ground: Ground): void {
  const vines = new THREE.Group();
  vines.name = 'vines';
  g.add(vines);
  const spots = plotSpots(b, 0.32, 0.45, 0.12, 2400);
  const planted = spots.slice(0, Math.ceil(spots.length * fill));
  const stakeH = look.young ? 0.16 : 0.26;
  const leaf = VINE_LEAVES[look.season];
  many(g, box(0.34, 0.01, 0.16), mat(VINE_EARTH[look.season]), planted.map(({ x, z }) => [x, ground(x, z) + 0.008, z]));
  many(vines, box(0.016, stakeH, 0.016), mat('#7a5a38'), planted.map(({ x, z }) => [x, ground(x, z) + stakeH / 2, z]));
  if (!look.young) many(vines, box(0.32, 0.008, 0.008), mat('#6b5238'), planted.map(({ x, z }) => [x, ground(x, z) + stakeH * 0.8, z]));
  if (!leaf) return;
  const r = look.young ? 0.04 : 0.085;
  many(vines, geo(`vine${r}`, () => new THREE.IcosahedronGeometry(r, 0)), mat(leaf, { rough: 0.9 }), planted.map(({ x, z }) => [x, ground(x, z) + stakeH - r * 0.6, z]));
  if (!look.young && look.season === 'autumn')
    many(vines, geo('grapes', () => new THREE.IcosahedronGeometry(0.038, 0)), mat('#5b2a5e', { rough: 0.6 }), planted.map(({ x, z }) => [x + 0.06, ground(x, z) + stakeH - 0.14, z - 0.04]));
}

/** An orchard drawn in any shape: trees in rows, a spot left clear where each grower stands. */
function drawnOrchard(g: THREE.Group, b: Building, look: BuildingLook, fill: number, ground: Ground): void {
  const trees = new THREE.Group();
  trees.name = 'trees';
  g.add(trees);
  const [c, s] = [Math.cos(b.rot), Math.sin(b.rot)];
  // Only the first few: finding every spot of a great orchard takes far too long.
  const stands = Array.from({ length: Math.min(fieldPlaces(b), 16) }, (_, i) => {
    const [x, y] = slotPoint(b, i);
    return [(x - b.x) * c + (y - b.y) * s, (y - b.y) * c - (x - b.x) * s];
  });
  const all = plotSpots(b, 0.9, 0.9, 0.2, 700);
  const clear = all.filter((p) => stands.every(([x, z]) => Math.hypot(p.x - x, p.z - z) > 0.25));
  const spots = clear.length ? clear : all;
  const planted = spots.slice(0, Math.ceil(spots.length * fill));
  const trunk = look.young ? 0.14 : 0.28;
  const r = look.young ? 0.11 : 0.27;
  const leaf = look.season === 'autumn' ? '#8f8a2e' : look.season === 'spring' ? '#6f9e42' : '#4f8a34';
  many(trees, cyl(0.025, 0.035, trunk, 6), mat('#6b4a30'), planted.map(({ x, z }) => [x, ground(x, z) + trunk / 2, z]));
  if (look.season === 'winter') {
    for (const lean of [-0.6, 0.6]) many(trees, box(0.014, r, 0.014), mat('#6b4a30'), planted.map(({ x, z }) => [x - lean * r * 0.3, ground(x, z) + trunk + r * 0.3, z, lean]));
    return;
  }
  const crown = (x: number, z: number) => ground(x, z) + trunk + r * 0.7;
  many(trees, geo(`crown${r}`, () => new THREE.IcosahedronGeometry(r, 1)), mat(leaf, { rough: 0.9 }), planted.map(({ x, z }) => [x, crown(x, z), z]));
  if (look.young) return;
  const dots = [[0.9, 0, 0.1], [-0.7, -0.4, 0.5], [0, -0.3, -0.95], [-0.5, 0.5, -0.6], [0.3, 0.9, 0.2], [0.3, 0.2, 0.92]];
  const spring = look.season === 'spring';
  // Blossom in spring; apples and plums, tree about, the rest of the warm year.
  for (const odd of [0, 1]) {
    const at = planted.filter((_, i) => i % 2 === odd).flatMap(({ x, z }) => dots.map(([dx, dy, dz]): [number, number, number] => [x + dx * r, crown(x, z) + dy * r, z + dz * r]));
    many(trees, geo('orchardFruit', () => new THREE.IcosahedronGeometry(0.035, 0)), mat(spring ? '#f3e6e8' : odd ? '#c0392b' : '#6b2d6e', { rough: 0.6 }), at);
  }
}

/** A reed bed drawn in any shape: wet ground thick with reeds. */
function drawnReedBed(g: THREE.Group, b: Building, look: BuildingLook, fill: number, ground: Ground): void {
  const winter = look.season === 'winter';
  g.add(plotGround(b, winter ? '#cfe0ea' : '#4f6b4a', ground));
  const reeds = new THREE.Group();
  reeds.name = 'reeds';
  g.add(reeds);
  const spots = plotSpots(b, 0.17, 0.17, 0.08, 9000);
  const planted = spots.slice(0, Math.ceil(spots.length * fill));
  if (!planted.length) return;
  const color = winter ? '#cdb98a' : look.season === 'autumn' ? '#b9a05a' : '#6f9a45';
  const blades = new THREE.InstancedMesh(geo('reed', () => new THREE.ConeGeometry(1, 1, 4)), mat(color, { flat: true }), planted.length);
  const tips: [number, number, number][] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  planted.forEach(({ x, z, rand }, i) => {
    const h = 0.35 + rand(3) * 0.3;
    const [px, pz] = [x + (rand(1) - 0.5) * 0.12, z + (rand(2) - 0.5) * 0.12];
    q.setFromEuler(e.set((rand(4) - 0.5) * 0.25, 0, (rand(5) - 0.5) * 0.25));
    blades.setMatrixAt(i, m.compose(new THREE.Vector3(px, ground(px, pz) + h / 2, pz), q, new THREE.Vector3(0.018, h, 0.018)));
    if (rand(6) < 0.25 && !winter) tips.push([px, ground(px, pz) + h * 0.82, pz]);
  });
  blades.castShadow = true;
  blades.receiveShadow = true;
  reeds.add(blades);
  many(reeds, geo('cattailTip', () => new THREE.CapsuleGeometry(0.012, 0.036, 2, 6)), mat('#6b4426'), tips);
}

/** The press house: a low stone house over its cellar, with a wine press and barrels outside. */
function pressHouse(g: THREE.Group, look: BuildingLook): void {
  const hw = 0.27;
  const len = 0.6;
  const wallH = 0.3;
  part(g, box(hw * 2, wallH, len), mat('#a9a093', { map: 'stone' }), 0, wallH / 2, 0);
  gableRoof(g, hw, len, wallH, 0.26, roofMaterial('shingle', look.season), mat('#ece3d0', { side: THREE.DoubleSide }), 0.08);
  part(g, box(0.11, 0.255, 0.012), mat(DARK_WOOD, { map: 'planks' }), 0, 0.1275, -len / 2 - 0.006).name = 'door';
  // Barrels lying beside the door, and the press: a tub with its screw and beam.
  for (const [x, y] of [[0.16, 0.05], [0.25, 0.05], [0.205, 0.125]] as const) {
    part(g, cyl(0.047, 0.047, 0.12, 10), mat('#8a5a30', { map: 'planks' }), x, y, -len / 2 - 0.08, [Math.PI / 2, 0, 0]);
  }
  part(g, cyl(0.08, 0.07, 0.09, 10), mat('#7a5232', { map: 'planks' }), -0.2, 0.045, -len / 2 - 0.1);
  part(g, cyl(0.012, 0.012, 0.14, 6), mat(DARK_WOOD), -0.2, 0.15, -len / 2 - 0.1);
  part(g, box(0.18, 0.02, 0.025), mat(DARK_WOOD), -0.2, 0.2, -len / 2 - 0.1);
}

/** The sheepfold: a low timber shed with a wattle pen beside it, and a few woolly sheep in the pen. */
function sheepfold(g: THREE.Group, look: BuildingLook): void {
  const hw = 0.2;
  const len = 0.45;
  const wallH = 0.22;
  const shedX = -0.28;
  part(g, box(hw * 2, wallH, len), mat('#8a6440', { map: 'logs' }), shedX, wallH / 2, 0);
  gableRoof(g, hw, len, wallH, 0.2, roofMaterial('thatch', look.season), mat('#6b4a2e', { map: 'planks', side: THREE.DoubleSide }), 0.07);
  part(g, box(0.09, 0.192, 0.012), mat(DARK_WOOD, { map: 'planks' }), shedX + hw + 0.006, 0.096, 0, [0, Math.PI / 2, 0]).name = 'door';
  // The pen: wattle rails round a square of trampled ground.
  const fence = mat('#9a7048');
  const px = 0.2;
  const half = 0.3;
  for (const s of [-1, 1]) {
    part(g, box(half * 2, 0.012, 0.012), fence, px, 0.07, s * half);
    part(g, box(half * 2, 0.012, 0.012), fence, px, 0.13, s * half);
    part(g, box(0.012, 0.012, half * 2), fence, px + s * half, 0.07, 0);
    part(g, box(0.012, 0.012, half * 2), fence, px + s * half, 0.13, 0);
  }
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1]] as const) part(g, box(0.02, 0.16, 0.02), fence, px + x * half, 0.08, z * half);
  for (const [x, z] of [[-0.08, -0.1], [0.08, 0.12], [0.02, 0.0]] as const) {
    const fleece = part(g, new THREE.SphereGeometry(0.055, 8, 6), mat('#efe9dc'), px + x, 0.07, z);
    fleece.scale.set(1.25, 0.9, 0.9);
    part(g, box(0.035, 0.035, 0.035), mat('#3a332c'), px + x + 0.07, 0.085, z);
  }
}

/** The embroidery workshop: a whitewashed house with stitched cloths under its windows and a pillow by its door. */
function embroideryWorkshop(g: THREE.Group, look: BuildingLook): void {
  const hw = 0.25;
  const len = 0.6;
  const wallH = 0.3;
  part(g, box(hw * 2, wallH, len), mat('#ece3d0'), 0, wallH / 2, 0);
  gableRoof(g, hw, len, wallH, 0.26, roofMaterial('thatch', look.season), mat('#ece3d0', { side: THREE.DoubleSide }), 0.08);
  part(g, box(0.1, 0.255, 0.012), mat(DARK_WOOD, { map: 'planks' }), 0, 0.1275, -len / 2 - 0.006).name = 'door';
  const windows = [-0.18, 0.04, 0.2];
  for (const z of windows) for (const side of [-1, 1]) window(g, '#a83a32', side * (hw + 0.006), 0.19, z, (side * Math.PI) / 2);
  embroideredGoods(g, look.stitchers ?? 'hungarian', hw, len, windows);
}

function woodcutterHut(g: THREE.Group, look: BuildingLook): void {
  const hw = 0.22;
  const len = 0.5;
  const wallH = 0.3;
  part(g, box(hw * 2, wallH, len), mat('#8a6440', { map: 'logs' }), 0, wallH / 2, 0);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const)
    part(g, box(0.05, wallH + 0.02, 0.05), mat('#6b4a2e', { map: 'logs' }), x * hw, wallH / 2, z * (len / 2));
  gableRoof(g, hw, len, wallH, 0.26, roofMaterial('shingle', look.season), mat('#6b4a2e', { map: 'planks', side: THREE.DoubleSide }), 0.08);
  part(g, box(0.1, 0.255, 0.012), mat(DARK_WOOD, { map: 'planks' }), 0.04, 0.1275, -len / 2 - 0.006).name = 'door';
  // Woodpile and chopping block.
  const m = new HouseMesh(11);
  m.placed([-hw - 0.1, 0, 0.02], () => firewood(m, { long: 0.42, high: 0.22, tone: paint('#a59a8c', 1, 1.75), lid: true }), Math.PI / 2);
  m.finish(g, 1, look.season === 'winter');
  part(g, cyl(0.06, 0.065, 0.08, 9), mat('#8a6440'), 0.3, 0.04, -0.32);
  part(g, box(0.012, 0.012, 0.14), mat('#5a3a20'), 0.3, 0.12, -0.32, [0.6, 0, 0]);
  part(g, box(0.06, 0.04, 0.012), mat('#9aa3aa', { rough: 0.4 }), 0.3, 0.085, -0.38, [0.6, 0, 0]);
}

/** The well on the street: a sweep or a windlass under a little roof, whichever this spot was dealt, with a trough for the animals. */
function villageWell(g: THREE.Group, b: Building, winter: boolean): void {
  const m = new HouseMesh(Math.floor(houseDice(b, 40) * 2 ** 31));
  const kind = houseDice(b, 41) < 0.5 ? 'sweep' : 'windlass';
  // A sweep reaches out to one side, so its shaft is off the middle of the ground it stands on.
  m.placed(kind === 'sweep' ? [-0.23, 0, 0.1] : [0, 0, 0.06], () => well(m, kind, winter, true));
  m.finish(g, 1, winter);
  g.userData.parts = m.parts;
}

function storehouse(g: THREE.Group, look: BuildingLook): void {
  // A timber barn on stone feet.
  const hw = 0.28;
  const len = 0.7;
  const wallH = 0.42;
  for (const x of [-1, 1]) for (const z of [-1, 0, 1]) part(g, box(0.06, 0.06, 0.06), mat(PLINTH, { map: 'stone' }), x * (hw - 0.03), 0.03, z * (len / 2 - 0.03));
  part(g, box(hw * 2, wallH - 0.06, len), mat('#a77b50', { map: 'planks' }), 0, 0.06 + (wallH - 0.06) / 2, 0);
  for (const z of [-1, 1]) {
    part(g, box(hw * 2 + 0.01, 0.025, 0.02), mat(DARK_WOOD), 0, wallH * 0.55, z * (len / 2 + 0.005));
    part(g, box(0.025, wallH - 0.06, 0.02), mat(DARK_WOOD), 0, 0.06 + (wallH - 0.06) / 2, z * (len / 2 + 0.005));
  }
  part(g, box(0.24, 0.335, 0.015), mat('#7a5232', { map: 'planks' }), 0, 0.2275, -len / 2 - 0.012).name = 'door';
  part(g, box(0.24, 0.02, 0.018), mat(DARK_WOOD), 0, 0.19, -len / 2 - 0.02, [0, 0, 0.8]);
  gableRoof(g, hw, len, wallH, 0.38, roofMaterial('shingle', look.season), mat('#7a5232', { map: 'planks', side: THREE.DoubleSide }), 0.09);
  // Sacks and a barrel by the door.
  part(g, cyl(0.05, 0.05, 0.12, 10), mat('#8a5a32', { map: 'planks' }), 0.24, 0.06, -0.42);
  part(g, new THREE.SphereGeometry(0.06, 8, 6), mat('#d8c8a0'), -0.22, 0.05, -0.42);
}

/** The village's barn, which grows into a town hall with the village's tier: the Blender model, or a plain stand-in until it has loaded. */
function villageHall(g: THREE.Group, look: BuildingLook, tier: number): void {
  const winter = look.season === 'winter';
  const snow = mat(SNOW, { rough: 0.8 });
  const model = hallModel();
  if (model) {
    // The wood's and the roofs' colours are in the model.
    const baked = mat('#ffffff', { vertex: true });
    const roof = winter ? snow : baked;
    addHall(g, model, tier, {
      thatch: roof,
      shingle: roof,
      tile: roof,
      boards: baked,
      stonework: baked,
      plaster: mat('#ece4d0'),
      trim: mat('#faf6ec'),
      ochre: mat('#dfb873'),
      darkwood: mat(DARK_WOOD),
      wood: mat(WOOD),
      green: mat('#4f6b52'),
      glass: litGlass,
      copper: mat('#6f9a86', { rough: 0.6 }),
      metal: mat('#c9a24a', { rough: 0.4 }),
      dial: mat('#f3ecd8'),
      hay: mat('#cdb068'),
      sack: mat('#a8946d'),
    });
    g.userData.model = `villagehall-${tier}`;
    return;
  }
  const grand = tier >= 2;
  const hw = 0.8;
  const len = 2.2;
  const wallH = 0.55 + tier * 0.15;
  const body = new THREE.Group();
  body.rotation.y = Math.PI / 2; // the ridge runs along the street
  g.add(body);
  part(body, box(hw * 2 + 0.04, 0.1, len + 0.04), mat(PLINTH, { map: 'stone' }), 0, 0.05, 0);
  part(body, box(hw * 2, wallH, len), grand ? mat(PLASTER, { map: 'plaster' }) : mat('#a77b50', { map: 'planks' }), 0, wallH / 2, 0);
  part(g, box(0.6, 0.5, 0.03), mat('#7a5232', { map: 'planks' }), 0, 0.25, -hw - 0.012).name = 'door';
  gableRoof(body, hw, len, wallH, 0.75, roofMaterial(tier === 0 ? 'thatch' : 'shingle', look.season), mat('#7a5232', { map: 'planks', side: THREE.DoubleSide }), 0.09);
}

function reedBed(g: THREE.Group, b: Building, look: BuildingLook, fill: number): void {
  const winter = look.season === 'winter';
  part(g, box(b.w - 0.2, 0.03, b.h - 0.2), mat(winter ? '#cfe0ea' : '#4f6b4a', { rough: 0.4 }), 0, 0.015, 0).castShadow = false;
  const n = Math.round(110 * fill);
  if (!n) return;
  const blade = geo('reed', () => new THREE.ConeGeometry(1, 1, 4));
  const color = winter ? '#cdb98a' : look.season === 'autumn' ? '#b9a05a' : '#6f9a45';
  const inst = new THREE.InstancedMesh(blade, mat(color, { flat: true }), n);
  const tops = new THREE.InstancedMesh(geo('cattail', () => new THREE.CapsuleGeometry(1, 3, 2, 6)), mat('#6b4426'), n);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (let i = 0; i < n; i++) {
    const x = (hash2(i, 1, b.id) - 0.5) * (b.w - 0.25);
    const z = (hash2(i, 2, b.id) - 0.5) * (b.h - 0.25);
    const h = 0.35 + hash2(i, 3) * 0.3;
    q.setFromEuler(e.set((hash2(i, 4) - 0.5) * 0.25, 0, (hash2(i, 5) - 0.5) * 0.25));
    m.compose(new THREE.Vector3(x, h / 2, z), q, new THREE.Vector3(0.018, h, 0.018));
    inst.setMatrixAt(i, m);
    const show = hash2(i, 6) < 0.25 && !winter ? 0.012 : 0;
    m.compose(new THREE.Vector3(x, h * 0.82, z), q, new THREE.Vector3(show, show, show));
    tops.setMatrixAt(i, m);
  }
  inst.castShadow = true;
  // Receiving shadows lets the sunlit rim know when the reeds stand in shade.
  inst.receiveShadow = tops.receiveShadow = true;
  g.add(inst, tops);
}

function clayPit(g: THREE.Group, look: BuildingLook, fill: number): void {
  const winter = look.season === 'winter';
  const pit = geo('pit', () => new THREE.CylinderGeometry(0.62, 0.45, 0.12, 14, 1, true));
  part(g, pit, mat(winter ? '#d8d2ca' : '#9c6a3c', { side: THREE.DoubleSide }), 0, -0.04, 0).castShadow = false;
  part(g, geo('pitfloor', () => new THREE.CircleGeometry(0.45, 14)), mat(winter ? '#e4e0da' : '#8a5a30'), 0, -0.095, 0, [-Math.PI / 2, 0, 0]);
  if (fill < 0.4) return;
  // Spoil heap and drying bricks.
  part(g, geo('heap', () => new THREE.SphereGeometry(0.25, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2)), mat(winter ? SNOW : '#b07a45', { flat: true }), 0.62, 0, -0.55).scale.set(1, 0.6, 0.8);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 4; j++) part(g, box(0.08, 0.04, 0.05), mat('#b5683a'), -0.65 + j * 0.1, 0.02 + i * 0.045, 0.62 - (i % 2) * 0.02);
  part(g, box(0.5, 0.02, 0.08), mat(WOOD, { map: 'planks' }), 0.1, 0.03, 0.55, [0, 0.4, 0]);
}

/** The green: its tree, stage and benches, sized to the footprint. Its worn ring and short grass are the ground's own (`greenGround.ts`). */
function green(g: THREE.Group, b: Building, look: BuildingLook): void {
  if (!b.done) return;
  const model = buildGreen(look.season);
  model.scale.setScalar(greenScale(b));
  g.add(model);
}

/** Builders' work in progress: foundations, frame, rafters, then whitewash. */
function site(g: THREE.Group, b: Building, look: BuildingLook): void {
  const f = b.progress / b.required;
  const stage = constructionStage(b);
  const hw = b.kind === 'woodcutterHut' ? 0.22 : 0.27;
  const len = b.kind === 'woodcutterHut' ? 0.5 : 0.76;
  const wallH = 0.38;
  const s = new THREE.Group();
  s.name = 'site';
  g.add(s);
  // Foundation stones.
  const stone = mat(PLINTH, { map: 'stone' });
  part(s, box(hw * 2 + 0.02, 0.06, 0.05), stone, 0, 0.03, -len / 2);
  part(s, box(hw * 2 + 0.02, 0.06, 0.05), stone, 0, 0.03, len / 2);
  part(s, box(0.05, 0.06, len), stone, -hw, 0.03, 0);
  part(s, box(0.05, 0.06, len), stone, hw, 0.03, 0);
  // Materials waiting to be used.
  for (let i = 0; i < 3; i++) part(s, cyl(0.025, 0.025, 0.4, 6), mat('#9a7048'), hw + 0.16, 0.025 + i * 0.045, 0, [Math.PI / 2, 0, 0]);
  part(s, cyl(0.06, 0.06, 0.3, 8), mat('#c9a463', { map: 'thatch' }), -hw - 0.15, 0.06, 0.1, [Math.PI / 2, 0, 0]);
  if (stage === 'foundation') {
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) part(s, box(0.02, 0.14, 0.02), mat('#c8b28a'), x * (hw + 0.04), 0.07, z * (len / 2 + 0.04));
    return;
  }
  // Timber frame posts.
  const post = mat('#7a5232');
  for (const x of [-1, 1]) for (const z of [-1, 0, 1]) part(s, box(0.035, wallH, 0.035), post, x * hw, wallH / 2, z * (len / 2));
  const wallFill = stage === 'walls' ? (f - 0.25) / 0.25 : 1;
  const wallH2 = Math.max(0.04, (wallH - 0.06) * wallFill);
  part(s, box(hw * 2 - 0.02, wallH2, len - 0.02), mat(RAW_CLAY), 0, 0.06 + wallH2 / 2, 0);
  if (stage === 'whitewash') {
    const ww = (f - 0.75) / 0.25;
    const h = Math.max(0.02, (wallH - 0.06) * ww);
    part(s, box(hw * 2, h, len), mat(PLASTER, { map: 'plaster' }), 0, 0.06 + h / 2, 0);
  }
  // Scaffolding on one side.
  const pole = mat('#a8875c');
  for (const z of [-len / 2, len / 2]) part(s, cyl(0.01, 0.01, wallH + 0.25, 5), pole, -hw - 0.1, (wallH + 0.25) / 2, z);
  part(s, box(0.08, 0.012, len), mat(WOOD, { map: 'planks' }), -hw - 0.07, wallH * 0.6, 0);
  if (stage === 'walls') return;
  // Rafters, then roof covering.
  const rise = 0.4;
  const angle = Math.atan2(rise, hw);
  const rl = Math.hypot(hw + 0.05, rise);
  for (let i = 0; i < 5; i++) {
    const z = -len / 2 + (i * len) / 4;
    for (const side of [-1, 1])
      part(s, box(rl, 0.02, 0.02), post, side * (Math.cos(angle) * rl / 2), wallH + rise - (Math.sin(angle) * rl) / 2, z, [0, 0, -side * angle]);
  }
  const cover = stage === 'roof' ? Math.max(0.05, (f - 0.5) / 0.25) : 1;
  gableRoof(s, hw, len, wallH, rise, roofMaterial('shingle', look.season), mat('#8a6040', { map: 'planks', side: THREE.DoubleSide }), 0.07, cover);
}

function patchSite(g: THREE.Group, b: Building): void {
  // Pegs and a string mark out the ground.
  const hw = b.w / 2 - 0.08;
  const hd = b.h / 2 - 0.08;
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) part(g, box(0.025, 0.12, 0.025), mat('#c8b28a'), x * hw, 0.06, z * hd);
  const rope = mat('#efe4c8');
  part(g, box(hw * 2, 0.008, 0.008), rope, 0, 0.1, -hd);
  part(g, box(hw * 2, 0.008, 0.008), rope, 0, 0.1, hd);
  part(g, box(0.008, 0.008, hd * 2), rope, -hw, 0.1, 0);
  part(g, box(0.008, 0.008, hd * 2), rope, hw, 0.1, 0);
}

/** `patchSite` for a drawn field: a peg at every corner and the string round its outline. */
function drawnSite(g: THREE.Group, b: Building, ground: (x: number, z: number) => number): void {
  const [c, s] = [Math.cos(b.rot), Math.sin(b.rot)];
  const rope = mat('#efe4c8');
  for (const ring of b.shape!) {
    const local = ring.map(([x, y]): [number, number] => [(x - b.x) * c + (y - b.y) * s, (y - b.y) * c - (x - b.x) * s]);
    local.forEach((a, i) => {
      const e = local[(i + 1) % local.length];
      part(g, box(0.025, 0.12, 0.025), mat('#c8b28a'), a[0], ground(...a) + 0.06, a[1]);
      // In short lengths, so the string lies with the ground.
      const n = Math.max(1, Math.ceil(Math.hypot(e[0] - a[0], e[1] - a[1]) / 0.5));
      for (let k = 0; k < n; k++) {
        const from = [a[0] + ((e[0] - a[0]) * k) / n, a[1] + ((e[1] - a[1]) * k) / n] as const;
        const to = [a[0] + ((e[0] - a[0]) * (k + 1)) / n, a[1] + ((e[1] - a[1]) * (k + 1)) / n] as const;
        const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
        const flat = Math.hypot(dx, dz);
        const rise = ground(...to) - ground(...from);
        const length = part(g, box(1, 0.008, 0.008), rope, (from[0] + to[0]) / 2, (ground(...from) + ground(...to)) / 2 + 0.1, (from[1] + to[1]) / 2);
        length.rotation.set(0, -Math.atan2(dz, dx), Math.atan2(rise, flat), 'YZX');
        length.scale.x = Math.hypot(flat, rise);
      }
    });
  }
}

/** What tells one tower apart from another: none, standing, or how far up (in tenths). */
export function towerKey(tower: Building['tower']): string {
  if (!tower) return '';
  return tower.builtOn !== undefined ? 'tower' : `tower${Math.floor((tower.progress / balance.tower.points) * 10)}`;
}

export function buildingKey(b: Building, look: BuildingLook): string {
  const f = b.done ? 1 : Math.floor((b.progress / b.required) * 20) / 20;
  return [b.kind, b.rot, b.kind === 'bridge' ? `${b.w}x${b.h}` : '', shapeHash(b.shape), f, look.season, look.familyColor, look.inhabited, look.festive, b.takeDown !== undefined, !!look.young, !!look.worn, towerKey(b.tower), JSON.stringify(b.house), b.plotWidth, b.upgrade ? 'up' : '', look.decor?.kinds.length ? `${look.decor.culture}:${look.decor.kinds.join(',')}` : '', b.kind === 'house' && look.home ? `${look.home.culture}-${look.home.style ?? ''}` : '', b.kind === 'embroideryWorkshop' ? (look.stitchers ?? '') : '', b.kind === 'green' && treeLibraryLoaded() ? 'linden' : ''].join('|');
}

/** A building's model with its plain static parts merged into a few meshes: one per material, not one per plank. */
export function buildingModel(s: GameState, b: Building, look: BuildingLook): THREE.Group {
  const g = buildingModelUnmerged(s, b, look);
  mergeStatic(g);
  return freeze(ownShapes(g));
}

/** The lowest and highest ground under a decoration's footprint (its corners and centre). */
export function decorationGround(map: GameMap, o: Obb): { low: number; high: number } {
  const heights = [...obbCorners(o), [o.x, o.y] as const].map(([x, y]) => terrainHeight(map, x, y));
  return { low: Math.min(...heights), high: Math.max(...heights) };
}

/** A decoration being built: four pegs at the corners of its footprint and a pile of boards that grows with the work. */
function decorationSite(g: THREE.Group, b: Building, fill: number): void {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) part(g, box(0.03, 0.12, 0.03), mat(WOOD), (sx * b.w) / 2, 0.06, (sz * b.h) / 2);
  part(g, box(b.w * 0.8, 0.02 + 0.1 * fill, b.h * 0.6), mat('#a88a5e', { map: 'planks' }), 0, 0.01 + 0.05 * fill, 0);
}

/** The village decorations: small models, each sized from its footprint (`b.w` by `b.h`). */
const DECORATIONS = {
  waysideCross(g: THREE.Group, _b: Building, look: BuildingLook) {
    part(g, box(0.4, 0.05, 0.4), mat(PLINTH, { map: 'stone' }), 0, 0.025, 0);
    part(g, box(0.05, 0.42, 0.05), mat(WOOD), 0, 0.26, 0);
    part(g, box(0.22, 0.05, 0.05), mat(WOOD), 0, 0.38, 0);
    part(g, box(0.16, 0.025, 0.12), look.season === 'winter' ? mat(SNOW) : mat('#7a5236', { map: 'shingle' }), 0, 0.5, 0);
  },
  bench(g: THREE.Group, b: Building, look: BuildingLook) {
    const seat = look.season === 'winter' ? mat(SNOW) : mat('#8a6a45', { map: 'planks' });
    part(g, box(b.w, 0.03, b.h * 0.8), seat, 0, 0.14, 0);
    for (const s of [-1, 1]) part(g, box(0.04, 0.14, b.h * 0.7), mat(DARK_WOOD), s * (b.w / 2 - 0.08), 0.07, 0);
    part(g, box(b.w, 0.08, 0.02), mat('#8a6a45'), 0, 0.24, -b.h * 0.38);
  },
  flowerBed(g: THREE.Group, b: Building, look: BuildingLook) {
    part(g, box(b.w, 0.05, b.h), mat('#5a4030'), 0, 0.025, 0);
    const colours = look.season === 'winter' ? ['#e8eef2'] : ['#d9433b', '#f2c744', '#e07bb0', '#f4f0e6'];
    for (let i = 0; i < 9; i++) {
      const x = (hash2(i, 1) - 0.5) * (b.w - 0.15);
      const z = (hash2(i, 2) - 0.5) * (b.h - 0.15);
      part(g, geo('bloom', () => new THREE.SphereGeometry(0.035, 6, 5)), mat(colours[i % colours.length]), x, 0.08, z);
    }
  },
  fence(g: THREE.Group, b: Building) {
    const n = Math.max(2, Math.round(b.w / 0.3));
    for (let i = 0; i <= n; i++) part(g, box(0.03, 0.2, 0.03), mat('#6b4a2e'), (i / n - 0.5) * b.w, 0.1, 0);
    for (const y of [0.09, 0.16]) part(g, box(b.w, 0.03, 0.02), mat('#8a6a42', { map: 'logs' }), 0, y, 0);
  },
  noticeBoard(g: THREE.Group, b: Building) {
    for (const s of [-1, 1]) part(g, box(0.04, 0.4, 0.04), mat(WOOD), s * (b.w / 2 - 0.05), 0.2, 0);
    part(g, box(b.w, 0.22, 0.03), mat('#8a6a45', { map: 'planks' }), 0, 0.3, 0);
    part(g, box(0.18, 0.12, 0.005), mat(PLASTER), -0.1, 0.3, 0.02);
    part(g, box(0.14, 0.1, 0.005), mat('#e8d9b0'), 0.14, 0.3, 0.02);
  },
  maypole(g: THREE.Group, _b: Building, look: BuildingLook) {
    part(g, cyl(0.025, 0.035, 1.2, 8), mat('#8a6a45', { map: 'logs' }), 0, 0.6, 0);
    part(g, geo('mayCrown', () => new THREE.SphereGeometry(0.07, 8, 6)), mat(look.season === 'winter' ? '#cfd8d0' : '#4f8a3a'), 0, 1.22, 0);
    const ribbons = ['#d9433b', '#f4f0e6', '#3a6ea5', '#f2c744'];
    ribbons.forEach((c, i) => {
      const a = (i / ribbons.length) * Math.PI * 2;
      part(g, box(0.012, 0.5, 0.004), mat(c), Math.cos(a) * 0.06, 0.95, Math.sin(a) * 0.06, [Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3]);
    });
  },
};

/** The ground a building is laid on, for those whose look follows it: a site levelled beside them changes it. */
export function footingKey(map: GameMap, b: Building): string {
  if (isDrawn(b.kind) && b.shape) return groundKey(map, b);
  if (b.kind !== 'house') return '';
  // A house's fence and gate, and what stands in its yard, lie on the ground of its whole plot.
  const [x, y] = localToWorld(b, 0, PLOT_FRONT + balance.map.plotDepth / 2);
  return groundKey(map, { x, y, rot: b.rot, w: houseLayout(b).half * 2, h: balance.map.plotDepth });
}

/** How high the ground is at a point of a building's frame, against where the building stands. */
function groundBy(map: GameMap, b: Building, stands: number): (x: number, z: number) => number {
  const [c, sin] = [Math.cos(b.rot), Math.sin(b.rot)];
  return (x, z) => terrainHeight(map, b.x + x * c - z * sin, b.y + x * sin + z * c) - stands;
}

/** The building assembled part by part, before merging. */
export function buildingModelUnmerged(s: GameState, b: Building, look: BuildingLook): THREE.Group {
  const g = new THREE.Group();
  // Builders level the ground under the footprint, so the building stands at its centre's height.
  g.position.set(b.x, terrainHeight(s.map, b.x, b.y), b.y);
  // The sim's rotation runs from x towards y (clockwise on the map); three.js turns about y the other way round.
  g.rotation.y = -b.rot;
  g.userData = { buildingId: b.id };
  // An old building being taken down is its building site run backwards.
  if (b.takeDown !== undefined) b = { ...b, progress: b.required - b.progress };
  if (b.kind === 'bridge') {
    buildBridge(g, s, b);
    return g;
  }
  const fill = b.done ? 1 : Math.min(1, b.progress / b.required);
  const patch = b.kind === 'field' || b.kind === 'reedBed' || b.kind === 'clayPit' || b.kind === 'green' || b.kind === 'vineyard' || b.kind === 'fishPond' || b.kind === 'orchard';
  if (patch) {
    // Fields lie on the ground as it is: the drawn ones have none levelled under them.
    const ground = groundBy(s.map, b, g.position.y);
    if (!b.done) {
      if (b.shape) drawnSite(g, b, ground);
      else patchSite(g, b);
    }
    // A picture of a field (the ghost, the build menu) stands on no ground of its own.
    if (b.kind === 'field') field(g, b, look.season, fill, b.id < 0 ? undefined : ground);
    else if (b.kind === 'reedBed') {
      if (b.shape) drawnReedBed(g, b, look, fill, ground);
      else reedBed(g, b, look, fill);
    }
    else if (b.kind === 'clayPit') clayPit(g, look, fill);
    else if (b.kind === 'vineyard') {
      if (b.shape) drawnVineyard(g, b, look, fill, ground);
      else vineyard(g, b, look, fill);
    }
    else if (b.kind === 'orchard') {
      if (b.shape) drawnOrchard(g, b, look, fill, ground);
      else orchard(g, b, look, fill);
    }
    else if (b.kind === 'fishPond') fishPond(g, b, look, fill);
    else green(g, b, look);
    return g;
  }
  // A building from an older save keeps the footprint it was built with: draw it no bigger than that box.
  const [w, h] = BUILDING_SPECS[b.kind].size;
  g.scale.setScalar((BUILDING_SCALE[b.kind] ?? 1) * Math.min(1, b.w / w, b.h / h));
  if (BUILDING_SPECS[b.kind].decoration) {
    // No pad levels the ground under a decoration: it stands at the highest ground under it, on a footing to the lowest.
    const { low, high } = decorationGround(s.map, buildingObb(b));
    g.position.y = high;
    // A negative id is a picture (the ghost, the build menu), not standing anywhere. Rounded up, so few boxes are made.
    const drop = Math.ceil((high - low) / 0.02) * 0.02;
    if (b.id >= 0 && drop > 0.02) part(g, box(b.w, drop, b.h), mat(PLINTH, { map: 'stone' }), 0, -drop / 2, 0);
    if (b.done && b.kind === 'villageSign') g.add(...buildVillageSign(s.villageName, TIERS[s.progression.tier].sign).children);
    else if (b.done) DECORATIONS[b.kind as keyof typeof DECORATIONS](g, b, look);
    else decorationSite(g, b, fill);
    return g;
  }
  if (isChurch(b.kind)) buildChurch(g, b, look.season);
  else if (b.kind === 'house') buildHouse(g, b, look, s.map.seed ?? 0, look.standsAt === undefined && b.id < 0 ? undefined : groundBy(s.map, b, look.standsAt ?? g.position.y));
  else if (!b.done) site(g, b, look);
  else if (b.kind === 'woodcutterHut') woodcutterHut(g, look);
  else if (b.kind === 'quarry') quarry(g, look);
  else if (b.kind === 'gatherersHut') gatherersHut(g, look);
  else if (b.kind === 'spinningHouse') spinningHouse(g, look);
  else if (b.kind === 'mill') buildMill(g, roofMaterial('thatch', look.season));
  else if (b.kind === 'bakery') bakery(g, look);
  else if (b.kind === 'cowshed') cowshed(g, look);
  else if (b.kind === 'goosePen') goosePen(g, look);
  else if (b.kind === 'dairy') dairy(g, look);
  else if (b.kind === 'pressHouse') pressHouse(g, look);
  else if (b.kind === 'saltWorks') saltWorks(g, look);
  else if (b.kind === 'carverWorkshop') carverWorkshop(g, look);
  else if (b.kind === 'still') still(g, look);
  else if (b.kind === 'sheepfold') sheepfold(g, look);
  else if (b.kind === 'embroideryWorkshop') embroideryWorkshop(g, look);
  else if (b.kind === 'well') villageWell(g, b, look.season === 'winter');
  else if (b.kind === 'villageHall') villageHall(g, look, s.progression.tier);
  else storehouse(g, look);
  if (!look.inhabited) delete g.userData.smoke;
  return g;
}

/** Fences of split pales around the sides and back of each plot, left out where neighbouring plots share a side. */
export function plotFences(s: GameState, snowy = calendarOf(s.day).season === 'winter'): THREE.Group {
  const g = fenceRun(s.map, fenceEdges(s.plots.filter((p) => !plotUnbuilt(p))), snowy);
  // A plot not built yet shows only its corner stakes.
  const stake = box(0.06, 0.3, 0.06);
  for (const p of s.plots.filter(plotUnbuilt)) {
    for (const [x, z] of obbCorners(p)) {
      const m = new THREE.Mesh(stake, mat('#c9a46a'));
      m.position.set(x, terrainHeight(s.map, x, z) + 0.15, z);
      g.add(m);
    }
  }
  return freeze(g);
}

const fencePieces = new Map<boolean, THREE.Group>();
/** One unit of the fence between plots, made once and drawn wherever one runs. */
function fencePiece(snowy: boolean): THREE.Group {
  let g = fencePieces.get(snowy);
  if (!g) {
    const m = new HouseMesh(23);
    paling(m, paint('#a59f96', 1, 1.6));
    m.finish((g = new THREE.Group()), 1, snowy);
    for (const c of g.children) markShared((c as THREE.Mesh).geometry);
    fencePieces.set(snowy, g);
  }
  return g;
}

/** Fences along the given edges, following the ground. */
export function fenceRun(map: GameMap, edges: readonly Edge[], snowy = false): THREE.Group {
  const g = new THREE.Group();
  // Each fence piece is about one unit long: its middle, its length and the direction it runs in (the ground plane's x, z).
  const segs: { x: number; z: number; len: number; angle: number }[] = [];
  for (const [a, b] of edges) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(len));
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n;
      segs.push({ x: a[0] + (b[0] - a[0]) * f, z: a[1] + (b[1] - a[1]) * f, len: len / n, angle: Math.atan2(b[1] - a[1], b[0] - a[0]) });
    }
  }
  if (!segs.length) return g;
  const [piece] = fencePiece(snowy).children as THREE.Mesh[];
  const fence = new THREE.InstancedMesh(piece.geometry, piece.material, segs.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  segs.forEach(({ x, z, len, angle }, i) => {
    const [dx, dz] = [(Math.cos(angle) * len) / 2, (Math.sin(angle) * len) / 2];
    const [y0, y1] = [terrainHeight(map, x - dx, z - dz), terrainHeight(map, x + dx, z + dz)];
    // Three.js turns about y the other way round from the ground plane's x towards z. Every other piece is turned about, so they do not repeat in step.
    const about = i % 2 ? Math.PI : 0;
    q.setFromEuler(new THREE.Euler(0, about - angle, Math.atan2(y1 - y0, len) * (about ? -1 : 1), 'YXZ'));
    m.compose(new THREE.Vector3(x, (y0 + y1) / 2, z), q, new THREE.Vector3(Math.hypot(len, y1 - y0), 1, 1));
    fence.setMatrixAt(i, m);
  });
  fence.castShadow = fence.receiveShadow = true;
  g.add(fence);
  return g;
}
