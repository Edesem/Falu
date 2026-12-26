import { plotUnbuilt } from '../sim/sites';
import { fieldPlaces } from '../sim/fieldShape';
import { slotPoint } from '../sim/slots';
import * as THREE from 'three';
import balance from '../sim/balance.json';
import { buildingObb, constructionStage } from '../sim/building';
import type { Season } from '../sim/calendar';
import { fenceEdges, type Edge } from './fences';
import { BUILDING_SPECS, type Building, type GameMap, type HouseOptions, shapeHash } from '../sim/map';
import { TIERS } from '../sim/progression';
import { buildNameBoard, buildVillageSign } from './villageSign';
import { obbCorners, type Obb } from '../sim/geom';
import type { DecorKind } from '../sim/decor';
import type { Culture, GameState } from '../sim/state';
import { motifGrid } from './embroidery';
import { embroideredGoods } from './embroideredGoods';
import { stitches } from './figureParts';
import { houseStyleFor, type Home, type HouseStyle } from './houseStyles';
import { DECOR_LOOKS, VINE_EARTH, VINE_LEAVES } from './looks';
import { field, plotGround, plotSpots, type Ground } from './crops';
import { carverWorkshop, fishPond, saltWorks, still } from './productBuildings';
import { box, cyl, geo, markShared, mat, part } from './materials';
import { houseVariety } from './houseVariety';
import { LARGE_HOUSE_EXTRA, LONG_HOUSE, addLongHouse, longHouseModel, longHouseScale, longHouseSpot, thatchShade, usesLongHouse, type LongHouseModel } from './longHouse';
import { addHall, hallModel } from './hallModel';
import { WASH_COLOURS } from '../sim/houseUpgrades';
import { HOUSE_SCALE, porchSetback } from '../sim/doors';
import { hash2 } from './noise';
import { buildGreen } from './greenModel';
import { treeLibraryLoaded } from './plantedTrees';
import { greenScale } from '../sim/greenLayout';
import { mergeStatic } from './mergeStatic';
import { freeze } from './staticMatrix';
import { terrainHeight } from '../sim/terrain';
import { buildBridge } from './bridgeModel';
import { buildMill } from './mill';
import { buildChurch } from './churches';
import { DARK_WOOD, SNOW, gableRoof, hippedRoof, roofMaterial, tint, trapezium } from './roofs';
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

/** Where a house's centre stands along its plot (z), so the street wall of a house `len` long (before scaling) is just behind the fence. */
function houseZ0(len: number): number {
  return -0.4 + (len * HOUSE_SCALE) / 2;
}

/** The wall length of a large house built in code (no model): runs back to just short of the plot's back fence. */
const LARGE_PLAIN_LENGTH = 1.72;

/** Where the side wall's extra window of a large house built in code is. */
const LARGE_WINDOW_Z = 0.5;

/** How far out from the wall a porch's posts stand. */
const PORCH_POSTS_OUT = 0.11;
/** Street gates are drawn this much bigger than their parts say, so a grown-up walks under the beam. */
const GATE_SCALE = 1.3;
/** Where a street gate stands: on the fence line, clear of the eaves and the porch behind it. */
const GATE_Z = -0.49;
/** The bare wood of a gate nobody painted. */
const TIMBER = '#8b6a45';

/** Houses are drawn this much bigger than their wall sizes, so the door (0.265 in code and in the Blender model) is a grown-up's height. */
export { HOUSE_SCALE };

export interface BuildingLook {
  season: Season;
  familyColor?: string;
  inhabited: boolean;
  festive: boolean;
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

/** The fonó's own glass, so its windows can glow on winter evenings while the houses' glow follows the night. */
export const fonoGlass = markShared(new THREE.MeshStandardMaterial({ color: '#2c3a4a', roughness: 0.25, emissive: '#ffb04a', emissiveIntensity: 0 }));
/** Window glass of lived-in houses: it glows with lamplight after dark (the view sets the glow). */
export const litGlass = markShared(new THREE.MeshStandardMaterial({ color: '#2c3a4a', roughness: 0.25, emissive: '#ffb04a', emissiveIntensity: 0 }));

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

const GRIME = '#6f6450';
const DAUB = '#8c6a48';
const PLANK = '#b09468';

/** How much more light a people's own white wall throws back (see `mat`). */
const CLEAR_WHITE = 1.6;

/** A house's roof covering: what it was built with, unless its people have their own. */
const houseRoof = (style: HouseStyle, built: HouseOptions['roof'], season: Season, shade?: number): THREE.Material =>
  roofMaterial(style.covering ? 'shingle' : built, season, shade, style.covering);

/** The house of a family: whitewashed, steep roof with its gable to the street, and its own small differences. */
function house(g: THREE.Group, b: Building, look: BuildingLook, mapSeed: number): void {
  const opts = b.house ?? { size: 'small', roof: 'thatch', porch: false, shutters: '#3b6ea5' };
  const variety = houseVariety(b.id, mapSeed);
  const hs = houseStyleFor(look.home);
  // A worn house has greyed walls and a darkened roof.
  const worn = !!look.worn;
  const weather = (colour: string) => (worn ? `#${new THREE.Color(colour).lerp(new THREE.Color(GRIME), 0.6).getHexString()}` : colour);
  const v = worn ? { ...variety, wall: weather(hs.wall ?? variety.wall), roofTint: variety.roofTint * 0.7 } : { ...variety, wall: hs.wall ?? variety.wall };
  const winter = look.season === 'winter';
  const dl = look.decor && DECOR_LOOKS[look.decor.culture];
  const has = (k: DecorKind) => !!dl && !!look.decor?.kinds.includes(k);
  const shutterColour = has('shutters') ? dl!.shutters : opts.shutters;
  const large = opts.size === 'large';
  // Houses with a porch and a thatched roof are drawn from the Blender model, once it has loaded.
  const model = usesLongHouse(opts, hs) ? longHouseModel() : undefined;
  // A people without the long house builds one in code at its size, so the door is where the game expects it.
  const asLong = !model && !!porchSetback(opts) && hs.longHouse === false;
  const fit = longHouseScale(large);
  const hw = model || asLong ? LONG_HOUSE.hw * fit.x : large ? 0.31 : 0.26;
  // A large house runs back through its plot (see `LARGE_HOUSE_EXTRA`); the model's centre stays where the small one's is.
  const len = model ? LONG_HOUSE.length * fit.z : asLong ? LONG_HOUSE.length + (large ? LARGE_HOUSE_EXTRA : 0) : large ? LARGE_PLAIN_LENGTH : +(0.74 * v.length).toFixed(3);
  // The long shape built in code is narrow and its roof steep: its walls stand a little higher, so the eaves clear a head.
  const tall = (opts.roof === 'thatch' ? hs.roof?.thatchPitch : hs.roof?.shinglePitch) ?? 1;
  const rise = +((large ? 0.44 : 0.4) * v.pitch * tall).toFixed(3);
  // A steeper shingle roof would bring its porch eave down to the rail: the walls rise by as much as it would drop there.
  const lift = !model && !asLong && opts.porch && opts.roof === 'shingle' ? PORCH_POSTS_OUT * (rise / hw) * (1 - 1 / tall) : 0;
  const wallH = model ? model.wallH : asLong ? 0.46 : +((large ? 0.42 : 0.38) + lift).toFixed(3);
  const plinth = 0.07;
  const lit = look.inhabited;
  // The house is drawn bigger than its walls say, so its door is a grown-up's height (see `HOUSE_SCALE`).
  // Its front wall stays behind the street fence and it grows backwards into the plot.
  const S = HOUSE_SCALE;
  const z0 = houseZ0(model ? LONG_HOUSE.length : len) + porchSetback(opts);
  // A carved, roofed gate in the family colour (after Székely gates).
  const gateColour = look.familyColor ?? (opts.gate ? opts.shutters : undefined);
  const gated = has('gate') || !!gateColour;
  const body = new THREE.Group();
  body.name = 'body';
  body.position.z = z0;
  body.scale.setScalar(S);
  g.add(body);
  const painted = !!opts.wash && Object.hasOwn(WASH_COLOURS, opts.wash);
  const wash = painted ? weather(WASH_COLOURS[opts.wash!]) : v.wall;
  // A people's own white is brighter than paint alone: the light and the plaster's grain would dull it to cream.
  const bright = hs.wall && !painted && !worn ? CLEAR_WHITE : undefined;
  const plaster = () => mat(wash, { map: 'plaster', bright });
  if (model) {
    const style = {
      plaster: plaster(),
      plinth: mat(PLINTH, { map: 'stone' }),
      // The thatch's colours are in the model; the shade multiplies them. Snow covers it in winter.
      thatch: winter ? mat(SNOW, { rough: 0.8 }) : mat(tint('#ffffff', thatchShade(v.roofTint)), { vertex: true }),
      darkwood: mat(DARK_WOOD),
      wood: mat(WOOD),
      glass: lit ? litGlass : mat('#2c3a4a', { rough: 0.25 }),
      shutters: mat(shutterColour),
      stone: mat('#9c8a72', { map: 'stone' }),
    };
    addLongHouse(body, model, style, large);
    g.userData.model = 'longhouse';
    const smoke = longHouseSpot(model.smoke, large);
    g.userData.smoke = new THREE.Vector3(smoke.x * S, smoke.y * S, smoke.z * S + z0);
    if (b.upgrade) scaffold(body, hw, len + (large ? LARGE_HOUSE_EXTRA : 0), wallH, large ? LARGE_HOUSE_EXTRA / 2 : 0);
    // Flower boxes under the windows: the street side's by choice of the house, the others once the family has added them.
    for (const w of model.windows) {
      const flowers = has('windowFlowers');
      if (w.face === 'back' || !(flowers || (w.face === 'front' && v.flowerBox))) continue;
      const at = longHouseSpot(w.position, large);
      flowerBox(body, at.x, at.y - 0.08, at.z, winter, b.id, flowers ? dl!.flowers : undefined, w.face === 'front' ? 0 : Math.PI / 2);
    }
  } else {
    part(body, box(hw * 2 + 0.02, plinth, len + 0.02), mat(PLINTH, { map: 'stone' }), 0, plinth / 2, 0);
    part(body, box(hw * 2, wallH - plinth, len), plaster(), 0, plinth + (wallH - plinth) / 2, 0).name = 'wall';
    // A painted band under the eaves, typical of the region.
    part(body, box(hw * 2 + 0.004, 0.025, len + 0.004), mat(weather(opts.shutters)), 0, wallH - 0.04, 0);
    if (hs.facade === 'band') paintedBand(body, hw, len, wallH - 0.0675, weather('#f4efe4'), weather(opts.shutters));
    // A stepped front stands before the gable; over thatch it would not sit right.
    const stepped = hs.facade === 'stepped' && opts.roof !== 'thatch';
    const plastered = hs.facade === 'plasterGable';
    const hip = hs.roof?.hip ?? 0;
    // The street eave stops at the wall behind a stepped front (its edge boards would cut through the steps) or a gate,
    // and under a full hip, whose eave would otherwise hang before the windows.
    const overhang = asLong ? 0.08 : opts.porch ? 0.14 : 0.07;
    const eave = stepped || gated || hip >= 1 ? 0 : overhang;
    const roofing = houseRoof(hs, opts.roof, look.season, v.roofTint);
    const boards = mat('#8a6040', { map: 'planks', side: THREE.DoubleSide });
    // The gate stands close before the corner on its side and hides it, so the eave does not come round there.
    if (hip) hippedRoof(body, hw, len, wallH, rise, roofing, boards, overhang, 1, eave, hip, gated ? [-1] : [-1, 1]);
    else gableRoof(body, hw, len, wallH, rise, roofing, boards, overhang, 1, eave);
    if (winter) {
      // Icicle-ish eave line of snow.
      const front = Math.min(eave, 0.05);
      const edge = hw + overhang - 0.02;
      const edgeY = wallH + 0.04 - (edge - hw) * (rise / hw);
      // Where a corner is carried round (see `hippedRoof`), the line runs out along it.
      for (const side of [-1, 1] as const) {
        const reach = hip >= 1 && (side < 0 || !gated) ? overhang - 0.01 : front;
        part(body, box(0.03, 0.03, +(len + 0.05 + reach).toFixed(3)), mat(SNOW), side * edge, edgeY, (0.05 - reach) / 2).name = 'eaveSnow';
      }
      // A full hip has an eave at each end too.
      if (hip >= 1) {
        part(body, box(+(hw * 2).toFixed(3), 0.03, 0.03), mat(SNOW), 0, wallH + 0.04 - (eave - 0.02) * (rise / hw), -len / 2 - eave + 0.02).name = 'eaveSnow';
        part(body, box(+(edge * 2).toFixed(3), 0.03, 0.03), mat(SNOW), 0, edgeY, len / 2 + overhang - 0.02).name = 'eaveSnow';
      }
    }
    if (stepped) steppedGable(body, hw, len, wallH, rise, plaster(), winter);
    if (plastered) plasterGable(body, hw, len, wallH, rise, hip, overhang, plaster(), roofing);
    // Where the yard side's door and window are: a house of the long one's shape has its door near the street, as the model does.
    const doorZ = asLong ? -len / 2 + 0.21 : len * 0.12;
    const sideZ = asLong ? Math.min(0.15, len * 0.18) : -len * 0.25;
    // Two windows look onto the street, one more on the yard side.
    for (const x of [-0.11, 0.11]) {
      window(body, shutterColour, x, wallH * 0.6, -len / 2 - 0.007, Math.PI, lit);
      if (v.flowerBox || has('windowFlowers')) flowerBox(body, x, wallH * 0.6 - 0.08, -len / 2 - 0.03, winter, b.id, has('windowFlowers') ? dl!.flowers : undefined);
    }
    window(body, shutterColour, hw + 0.007, wallH * 0.6, sideZ, Math.PI / 2, lit);
    window(body, shutterColour, -hw - 0.007, wallH * 0.6, 0.05, -Math.PI / 2, lit);
    if (has('windowFlowers')) {
      flowerBox(body, hw + 0.03, wallH * 0.6 - 0.08, sideZ, winter, b.id, dl!.flowers, Math.PI / 2);
      flowerBox(body, -hw - 0.03, wallH * 0.6 - 0.08, 0.05, winter, b.id, dl!.flowers, Math.PI / 2);
    }
    // Door on the yard side.
    part(body, box(0.012, 0.265, 0.11), mat(DARK_WOOD, { map: 'planks' }), hw + 0.006, plinth + 0.1325, doorZ).name = 'door';
    // Chimney, somewhere along the ridge.
    const chimY = wallH + rise * 0.8;
    // Nearer the middle where the roof's ends slope away.
    const chimZ = len * 0.3 * v.chimney * (1 - hip / 2);
    part(body, box(0.07, 0.22, 0.07), mat(winter ? '#e8e4de' : '#d9d2c4', { map: 'plaster' }), 0.08, chimY, chimZ).name = 'chimney';
    part(body, box(0.09, 0.025, 0.09), mat('#8a7f72'), 0.08, chimY + 0.12, chimZ);
    g.userData.smoke = new THREE.Vector3(0.08 * S, (chimY + 0.16) * S, chimZ * S + z0);
    if (b.upgrade) scaffold(body, hw, len, wallH);
    if (opts.porch) {
      // Tornác: a columned porch along the yard side. It reaches past the door, which the long shape has near the street.
      const from = Math.min(-len * 0.35, doorZ - 0.08);
      const to = len * 0.45;
      const [mid, long] = [(from + to) / 2, to - from];
      // The long shape is narrow and its roof low, so its posts stand a little nearer the wall.
      const x = hw + (asLong ? 0.065 : PORCH_POSTS_OUT);
      part(body, box(0.12, 0.04, +long.toFixed(3)), mat('#9c8a72', { map: 'stone' }), x - 0.04, 0.02, mid).name = 'porch';
      const carved = hs.porch === 'carvedPosts';
      // The roof has fallen this far by the posts, which hold it up and go no higher.
      const postHeight = +(wallH - (x - hw) * (rise / hw) - 0.04).toFixed(3);
      // No post stands before the door or the window.
      const openings = [[doorZ, 0.085], [sideZ, 0.125], ...(large ? [[LARGE_WINDOW_Z, 0.125]] : [])];
      // A short porch has room for three.
      for (const z of postSpots(from + 0.02, to - 0.02, openings, long < 0.75 ? 3 : 4)) {
        if (carved) carvedPost(body, x, z, postHeight);
        else part(body, cyl(0.016, 0.02, postHeight, 6), mat('#7a5232'), x, 0.04 + postHeight / 2, z).name = 'porchPost';
      }
      // Carved posts stand on a timber sill with no rail; the others have one along them.
      if (carved) part(body, box(0.036, 0.028, +long.toFixed(3)), mat(DARK_WOOD), x, 0.052, mid).name = 'porchSill';
      else part(body, box(0.02, 0.06, +long.toFixed(3)), mat('#7a5232'), x, 0.14, mid).name = 'porch';
      if (hs.porch === 'balustrade') balustrade(body, x, len);
    }
  }
  if (large) {
    // The stretch of side wall a larger house adds gets its own windows.
    const y = model ? 0.2 : wallH * 0.6;
    for (const z of model ? [0.65, 1.0] : [LARGE_WINDOW_Z]) {
      for (const side of [-1, 1]) {
        const w = window(body, shutterColour, side * (hw + 0.006), y, z, (side * Math.PI) / 2, lit);
        // The model's windows are smaller than the ones built in code.
        if (model) w.scale.setScalar(0.72);
        if (has('windowFlowers')) flowerBox(body, side * (hw + 0.03), y - 0.08, z, winter, b.id, dl!.flowers, Math.PI / 2);
      }
    }
  }
  if (worn) {
    // One of the windows onto the street is boarded up.
    const front = model?.windows.find((w) => w.face === 'front');
    const pane = front ? longHouseSpot(front.position, large) : new THREE.Vector3(-0.11, wallH * 0.6, 0);
    // The model's walls stand a little back of the middle (`shiftZ`).
    // The plaster starts where the plinth ends; the model's sits lower, under lower sills.
    wear(body, hw, len, -len / 2 + (model ? LONG_HOUSE.shiftZ : 0), pane, model ? 0.045 : plinth, model ? 0.85 : 1);
  }
  if (v.woodpile) woodpile(g, -hw * S - 0.1, 0.1 + z0, winter);
  // A large house fills the plot's middle, so its well stands in the yard behind it.
  // A large house that is also set back fills its plot: there is no room left for a well behind it.
  if (v.well && !(large && porchSetback(opts))) sweepWell(g, large ? 0.45 : 0.62, large ? 2.3 : 0.7, winter);
  // Embroidery on the shutters.
  if (hs.shutters === 'embroidered' && (opts.gate || has('shutters'))) embroiderShutters(body, b.id, model, large);
  const inscription = opts.gate ? opts.inscription : undefined;
  // The gate the family carved, or paid for, is its people's own kind.
  const owned = has('gate') || !!opts.gate;
  if (owned && hs.gate === 'szekely') szekelyGate(g, has('gate') ? dl!.gate : (gateColour ?? WOOD), look.season, 0.3, GATE_Z, inscription);
  else if (owned && hs.gate === 'carvedWalkers') carvedWalkersGate(g, has('gate') ? dl!.gate : (gateColour ?? WOOD), look.season, 0.3, GATE_Z, inscription);
  else if (owned && hs.gate === 'timber') timberGate(g, gateColour ?? TIMBER, look.season, 0.3, GATE_Z, inscription);
  else if (has('gate')) carvedGate(g, dl!.gate, look.season, 0.3, GATE_Z, inscription);
  else if (gateColour) gate(g, gateColour, look.season, 0.3, GATE_Z, !!opts.gate, inscription);
  if (has('fruitTree')) fruitTree(g, -0.66, 0.75, look.season, dl!.fruit);
  if (has('washingLine')) washingLine(g, -0.2, 0.3, large ? Math.min(2.45, 2.35 + porchSetback(opts)) : 0.95 + porchSetback(opts), dl!.washing);
  // Bench by the street.
  part(g, box(0.16, 0.025, 0.05), mat(WOOD), -0.12, 0.06, -0.42);
  part(g, box(0.02, 0.05, 0.04), mat(DARK_WOOD), -0.18, 0.025, -0.42);
  part(g, box(0.02, 0.05, 0.04), mat(DARK_WOOD), -0.06, 0.025, -0.42);
  // Picket fence along the street front.
  // The gate stands on the same line, so the pickets stop where it begins.
  if (gated) fenceLine(g, -0.5, -0.27, GATE_Z);
  else fenceLine(g, -0.5, -0.27, GATE_Z, 0.18, 0.49);
}

/**
 * Plaster fallen off to the daub (low on the walls, under every sill), one window boarded and a pole propping the yard wall.
 * `front` is where the street wall stands.
 */
function wear(body: THREE.Object3D, hw: number, len: number, front: number, pane: THREE.Vector3, foot: number, tall: number): void {
  const g = new THREE.Group();
  g.name = 'wear';
  body.add(g);
  const plank = mat(PLANK, { map: 'planks' });
  for (const tilt of [0.5, -0.5]) part(g, box(0.15, 0.028, 0.012), plank, pane.x, pane.y, front - 0.022, [0, 0, tilt]).name = 'board';
  const daub = mat(DAUB, { map: 'plaster' });
  const patch = (w: number, d: number, h: number, x: number, z: number) => {
    const height = +(h * tall).toFixed(3);
    part(g, box(w, height, d), daub, x, foot + height / 2, z).name = 'patch';
  };
  patch(0.11, 0.008, 0.06, hw * 0.55, front - 0.004);
  patch(0.07, 0.008, 0.04, -hw * 0.6, front - 0.004);
  patch(0.008, 0.18, 0.065, -hw - 0.004, -len * 0.22);
  patch(0.008, 0.13, 0.05, hw + 0.004, len * 0.33);
  part(g, box(0.028, 0.42, 0.028), mat(DARK_WOOD), -hw - 0.12, 0.18, len * 0.25, [0, 0, -0.4]);
}

/** Poles and a cross-plank beside the house while builders work on an upgrade. */
function scaffold(g: THREE.Object3D, hw: number, len: number, wallH: number, shiftZ = 0): void {
  for (const z of [-len * 0.4, len * 0.4]) part(g, box(0.02, wallH + 0.1, 0.02), mat('#8a6a42'), -hw - 0.05, (wallH + 0.1) / 2, z + shiftZ);
  part(g, box(0.02, 0.02, len * 0.85), mat('#8a6a42'), -hw - 0.05, wallH * 0.6, shiftZ);
}

/** A window box of geraniums (or snow). */
function flowerBox(g: THREE.Object3D, x: number, y: number, z: number, winter: boolean, id: number, colour?: string, turn = 0): void {
  // A box on a side wall runs along z instead of x.
  const along = (i: number): [number, number] => (turn ? [x, z + (-0.036 + i * 0.024)] : [x - 0.036 + i * 0.024, z]);
  part(g, turn ? box(0.03, 0.025, 0.1) : box(0.1, 0.025, 0.03), mat(DARK_WOOD), x, y, z);
  if (winter) {
    part(g, turn ? box(0.03, 0.012, 0.1) : box(0.1, 0.012, 0.03), mat(SNOW), x, y + 0.018, z);
    return;
  }
  const red = colour ?? (hash2(id, 3) < 0.5 ? '#d8342a' : '#e0508a');
  for (let i = 0; i < 4; i++) {
    const [px, pz] = along(i);
    part(g, geo('leafBall', () => new THREE.IcosahedronGeometry(0.016, 0)), mat('#3f7a2e', { flat: true }), px, y + 0.02, pz);
    part(g, geo('bloom', () => new THREE.IcosahedronGeometry(0.009, 0)), mat(red, { flat: true }), px + (turn ? Math.sign(x) * 0.004 : 0.005), y + 0.034, pz + (turn ? 0 : -0.004));
  }
}

/** The family's carved gate: tall posts with pointed finials, a carved crossbeam and a roof, in the culture's wood colour (after Székely gates). */
function carvedGate(g: THREE.Object3D, color: string, season: Season, x: number, z: number, inscription?: string): void {
  const gg = new THREE.Group();
  gg.name = 'gate';
  gg.position.set(x, 0, z);
  gg.scale.setScalar(GATE_SCALE);
  g.add(gg);
  for (const side of [-1, 1]) {
    part(gg, box(0.045, 0.4, 0.045), mat(color, { map: 'planks' }), side * 0.13, 0.2, 0);
    part(gg, geo('decorFinial', () => new THREE.ConeGeometry(0.03, 0.07, 4)), mat(color), side * 0.13, 0.435, 0);
  }
  part(gg, box(0.3, 0.05, 0.035), mat(color, { map: 'planks' }), 0, 0.36, 0).name = 'gateBeam';
  for (let i = -2; i <= 2; i++) part(gg, box(0.016, 0.03, 0.04), mat('#efe2c4'), i * 0.05, 0.36, 0);
  part(gg, box(0.2, 0.14, 0.012), mat(color, { map: 'planks' }), 0, 0.13, 0);
  part(gg, box(0.38, 0.025, 0.12), season === 'winter' ? mat(SNOW) : mat('#7a5236', { map: 'shingle' }), 0, 0.4, 0);
  if (inscription) nameBoard(gg, inscription, 0.26, -0.03);
}

/**
 * The great gate of the Székely: a wide cart way and a narrow walkers’ door between three braced posts, a boarded panel
 * over the door, and a dovecote under one long shingled roof. The timber is bare; the carving is in the family’s colour.
 */
function szekelyGate(g: THREE.Object3D, color: string, season: Season, x: number, z: number, inscription?: string): void {
  const gg = new THREE.Group();
  gg.name = 'gate';
  gg.position.set(x, 0, z);
  gg.scale.setScalar(GATE_SCALE);
  g.add(gg);
  const wood = mat(TIMBER, { map: 'planks' });
  const carving = mat(color);
  const hole = mat(DARK_WOOD);
  const posts = [-0.16, 0.05, 0.16];
  for (const px of posts) {
    part(gg, box(0.05, 0.36, 0.05), wood, px, 0.18, 0);
    // Rosettes and notches cut down the street face of the post.
    for (const y of [0.08, 0.17]) part(gg, box(0.022, 0.022, 0.006), carving, px, y, -0.026, [0, 0, Math.PI / 4]).name = 'gateCarving';
    part(gg, cyl(0.016, 0.016, 0.008, 8), carving, px, 0.27, -0.028, [Math.PI / 2, 0, 0]).name = 'gateCarving';
  }
  part(gg, box(0.37, 0.045, 0.04), wood, 0, 0.345, 0).name = 'gateBeam';
  for (let i = -3; i <= 3; i++) part(gg, box(0.018, 0.018, 0.006), carving, i * 0.048, 0.345, -0.022).name = 'gateCarving';
  // Two-piece braces curving from the cart way's posts up into the beam.
  for (const [px, side] of [[posts[0], 1], [posts[1], -1]] as const) {
    part(gg, box(0.018, 0.05, 0.018), wood, px + side * 0.034, 0.276, 0, [0, 0, -side * 0.45]).name = 'gateBrace';
    part(gg, box(0.018, 0.05, 0.018), wood, px + side * 0.057, 0.312, 0, [0, 0, -side * 1.05]).name = 'gateBrace';
  }
  // The cart gate’s two leaves, boarded below and latticed above, and the walkers’ door with its boarded, pierced panel above.
  for (const lx of [-0.0955, -0.0145]) {
    part(gg, box(0.078, 0.1, 0.012), wood, lx, 0.06, 0).name = 'gateLeaf';
    part(gg, box(0.078, 0.012, 0.012), wood, lx, 0.174, 0).name = 'gateLattice';
    for (const dx of [-0.016, 0, 0.016])
      for (const lean of [-0.55, 0.55]) part(gg, box(0.006, 0.078, 0.005), wood, lx + dx, 0.14, lean * 0.004, [0, 0, lean]).name = 'gateLattice';
  }
  part(gg, box(0.06, 0.19, 0.012), wood, 0.105, 0.105, 0).name = 'gateDoor';
  part(gg, box(0.06, 0.12, 0.012), wood, 0.105, 0.262, 0).name = 'gatePanel';
  for (const [hx, hy] of [[-0.013, 0.285], [0.013, 0.285], [0, 0.25]]) part(gg, box(0.014, 0.014, 0.004), hole, 0.105 + hx, hy, -0.008, [0, 0, Math.PI / 4]);
  part(gg, box(0.34, 0.085, 0.07), wood, 0, 0.41, 0).name = 'gateDovecote';
  for (let i = -3; i <= 3; i++) part(gg, box(0.02, 0.028, 0.074), hole, i * 0.045, 0.41, 0);
  part(gg, box(0.38, 0.03, 0.11), season === 'winter' ? mat(SNOW) : mat('#7a5236', { map: 'shingle' }), 0, 0.467, 0).name = 'gateRoof';
  // Across the beam, above the braces and the panel.
  if (inscription) nameBoard(gg, inscription, 0.352, -0.042);
}

/**
 * A Kalotaszeg walkers’ gate: one arched door between two posts carved in squares and rosettes, painted in the family’s
 * colour, under a small hipped shingle roof with a finial (after the gate from Kalotadámos).
 */
function carvedWalkersGate(g: THREE.Object3D, color: string, season: Season, x: number, z: number, inscription?: string): void {
  const gg = new THREE.Group();
  gg.name = 'gate';
  gg.position.set(x, 0, z);
  gg.scale.setScalar(GATE_SCALE);
  g.add(gg);
  const wood = mat(TIMBER, { map: 'planks' });
  const carving = mat(color);
  for (const side of [-1, 1]) {
    const px = side * 0.092;
    part(gg, box(0.056, 0.33, 0.045), wood, px, 0.165, 0);
    // The column down each post: squares and rosettes by turns.
    for (let i = 0; i < 5; i++) {
      const y = 0.055 + i * 0.052;
      const at = i % 2 ? part(gg, cyl(0.019, 0.019, 0.006, 8), carving, px, y, -0.024, [Math.PI / 2, 0, 0]) : part(gg, box(0.032, 0.032, 0.006), carving, px, y, -0.024);
      at.name = 'gateCarving';
    }
    // Two-piece braces that make an arch of the doorway.
    part(gg, box(0.02, 0.05, 0.022), wood, side * 0.056, 0.27, 0, [0, 0, side * 0.45]).name = 'gateBrace';
    part(gg, box(0.02, 0.05, 0.022), wood, side * 0.034, 0.305, 0, [0, 0, side * 1.05]).name = 'gateBrace';
  }
  // One boarded leaf with its two ledges crossed.
  part(gg, box(0.126, 0.3, 0.012), wood, 0, 0.152, 0.004).name = 'gateDoor';
  part(gg, box(0.126, 0.026, 0.006), wood, 0, 0.14, -0.005);
  part(gg, box(0.022, 0.29, 0.006), wood, 0, 0.152, -0.005);
  part(gg, box(0.25, 0.048, 0.048), wood, 0, 0.352, 0).name = 'gateBeam';
  // A hip roof as the houses have, its ridge along the gate.
  const top = new THREE.Group();
  top.rotation.y = Math.PI / 2;
  gg.add(top);
  const shingle = season === 'winter' ? mat(SNOW) : mat('#7a5236', { map: 'shingle' });
  hippedRoof(top, 0.065, 0.3, 0.377, 0.075, shingle, wood, 0, 1, 0, 1);
  // A gate this small has no ridge cap, only the finial on top.
  for (const child of [...top.children]) {
    if (child.name === 'ridge') child.removeFromParent();
    else child.name = 'gateRoof';
  }
  part(gg, geo('gateFinial', () => new THREE.IcosahedronGeometry(0.022, 0)), mat(DARK_WOOD), 0, 0.497, 0).name = 'gateFinial';
  part(gg, box(0.012, 0.03, 0.012), mat(DARK_WOOD), 0, 0.47, 0);
  if (inscription) nameBoard(gg, inscription, 0.352, -0.029);
}

/** A tall gate of bare timber, braced and uncarved, its beam in the family's colour. */
function timberGate(g: THREE.Object3D, color: string, season: Season, x: number, z: number, inscription?: string): void {
  const gg = new THREE.Group();
  gg.name = 'gate';
  gg.position.set(x, 0, z);
  gg.scale.setScalar(GATE_SCALE);
  g.add(gg);
  const wood = mat(TIMBER, { map: 'planks' });
  for (const side of [-1, 1]) {
    part(gg, box(0.04, 0.4, 0.04), wood, side * 0.12, 0.2, 0);
    part(gg, box(0.018, 0.11, 0.018), wood, side * 0.08, 0.34, 0, [0, 0, side * 0.8]).name = 'gateBrace';
  }
  part(gg, box(0.3, 0.045, 0.034), mat(color), 0, 0.385, 0).name = 'gateBeam';
  part(gg, box(0.2, 0.2, 0.012), wood, 0, 0.11, 0);
  part(gg, box(0.36, 0.025, 0.11), season === 'winter' ? mat(SNOW) : mat('#7a5236', { map: 'shingle' }), 0, 0.425, 0).name = 'gateRoof';
  if (inscription) nameBoard(gg, inscription, 0.335, -0.028);
}

/** A second, wider band below the eaves, set with small squares, as painted on Romanian house fronts. */
function paintedBand(g: THREE.Object3D, hw: number, len: number, y: number, ground: string, color: string): void {
  part(g, box(hw * 2 + 0.004, 0.03, len + 0.004), mat(ground), 0, y, 0).name = 'facadeBand';
  for (let x = -hw + 0.035; x < hw - 0.02; x += 0.06) {
    for (const side of [-1, 1]) part(g, box(0.024, 0.018, 0.004), mat(color), x, y, side * (len / 2 + 0.005));
  }
  for (let z = -len / 2 + 0.035; z < len / 2 - 0.02; z += 0.06) {
    for (const side of [-1, 1]) part(g, box(0.004, 0.018, 0.024), mat(color), side * (hw + 0.005), y, z);
  }
}

/** The plastered street gable of a Saxon house: the wall carried up under the roof's sloping end, with a medallion between two small openings and a tiled ledge. */
function plasterGable(g: THREE.Object3D, hw: number, len: number, wallH: number, rise: number, hip: number, overhang: number, plaster: THREE.Material, tiles: THREE.Material): void {
  // Up to where the roof's end begins to slope (see `hippedRoof`), or nearly to the ridge under a plain gable.
  const half = hip ? hip * (hw + overhang) : hw * 0.15;
  const height = +(rise * (1 - half / hw)).toFixed(3);
  const z = -len / 2 - 0.006;
  const shape = geo(`plasterGable${hw},${half},${height}`, () => new THREE.ExtrudeGeometry(trapezium(hw, half, height), { depth: 0.012, bevelEnabled: false }).translate(0, 0, -0.006));
  part(g, shape, plaster, 0, wallH, z).name = 'plasterGable';
  const white = mat('#f4efe4');
  const lean = Math.atan2(hw - half, height);
  for (const side of [-1, 1]) {
    part(g, box(0.014, +Math.hypot(hw - half, height).toFixed(3), 0.018), white, (side * (hw + half)) / 2, wallH + height / 2, z, [0, 0, side * lean]);
    part(g, box(0.024, 0.038, 0.006), mat('#2c3a4a'), side * hw * 0.34, wallH + height * 0.5, z - 0.008);
  }
  part(g, cyl(0.032, 0.032, 0.006, 16), white, 0, wallH + height * 0.55, z - 0.008, [Math.PI / 2, 0, 0]).name = 'medallion';
  part(g, cyl(0.018, 0.018, 0.006, 16), mat('#8a4a34'), 0, wallH + height * 0.55, z - 0.011, [Math.PI / 2, 0, 0]);
  part(g, box(+(hw * 2 + 0.03).toFixed(3), 0.012, 0.018), tiles, 0, wallH + 0.004, z - 0.012).name = 'ledge';
}

/** A plastered front rising in steps before the street gable. */
function steppedGable(g: THREE.Object3D, hw: number, len: number, wallH: number, rise: number, plaster: THREE.Material, winter: boolean): void {
  const steps = 4;
  const h = (rise + 0.06) / steps;
  const z = -len / 2 - 0.015;
  for (let i = 0; i < steps; i++) {
    const width = (hw * 2 + 0.1) * (1 - i / steps) + 0.04;
    part(g, box(+width.toFixed(3), +h.toFixed(3), 0.03), plaster, 0, wallH + (i + 0.5) * h, z).name = 'steppedGable';
    part(g, box(+(width + 0.02).toFixed(3), 0.014, 0.044), mat(winter ? SNOW : '#8a4a34'), 0, wallH + (i + 1) * h, z).name = 'coping';
  }
}

/** `n` places spread evenly over what of `from`..`to` no opening (its middle and half width) takes up. */
function postSpots(from: number, to: number, openings: number[][], n: number): number[] {
  const clear: [number, number][] = [];
  let at = from;
  for (const [mid, half] of [...openings].sort((a, b) => a[0] - b[0])) {
    if (mid - half > at) clear.push([at, Math.min(to, mid - half)]);
    at = Math.max(at, mid + half);
  }
  if (to > at) clear.push([at, to]);
  const length = clear.reduce((sum, [a, b]) => sum + b - a, 0);
  return Array.from({ length: n }, (_, i) => {
    // This far along the clear stretches laid end to end.
    let left = (i / (n - 1)) * length;
    for (const [a, b] of clear) {
      if (left <= b - a + 1e-9) return a + left;
      left -= b - a;
    }
    return to;
  });
}

/** A dark porch post with notches cut round it. */
function carvedPost(g: THREE.Object3D, x: number, z: number, height: number): void {
  part(g, box(0.03, height, 0.03), mat(DARK_WOOD), x, 0.04 + height / 2, z).name = 'porchPost';
  for (const at of [0.45, 0.66, 0.9]) part(g, box(0.042, 0.016, 0.042), mat(DARK_WOOD), x, 0.04 + height * at, z).name = 'porchNotch';
}

/** A rail of turned uprights along a porch, for a style whose porch is `balustrade`. */
function balustrade(g: THREE.Object3D, x: number, len: number): void {
  for (let z = -len * 0.3; z <= len * 0.4; z += 0.055) part(g, cyl(0.006, 0.006, 0.11, 5), mat('#7a5232'), x, 0.095, z).name = 'balustrade';
}

/** A cross-stitched motif in cream on a pair of shutters, `apart` each side of `target`'s middle, their faces at `face`. */
function stitchShutters(target: THREE.Object3D, seed: number, apart: number, face: number, scale: number): void {
  const threads = ['#f4efe4', '#e8b923'];
  const grid = motifGrid('rosette', seed % 3, threads);
  // A band of a very wide circle lies as good as flat.
  const R = 10;
  const band = { from: [-0.02, R] as [number, number], to: [0.02, R] as [number, number], front: 0.02 / R, depth: 1, repeat: 1 };
  for (const t of threads) {
    const geometry = stitches(`shutter|${seed % 3}`, grid, t, band);
    if (!geometry) continue;
    for (const side of [-1, 1]) {
      const m = part(target, geometry, mat(t), side * apart, 0, face - R * scale);
      m.scale.setScalar(scale);
      m.name = 'embroidery';
    }
  }
}

/** Stitched shutters on every window built in code, and on the long house's, which are part of the model. */
function embroiderShutters(body: THREE.Object3D, seed: number, model: LongHouseModel | undefined, large: boolean): void {
  body.traverse((o) => {
    if (o.name === 'window') stitchShutters(o, seed, 0.075, 0.0108, 1);
  });
  // The model's shutters are narrower, stand by each window marker (but the back one), and end 2 cm short of it.
  const turns = { front: Math.PI, right: Math.PI / 2, left: -Math.PI / 2 };
  for (const w of model?.windows ?? []) {
    if (w.face === 'back') continue;
    const out = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), turns[w.face]);
    const holder = new THREE.Group();
    holder.position.copy(longHouseSpot(w.position.clone().addScaledVector(out, -0.02), large));
    holder.rotation.y = turns[w.face];
    // The large house is stretched along its front.
    if (large && w.face === 'front') holder.scale.x = 1.1;
    body.add(holder);
    stitchShutters(holder, seed, 0.054, 0.0008, 0.6);
  }
}

/** The inscription carved under a gate's beam, just in front of the posts on the street side. */
function nameBoard(gg: THREE.Object3D, text: string, y: number, z: number): void {
  const board = buildNameBoard(text, 0.22, 0.055);
  board.name = 'gateInscription';
  board.userData = { text };
  board.position.set(0, y, z);
  gg.add(board);
}

/** A small orchard tree in the yard: bare in winter, blossom in spring, fruit from summer. */
function fruitTree(g: THREE.Object3D, x: number, z: number, season: Season, fruit: string): void {
  part(g, cyl(0.014, 0.022, 0.2, 6), mat('#5a4030'), x, 0.1, z);
  const leaf = season === 'winter' ? null : season === 'autumn' ? '#b08a3a' : '#4b7a33';
  if (leaf) part(g, geo('decorCrown', () => new THREE.IcosahedronGeometry(0.12, 1)), mat(leaf, { flat: true }), x, 0.27, z);
  else part(g, geo('decorCrownBare', () => new THREE.IcosahedronGeometry(0.1, 0)), mat(SNOW, { flat: true }), x, 0.27, z);
  const dot = season === 'spring' ? '#f6e4ea' : season === 'winter' ? null : fruit;
  if (!dot) return;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    part(g, geo('decorFruit', () => new THREE.IcosahedronGeometry(0.014, 0)), mat(dot, { flat: true }), x + Math.cos(a) * 0.1, 0.25 + (i % 2) * 0.05, z + Math.sin(a) * 0.1);
  }
}

/** Washing on a line between two posts: cloths in the culture's colours (white linen, red for Hungarians and Romanians). */
function washingLine(into: THREE.Object3D, x0: number, x1: number, z: number, cloths: string[]): void {
  const g = new THREE.Group();
  g.name = 'washingLine';
  into.add(g);
  for (const x of [x0, x1]) part(g, cyl(0.01, 0.012, 0.22, 5), mat('#6b4a2e'), x, 0.11, z);
  part(g, box(x1 - x0, 0.004, 0.004), mat('#efe4c8'), (x0 + x1) / 2, 0.2, z);
  cloths.forEach((c, i) => {
    const w = 0.06;
    part(g, box(w, 0.09, 0.006), mat(c, { side: THREE.DoubleSide }), x0 + ((i + 0.7) * (x1 - x0)) / (cloths.length + 0.4), 0.15, z);
  });
}

/** Split logs stacked against the side wall. */
function woodpile(g: THREE.Object3D, x: number, z: number, winter: boolean): void {
  const log = cyl(0.022, 0.022, 0.12, 6);
  const wood = mat('#8a6440');
  for (let r = 0; r < 3; r++)
    for (let i = 0; i < 6 - r; i++) part(g, log, wood, x, 0.022 + r * 0.04, z - 0.14 + i * 0.045 + r * 0.022, [Math.PI / 2, 0, Math.PI / 2]);
  part(g, box(0.15, 0.012, 0.32), winter ? mat(SNOW) : mat('#7a5236', { map: 'shingle' }), x, 0.15, z - 0.02);
}

/** A sweep well: a forked post with a long counterweighted pole over a stone curb. */
function sweepWell(g: THREE.Object3D, x: number, z: number, winter: boolean): void {
  const w = new THREE.Group();
  w.name = 'yardWell';
  w.position.set(x, 0, z);
  g.add(w);
  part(w, geo('curb', () => new THREE.CylinderGeometry(0.07, 0.075, 0.09, 12, 1, true)), mat('#9a9286', { map: 'stone', side: THREE.DoubleSide }), 0, 0.045, 0);
  part(w, geo('wellWater', () => new THREE.CircleGeometry(0.065, 12)), mat(winter ? '#dfe8ee' : '#22303a', { rough: 0.2 }), 0, 0.06, 0, [-Math.PI / 2, 0, 0]);
  part(w, cyl(0.014, 0.018, 0.5, 6), mat('#6b4a2e'), 0.1, 0.25, -0.05);
  const pole = part(w, cyl(0.007, 0.01, 0.7, 5), mat('#8a6a45'), 0.05, 0.5, 0.02, [0, 0, 0.9]);
  pole.rotation.y = 0.3;
  part(w, cyl(0.004, 0.004, 0.3, 4), mat('#5a4030'), -0.17, 0.42, 0.02);
  part(w, cyl(0.025, 0.02, 0.04, 8), mat('#6b4a2e'), -0.17, 0.27, 0.02);
}

function fenceLine(g: THREE.Object3D, x0: number, x1: number, z: number, x2?: number, x3?: number): void {
  const runs: [number, number][] = [[x0, x1]];
  if (x2 !== undefined && x3 !== undefined) runs.push([x2, x3]);
  for (const [a, c] of runs) {
    for (let x = a; x <= c + 1e-6; x += 0.06) part(g, box(0.018, 0.13, 0.012), mat('#8b6a45'), x, 0.065, z).name = 'picket';
    part(g, box(+(c - a).toFixed(3), 0.014, 0.01), mat('#6f5236'), (a + c) / 2, 0.1, z + 0.008).name = 'picket';
  }
}

function gate(g: THREE.Object3D, color: string, season: Season, x: number, z: number, carved: boolean, inscription?: string): void {
  const gg = new THREE.Group();
  gg.position.set(x, 0, z);
  gg.scale.setScalar(GATE_SCALE);
  gg.name = 'gate';
  g.add(gg);
  for (const side of [-1, 1]) part(gg, box(0.035, 0.32, 0.035), mat('#6b4428'), side * 0.11, 0.16, 0);
  part(gg, box(0.26, 0.04, 0.03), mat(color), 0, 0.3, 0).name = 'gateBeam';
  part(gg, box(0.18, 0.13, 0.012), mat(color, { map: 'planks' }), 0, 0.12, 0);
  if (carved) {
    // Carved gate: taller posts with caps, and a carved sun disc.
    for (const side of [-1, 1]) part(gg, box(0.05, 0.05, 0.05), mat('#4a2e1a'), side * 0.11, 0.378, 0).name = 'gateCap';
    part(gg, cyl(0.04, 0.04, 0.012, 10), mat('#c9a14a'), 0, 0.2, 0.012, [Math.PI / 2, 0, 0]);
  }
  part(gg, box(0.32, 0.025, 0.1), season === 'winter' ? mat(SNOW) : mat('#7a5236', { map: 'shingle' }), 0, 0.34, 0).name = 'gateRoof';
  if (inscription) nameBoard(gg, inscription, 0.253, -0.022);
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
  const logMat = mat('#9a7048');
  const endMat = mat('#d8b884');
  for (let r = 0; r < 3; r++)
    for (let i = 0; i < 4 - r; i++) {
      const m = part(g, cyl(0.035, 0.035, 0.32, 7), logMat, -0.36, 0.035 + r * 0.06, -0.12 + i * 0.07 + r * 0.035, [0, 0, Math.PI / 2]);
      part(g, cyl(0.03, 0.03, 0.005, 7), endMat, -0.2, m.position.y, m.position.z, [0, 0, Math.PI / 2]);
    }
  part(g, cyl(0.06, 0.065, 0.08, 9), mat('#8a6440'), 0.3, 0.04, -0.32);
  part(g, box(0.012, 0.012, 0.14), mat('#5a3a20'), 0.3, 0.12, -0.32, [0.6, 0, 0]);
  part(g, box(0.06, 0.04, 0.012), mat('#9aa3aa', { rough: 0.4 }), 0.3, 0.085, -0.38, [0.6, 0, 0]);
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
  // A large house's site is laid out at the large house's length, where the builders stand round it.
  const len = b.kind === 'woodcutterHut' ? 0.5 : b.house?.size === 'large' ? LARGE_PLAIN_LENGTH : 0.76;
  const wallH = 0.38;
  const z0 = b.kind === 'house' ? houseZ0(len) + porchSetback(b.house) : 0;
  const s = new THREE.Group();
  s.name = 'site';
  if (b.kind === 'house') s.scale.setScalar(HOUSE_SCALE);
  s.position.z = z0;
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
  gableRoof(s, hw, len, wallH, rise, houseRoof(houseStyleFor(look.home), b.house?.roof ?? 'shingle', look.season), mat('#8a6040', { map: 'planks', side: THREE.DoubleSide }), 0.07, cover);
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
  return [b.kind, b.rot, b.kind === 'bridge' ? `${b.w}x${b.h}` : '', shapeHash(b.shape), f, look.season, look.familyColor, look.inhabited, look.festive, b.takeDown !== undefined, !!look.young, !!look.worn, towerKey(b.tower), JSON.stringify(b.house), usesLongHouse(b.house, houseStyleFor(look.home)) && longHouseModel() ? 'longhouse' : '', b.upgrade ? 'up' : '', look.decor?.kinds.length ? `${look.decor.culture}:${look.decor.kinds.join(',')}` : '', b.kind === 'house' && look.home ? `${look.home.culture}-${look.home.style ?? ''}` : '', b.kind === 'embroideryWorkshop' ? (look.stitchers ?? '') : '', b.kind === 'green' && treeLibraryLoaded() ? 'linden' : ''].join('|');
}

/** A building's model with its plain static parts merged into a few meshes: one per material, not one per plank. */
export function buildingModel(s: GameState, b: Building, look: BuildingLook): THREE.Group {
  const g = buildingModelUnmerged(s, b, look);
  mergeStatic(g);
  return freeze(g);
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
    const ground = (x: number, z: number) => {
      const [c, sin] = [Math.cos(b.rot), Math.sin(b.rot)];
      return terrainHeight(s.map, b.x + x * c - z * sin, b.y + x * sin + z * c) - g.position.y;
    };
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
  else if (!b.done) site(g, b, look);
  else if (b.kind === 'house') house(g, b, look, s.map.seed ?? 0);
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
  else if (b.kind === 'well') sweepWell(g, 0, 0, look.season === 'winter');
  else if (b.kind === 'villageHall') villageHall(g, look, s.progression.tier);
  else storehouse(g, look);
  if (!look.inhabited) delete g.userData.smoke;
  return g;
}

/** Wattle fences around the sides and back of each plot, left out where neighbouring plots share a side. */
export function plotFences(s: GameState): THREE.Group {
  const g = fenceRun(s.map, fenceEdges(s.plots.filter((p) => !plotUnbuilt(p))));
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

/** Fences along the given edges, following the ground. */
export function fenceRun(map: GameMap, edges: readonly Edge[]): THREE.Group {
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
  const posts = new THREE.InstancedMesh(box(0.03, 0.2, 0.03), mat('#6b4a2e'), segs.length * 3);
  const rails = new THREE.InstancedMesh(box(1, 0.05, 0.02), mat('#8a6a42', { map: 'logs' }), segs.length * 2);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const stretch = new THREE.Vector3();
  segs.forEach((sg, i) => {
    // Three.js turns about y the other way round from the ground plane's x towards z.
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -sg.angle);
    const dx = Math.cos(sg.angle);
    const dz = Math.sin(sg.angle);
    for (let k = 0; k < 3; k++) {
      const o = (-0.5 + k * 0.5) * sg.len;
      const px = sg.x + dx * o;
      const pz = sg.z + dz * o;
      m.compose(new THREE.Vector3(px, terrainHeight(map, px, pz) + 0.1, pz), q, one);
      posts.setMatrixAt(i * 3 + k, m);
    }
    for (let k = 0; k < 2; k++) {
      m.compose(new THREE.Vector3(sg.x, terrainHeight(map, sg.x, sg.z) + 0.07 + k * 0.08, sg.z), q, stretch.set(sg.len, 1, 1));
      rails.setMatrixAt(i * 2 + k, m);
    }
  });
  posts.castShadow = rails.castShadow = true;
  posts.receiveShadow = rails.receiveShadow = true;
  g.add(posts, rails);
  return g;
}
