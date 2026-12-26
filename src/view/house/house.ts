import * as THREE from 'three';
import balance from '../../sim/balance.json';
import type { Season } from '../../sim/calendar';
import { constructionStage } from '../../sim/building';
import type { Culture } from '../../sim/state';
import type { DecorKind } from '../../sim/decor';
import { WASH_COLOURS } from '../../sim/houseUpgrades';
import { houseDice, houseLayout, PLOT_FRONT, type HouseLayout } from '../../sim/houseLayout';
import { DEFAULT_HOUSE, type Building } from '../../sim/map';
import { litGlass } from '../glass';
import { houseStyleFor, type Home, type HouseStyle } from '../houseStyles';
import { DECOR_LOOKS } from '../looks';
import { mat } from '../materials';
import { bench, gate, GATE_REACH, streetFence, type GateKind } from './gates';
import { add, blend, HouseMesh, paint, shaded, type Paint, type V2, type V3 } from './houseMesh';
import { roofHeight, roofLines, thatch, tiled, type RoofShape } from './roofSkins';
import type { Surface } from './surfaces';
import { balustrade, boardedGable, doorIn, flowerBox, logWall, paintedBand, plasteredGable, porchPost, postSpots, wall, windowIn, type Joinery, type Opening } from './walls';
import { firewood, fruitTree, washingLine, well } from './yard';

/** What the drawing of a house depends on besides the building itself. */
export interface HouseLook {
  season: Season;
  inhabited: boolean;
  familyColor?: string;
  worn?: boolean;
  /** How far back its plot runs. */
  plotDepth?: number;
  decor?: { culture: Culture; kinds: DecorKind[] };
  home?: Home;
}

/** How high the walls go: about 2.8 m, half as much again as a grown-up. */
export const WALL_TOP = 0.56;
/** The height of the floor over the ground. */
const FLOOR = 0.05;
const DOOR = { w: 0.19, top: 0.468 };
const WINDOW = { w: 0.125, y0: 0.235, y1: 0.42 };

const WHITES = ['#f3ede0', '#efe5d2', '#e9ece6', '#f1e4cb', '#e6ebee', '#f4eedd'];
const RAW_WOOD = ['#b0a89c', '#a09a94', '#8f8d8a', '#b3a08a', '#a58f78'];
const SHAKES = [['#cfc4b4', '#b3a898', '#d8cfc0', '#978c7e'], ['#b9b8b6', '#a3a2a2', '#c9c6c0', '#8a8886'], ['#d6b998', '#bfa07e', '#e0c8a8', '#a08568']];
const LEAVES: Joinery['shutters'][] = ['boards', 'louvres', 'panels'];
const DOORS: Joinery['door'][] = ['planks', 'panels', 'halves'];

const shades = (hex: string): string[] => [0.8, 0.95, 1.08, 0.68].map((k) => `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`);

/** The roof of a house on this ground, before its season: its two hips and pitch are the house's own within what its people build. */
function roofOf(m: HouseMesh, l: HouseLayout, style: HouseStyle, thatched: boolean): RoofShape {
  const r = style.roof ?? { hip: 0 };
  const pitch = (thatched ? m.vary(1.16, 1.36) : m.vary(1.02, 1.2)) * ((thatched ? r.thatchPitch : r.shinglePitch) ?? 1);
  const width = l.width + l.porch;
  // A porch widens the roof; it is laid flatter for it, so the ridge does not tower.
  const hw = width / 2;
  const rise = hw * pitch * (l.porch ? 0.9 : 1);
  const hip = (salt: number) => (r.hipAlso !== undefined && m.rand() < salt ? r.hipAlso : r.hip);
  return { cx: Math.abs(l.centre) * -1 + l.porch / 2, hw, z0: l.front, z1: l.front + l.length, wallTop: WALL_TOP, rise, eaves: thatched ? 0.085 : 0.075, verge: 0.055, hips: [hip(0.35), hip(0.5)] };
}

/** The boards or beams closing the wide end of a roof over the porch, and the ceiling over it. */
function porchCeiling(m: HouseMesh, l: HouseLayout, x: number, tone: Paint): void {
  const [z0, z1] = [l.front, l.front + l.length];
  m.face('wood', [[x, WALL_TOP - 0.004, z0], [x + l.porch, WALL_TOP - 0.004, z0], [x + l.porch, WALL_TOP - 0.004, z1], [x, WALL_TOP - 0.004, z1]], [[0, 0], [l.porch, 0], [l.porch, l.length], [0, l.length]], shaded(tone, 0.5));
}

/** What the builders have done so far, 0 to 1 each. */
interface Stage {
  walls: number;
  cover: number;
  /** Lime over the daub, from the ground up. */
  coat: number;
}

/**
 * A family's house on its plot, in the house's frame: walls set back from the street, the yard beside them, and the
 * street fence with the gate that opens on it. Every house is put together from its own row of random numbers, so no two
 * of a people are alike. `ground` is how high the land is at a point of the plot, against the house's own.
 */
export function buildHouse(into: THREE.Group, b: Building, look: HouseLook, mapSeed: number, ground: (x: number, z: number) => number = () => 0): void {
  const l = houseLayout(b);
  const opts = b.house ?? DEFAULT_HOUSE;
  const style = houseStyleFor(look.home);
  const m = new HouseMesh(Math.floor(houseDice(b, 20 + mapSeed) * 2 ** 31));
  const winter = look.season === 'winter';
  const worn = !!look.worn;
  const large = opts.size === 'large';
  const decor = look.decor && DECOR_LOOKS[look.decor.culture];
  const has = (k: DecorKind) => !!decor && !!look.decor?.kinds.includes(k);
  const saxon = !!style.covering;
  const thatched = opts.roof === 'thatch' && !saxon;

  // Everything drawn by lot comes first, so what a family adds later does not reshuffle the rest of its house.
  const lot = { walls: m.rand(), white: m.pick(WHITES), wood: m.pick(RAW_WOOD), shakes: m.pick(SHAKES), leaves: m.pick(LEAVES), door: m.pick(DOORS), doorColour: m.rand(), age: m.rand(), socle: m.rand(), flowers: m.rand(), well: m.rand(), logs: m.rand(), chimney: m.vary(0.3, 0.7), stack: m.rand(), bench: m.rand(), bloom: m.rand() };
  const roof = roofOf(m, l, style, thatched);
  // Some people's houses have had more weather and less mending than others, sound as they are.
  const rough = style.weathered ?? 0;
  const age = Math.min(1, lot.age * 0.85 * (1 - rough * 0.4) + rough * 0.45 + (worn ? 0.45 : 0));

  // The picture of the wood is dark; old timber in the sun has gone pale.
  const wood = paint(lot.wood, 1, 1.75);
  const washed = opts.wash && Object.hasOwn(WASH_COLOURS, opts.wash) ? WASH_COLOURS[opts.wash] : undefined;
  const walls: 'plaster' | 'brick' | 'log' = washed ? 'plaster' : saxon && lot.walls < 0.34 ? 'brick' : style.logs && lot.walls < 0.45 ? 'log' : 'plaster';
  const lime = washed ?? style.wall ?? lot.white;
  const wear = (worn ? 0.42 : 0.05) + lot.age * 0.09 + rough * (worn ? 0.08 : 0.24);
  const colour = has('shutters') ? decor!.shutters : opts.shutters;
  const coat = paint(colour, worn ? 0.55 : 0.16 + lot.age * 0.16 + rough * 0.24);
  const joinery: Joinery = {
    frame: walls === 'log' ? shaded(wood, 0.9) : paint(lot.socle < 0.5 ? '#ece5d6' : colour, worn ? 0.45 : 0.2 + rough * 0.24),
    coat,
    shutters: lot.leaves,
    door: lot.door,
  };
  // Not every door is painted like the shutters.
  const doorway: Joinery = { ...joinery, coat: lot.doorColour < 0.5 ? coat : lot.doorColour < 0.8 ? shaded(wood, 0.92) : paint('#5c3a26', 0.24) };
  const glass = look.inhabited ? litGlass : mat('#2c3a4a', { rough: 0.25 });

  const stage: Stage = { walls: 1, cover: 1, coat: 1 };
  const steps = b.done ? undefined : constructionStage(b);
  if (steps) {
    const f = b.progress / b.required;
    stage.walls = steps === 'foundation' ? 0 : steps === 'walls' ? Math.max(0.08, (f - 0.25) / 0.25) : 1;
    stage.cover = steps === 'foundation' || steps === 'walls' ? 0 : steps === 'roof' ? Math.max(0.05, (f - 0.5) / 0.25) : 1;
    stage.coat = steps === 'whitewash' ? (f - 0.75) / 0.25 : 0;
  }

  const x0 = -Math.abs(l.centre) - l.width / 2;
  const x1 = x0 + l.width;
  const [z0, z1] = [l.front, l.front + l.length];
  const top = FLOOR + (WALL_TOP - FLOOR) * stage.walls;
  const plinth = 0.075;

  // The foundation, down into the ground on a slope.
  const spots = [0, 0.5, 1].flatMap((i) => [0, 0.25, 0.5, 0.75, 1].map((j) => ground((x0 + i * (l.width + l.porch)) * l.side, z0 + j * l.length)));
  const foot = Math.min(-0.12, ...spots) - 0.04;
  m.block(saxon && lot.stack < 0.5 ? 'brick' : 'stone', [(x0 + x1) / 2, (plinth + foot) / 2, (z0 + z1) / 2], [l.width + 0.022, plinth - foot, l.length + 0.022], shaded(paint('#d9d2c6'), 0.94), 2);
  m.mark('foundation', [x0 - 0.011, foot, z0 - 0.011], [x1 + 0.011, plinth, z1 + 0.011]);
  if (!b.done) {
    buildersYard(m, x0, x1, z0, z1, thatched);
    if (!stage.walls) return finish();
  }

  // The four walls, each in its own frame, with the holes for its door and windows.
  const sides = [
    { at: [(x0 + x1) / 2, 0, z0] as V3, turn: Math.PI, half: l.width / 2, holes: streetWindows(l.width) },
    { at: [x1, 0, (z0 + z1) / 2] as V3, turn: Math.PI / 2, half: l.length / 2, holes: yardWindows(l, large) },
    { at: [(x0 + x1) / 2, 0, z1] as V3, turn: 0, half: l.width / 2, holes: [{ x: 0.1, ...WINDOW }] },
    { at: [x0, 0, (z0 + z1) / 2] as V3, turn: -Math.PI / 2, half: l.length / 2, holes: (large ? [-0.45, 0.4] : [0.05]).map((x) => ({ x, ...WINDOW })) },
  ];
  const doorHole: Opening = { x: (z0 + z1) / 2 - l.door, w: DOOR.w, y0: FLOOR, y1: DOOR.top };
  const socle = walls === 'plaster' && !style.wall && lot.socle < 0.4;
  const banded = walls === 'plaster' && (style.facade === 'band' || lot.socle > 0.72) && !!b.done;
  const mud = paint('#8b7759', 1, 0.75);
  const limeAt = (_: number, y: number): Paint => {
    if (y > FLOOR + (WALL_TOP - FLOOR) * stage.coat + 0.001) return paint('#a98a63', 0, 0.9);
    const low = Math.max(0, 1 - (y - plinth) / 0.17);
    const p = paint(lime, Math.min(0.75, wear + low * low * (0.1 + lot.age * 0.24) + m.rand() * (worn ? 0.2 : 0.07)), y > WALL_TOP - 0.03 ? 0.74 : 1);
    // Rain splashes mud up the foot of the wall.
    return blend(p, [mud[0], mud[1], mud[2], p[3]], low * (0.24 + 0.2 * m.rand()) + (worn ? 0.12 : 0));
  };
  const brickAt = (_: number, y: number): Paint => shaded(paint('#f2e6dc'), (y < plinth + 0.02 ? 0.62 : 0.92) * m.vary(0.86, 1.1));
  sides.forEach(({ at, turn, half, holes }, i) => {
    const yard = i === 1;
    const open = (yard ? [...holes, doorHole] : holes).filter((o) => o.y1 < top - 0.004 || stage.walls === 1);
    m.placed(at, () => {
      const span: V2 = [-half, half];
      if (walls === 'log') {
        // The living room behind the street is plastered and limed; the rest shows its logs.
        const logs = lot.logs < 0.5 || i !== 0;
        if (logs) logWall(m, span, [plinth, top], open, shaded(wood, 1.02), i % 2 === 1);
        else wall(m, 'plaster', span, [plinth, top], open, limeAt);
      } else if (walls === 'brick' && (i !== 0 || lot.logs < 0.3)) wall(m, 'brick', span, [plinth, top], open, brickAt);
      else wall(m, saxon ? 'limedBrick' : 'plaster', span, [plinth, top], open, limeAt);
      if (stage.cover < 1) return;
      const paneBoarded = worn && i === 0 ? holes[holes.length - 1] : undefined;
      for (const o of holes) {
        windowIn(m, o, joinery, glass, { boarded: o === paneBoarded, stitched: style.shutters === 'embroidered' && (opts.gate || has('shutters')) ? b.id : undefined });
        if (has('windowFlowers') || (i === 0 && lot.flowers < 0.45 && b.done)) flowerBox(m, o, winter, has('windowFlowers') ? decor!.flowers : lot.bloom < 0.5 ? '#d8342a' : '#e0508a');
      }
      if (yard) doorIn(m, doorHole, doorway, glass, l.porch ? 0 : 0.1);
      if (walls !== 'plaster') return;
      if (socle && stage.coat === 1) {
        const p = paint(colour, 0.3 + wear);
        const edges = yard ? [-half, doorHole.x - DOOR.w / 2 - 0.03, doorHole.x + DOOR.w / 2 + 0.03, half] : [-half, half];
        for (let k = 0; k < edges.length; k += 2) paintedBand(m, [edges[k], edges[k + 1]], plinth + 0.042, 0.08, p);
      }
      if (banded) paintedBand(m, span, WALL_TOP - 0.052, 0.034, paint(style.facade === 'band' ? '#f4efe4' : colour, 0.12 + wear), style.facade === 'band' ? paint(colour, 0.12 + wear) : undefined);
    }, turn);
  });

  if (stage.walls < 1) return finish();

  if (l.porch) porch();
  // Rafters show until the covering has reached them.
  if (stage.cover < 1) rafters(m, roof);
  if (stage.cover > 0) {
    if (thatched) thatch(m, roof, age, stage.cover);
    else tiled(m, roof, { kind: saxon ? 'tile' : 'shingle', tones: saxon ? shades(style.covering!) : lot.shakes, age, cover: stage.cover });
  }
  const lines = roofLines(roof);
  m.mark('roof', [roof.cx - lines.half, lines.low, lines.z0], [roof.cx + lines.half, lines.top, lines.z1]);
  lines.ends.forEach(({ from }, i) => {
    if (from < WALL_TOP + 0.03) return;
    const g = { half: roof.hw, tip: (lines.top - from) / lines.pitch, y0: WALL_TOP, y1: from };
    m.placed([roof.cx, 0, i ? z1 : z0], () => {
      if (style.facade === 'plasterGable' && i === 0) plasteredGable(m, g, walls === 'brick' && lot.logs < 0.3 ? 'brick' : 'limedBrick', walls === 'brick' && lot.logs < 0.3 ? brickAt(0, 1) : paint(lime, wear), blend(paint('#f4efe4', wear), paint(colour, wear), washed ? 0 : 0.25));
      else boardedGable(m, g, shaded(wood, 0.92));
    }, i ? 0 : Math.PI);
  });
  chimney();
  if (!b.done) return finish();

  if (b.upgrade) scaffold(m, x1 + l.porch, l.door + 0.18, z1);
  streetSide();
  yard();
  if (worn) {
    // A pole props the back wall.
    m.pole('wood', [x0 + 0.2, -0.03, z1 + 0.24], [x0 + 0.2, 0.42, z1 + 0.01], 0.014, 0.012, shaded(wood, 0.8), 6);
    m.mark('prop', [x0 + 0.19, 0, z1], [x0 + 0.21, 0.42, z1 + 0.24]);
  }
  finish();

  function finish(): void {
    m.finish(into, l.side, winter);
    into.userData.parts = m.parts;
    into.userData.walls = walls;
  }

  function porch(): void {
    const out = x1 + l.porch - 0.024;
    const tone = shaded(wood, 0.86);
    m.block('stone', [x1 + l.porch / 2 + 0.005, (0.04 + foot) / 2, (z0 + z1) / 2], [l.porch + 0.01, 0.04 - foot, l.length], paint('#cfc6b8'), 2);
    for (let i = 0; i < 4; i++) m.block('wood', [x1 + ((i + 0.5) * l.porch) / 4, 0.045, (z0 + z1) / 2], [l.porch / 4 - 0.002, 0.012, l.length + 0.008], shaded(tone, m.vary(0.8, 1.05)), 2);
    m.mark('porch', [x1, 0, z0], [x1 + l.porch, 0.05, z1]);
    m.block('stone', [x1 + l.porch + 0.045, 0, l.door], [0.08, 0.05, DOOR.w + 0.06], paint('#d6cfc2'));
    porchCeiling(m, l, x1, tone);
    const beam = 0.036;
    m.block('wood', [out, WALL_TOP - beam / 2, (z0 + z1) / 2], [0.034, beam, l.length], shaded(tone, 0.95), 2);
    for (const z of [z0 + 0.017, z1 - 0.017]) m.block('wood', [x1 + l.porch / 2 - 0.012, WALL_TOP - beam / 2, z], [l.porch - 0.034, beam - 0.004, 0.03], shaded(tone, 0.9), 0);
    const kind = style.porch === 'carvedPosts' ? 'carved' : style.porch === 'balustrade' ? 'turned' : lot.stack < 0.5 ? 'plain' : 'turned';
    const gap: V2 = [l.door, DOOR.w / 2 + 0.035];
    const n = large ? 6 : 4;
    const set = postSpots(z0 + 0.02, z1 - 0.02, [gap], n);
    // One each side of the door too, unless another stands there already.
    const beside = [l.door - gap[1], l.door + gap[1]].filter((z) => set.every((o) => Math.abs(o - z) > 0.085));
    const spots = [...set, ...beside].sort((a, b2) => a - b2);
    for (const z of spots) porchPost(m, [out, FLOOR, z], WALL_TOP - beam - FLOOR, kind, tone);
    // A rail between the posts, but not before the door.
    for (let i = 0; i + 1 < spots.length; i++) {
      const [a, c] = [spots[i] + 0.015, spots[i + 1] - 0.015];
      if (a < l.door && c > l.door) continue;
      if (kind === 'carved') {
        m.block('wood', [out, FLOOR + 0.014, (a + c) / 2], [0.034, 0.024, c - a], shaded(tone, 0.9), 2);
        m.mark('porchSill', [out - 0.017, FLOOR, a], [out + 0.017, FLOOR + 0.026, c]);
      } else m.placed([out, 0, (a + c) / 2], () => balustrade(m, [(a - c) / 2, (c - a) / 2], FLOOR + 0.012, 0.125, tone, style.porch === 'balustrade'), Math.PI / 2);
    }
  }

  function chimney(): void {
    const [a, c] = [lines.z0 + lines.ends[0].back, lines.z1 - lines.ends[1].back];
    const at: V3 = [roof.cx + (lot.stack < 0.5 ? 0.07 : -0.07), 0, a + (c - a) * lot.chimney];
    const y0 = roofHeight(roof, at[0]) - 0.1;
    const y1 = lines.top + m.vary(0.1, 0.17);
    const bricks = saxon || lot.stack < 0.35;
    const [name, p]: [Surface, Paint] = bricks ? ['brick', paint('#e6d5c8')] : ['plaster', paint(lime, 0.3 + wear, 0.92)];
    const [w, d] = [m.vary(0.085, 0.105), m.vary(0.085, 0.12)];
    m.block(name, [at[0], (y0 + y1) / 2, at[2]], [w, y1 - y0, d], p, 1);
    m.block(name, [at[0], y1 - 0.012, at[2]], [w + 0.022, 0.02, d + 0.022], shaded(p, 0.92), 0);
    m.block(name, [at[0], y1 + 0.006, at[2]], [w + 0.006, 0.016, d + 0.006], shaded(p, 0.8), 0);
    // Black with soot inside, under a slab on four little feet.
    m.block('stone', [at[0], y1 + 0.0145, at[2]], [w * 0.7, 0.003, d * 0.7], paint('#1a1613', 1, 0.4));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.block(name, [at[0] + sx * w * 0.38, y1 + 0.028, at[2] + sz * d * 0.38], [0.016, 0.03, 0.016], shaded(p, 0.75), 1);
    m.block('stone', [at[0], y1 + 0.048, at[2]], [w + 0.016, 0.011, d + 0.016], paint('#b8aea0'), 0);
    m.mark('chimney', [at[0] - w / 2, y0, at[2] - d / 2], [at[0] + w / 2, y1 + 0.054, at[2] + d / 2]);
    into.userData.smoke = new THREE.Vector3(at[0] * l.side, y1 + 0.07, at[2]);
  }

  function streetSide(): void {
    const grand = opts.gate || has('gate');
    const kind: GateKind = style.gate === 'szekely' ? 'szekely' : style.gate === 'archway' ? 'archway' : style.gate === 'low' ? 'low' : !grand ? 'plain' : style.gate === 'carvedWalkers' ? 'walkers' : 'covered';
    const mark = has('gate') ? decor!.gate : (look.familyColor ?? opts.shutters);
    const coating = paint(mark, 0.22 + lot.age * 0.14 + rough * 0.24);
    const masonry = paint(lime, wear + 0.08, 0.96);
    const tiles = shades(style.covering ?? '#b05a3a');
    const x = Math.abs(l.gate);
    const [from, to] = GATE_REACH[kind];
    const line = (u: number) => ground(u * l.side, PLOT_FRONT);
    m.placed([x, line(x), PLOT_FRONT], () => gate(m, { kind, grand, coat: coating, wood: shaded(wood, 0.96), plaster: masonry, tiles, inscription: opts.gate ? opts.inscription : undefined }));
    m.mark('gate', [x + from, 0, PLOT_FRONT - 0.03], [x + to, 0.6, PLOT_FRONT + 0.03]);
    const fence = { kind: style.fence ?? ('picket' as const), wood: shaded(wood, 0.92), coat: lot.bench < 0.45 ? shaded(wood, 1.02) : paint(lot.bench < 0.75 ? '#e9e2d2' : colour, 0.42), plaster: masonry, tiles, loose: 0.07 + rough * 0.3 + (worn ? 0.2 : 0) };
    // From the plot's corners up to the gate. The corners' posts belong to the fences between the plots.
    m.placed([0, 0, PLOT_FRONT], () => {
      streetFence(m, [-l.half + 0.015, x + from], line, fence);
      streetFence(m, [x + to, l.half - 0.015], line, fence);
    });
    if (lot.bench < 0.6) bench(m, [(x0 + x1) / 2 + (lot.bench < 0.3 ? 0.18 : -0.16), 0, z0 - 0.052]);
  }

  function yard(): void {
    const back = (look.plotDepth ?? balance.map.plotDepth) + PLOT_FRONT;
    const at = (x: number, z: number): V3 => [x, ground(x * l.side, z), z];
    if (lot.stack < 0.72) {
      const long = m.vary(0.3, l.width - 0.12);
      // Against the back wall, near one corner or the other, the chopping block out in the yard.
      const x = lot.logs < 0.5 ? x0 + long / 2 + 0.04 : x1 - long / 2 - 0.04;
      m.placed(at(x, z1 + 0.085), () => firewood(m, { long, high: m.vary(0.13, 0.3), tone: shaded(wood, 1.02), lid: lot.stack < 0.4, block: lot.stack > 0.25 }));
    }
    // The long pole of a sweep runs down the yard, which behind a large house or on a short plot is too short for one.
    const swept = lot.well < 0.24 && !large && back > 2;
    // Clear of the back fence; with no room for that behind the house, there is none.
    const wellAt = Math.min(z1 + 0.42, 2.25, back - 0.22);
    if (lot.well < 0.4 && wellAt > z1 + 0.2) m.placed(at(l.half - 0.4, wellAt), () => well(m, swept ? 'sweep' : 'windlass', winter), swept ? -1.95 : 0);
    const [tree, line] = [Math.min(z1 + 0.62, 2.2, back - 0.16), Math.min(z1 + 0.3, 2.35)];
    if (has('fruitTree')) m.placed([0, at(-0.45, tree)[1], 0], () => m.prop(fruitTree(-0.45, tree, look.season, decor!.fruit)));
    if (has('washingLine')) m.placed([0, at(0.07, line)[1], 0], () => m.prop(washingLine(-0.2, 0.34, line, decor!.washing)));
  }
}

const streetWindows = (width: number): Opening[] => [-1, 1].map((s) => ({ x: s * width * 0.245, ...WINDOW }));

/** The yard wall's windows, one each side of the door where there is room (x runs towards the street). */
function yardWindows(l: HouseLayout, large: boolean): Opening[] {
  const mid = l.front + l.length / 2;
  const door = mid - l.door;
  const room = DOOR.w / 2 + WINDOW.w + 0.1;
  const spots = large ? [0.62, 0.24, -0.14, -0.52] : [0.32, -0.02, -0.34];
  return spots.filter((x) => Math.abs(x - door) > room && Math.abs(x) < l.length / 2 - 0.15).map((x) => ({ x, ...WINDOW }));
}

/** Bare rafters in pairs, a tie across each, and laths along them for the covering. */
function rafters(m: HouseMesh, r: RoofShape): void {
  const l = roofLines(r);
  const tone = paint('#b0926c');
  const [a, b] = [l.z0 + l.ends[0].back, l.z1 - l.ends[1].back];
  const n = Math.max(2, Math.round((b - a) / 0.2) + 1);
  const drop = -0.024;
  for (let i = 0; i < n; i++) {
    const z = a + ((b - a) * i) / (n - 1);
    for (const s of [-1, 1]) m.pole('wood', [r.cx + s * l.half, l.low + drop, z], [r.cx, l.top + drop, z], 0.014, 0.012, shaded(tone, m.vary(0.8, 1.05)), 4);
    m.block('wood', [r.cx, r.wallTop + 0.01, z], [r.hw * 2, 0.022, 0.022], tone, 0);
  }
  l.ends.forEach((e, i) => {
    if (e.back < 0.02) return;
    for (const s of [-1, 0, 1]) m.pole('wood', [r.cx + s * e.back, e.from + drop, i ? l.z1 : l.z0], [r.cx, l.top + drop, i ? b : a], 0.014, 0.012, tone, 4);
  });
  m.block('wood', [r.cx, l.top + drop, (a + b) / 2], [0.024, 0.024, b - a + 0.02], tone, 2);
}

/** What lies about a building site: logs, a heap of reed or shingles, and the string round the plan. */
function buildersYard(m: HouseMesh, x0: number, x1: number, z0: number, z1: number, thatched: boolean): void {
  const pale = paint('#c2a67e');
  for (let i = 0; i < 5; i++) m.pole('wood', [x1 + 0.2 + (i % 3) * 0.045 + (i > 2 ? 0.022 : 0), 0.022 + (i > 2 ? 0.038 : 0), z1 - 0.62], [x1 + 0.2 + (i % 3) * 0.045 + (i > 2 ? 0.022 : 0), 0.022 + (i > 2 ? 0.038 : 0), z1 - 0.08], 0.022, 0.019, shaded(pale, m.vary(0.8, 1.05)), 7);
  if (thatched) for (let i = 0; i < 6; i++) {
    const at: V3 = [x0 + 0.1 + (i % 4) * 0.085 + (i > 3 ? 0.04 : 0), 0.035 + (i > 3 ? 0.06 : 0), z1 + 0.1];
    m.pole('thatch', at, add(at, [0, 0, 0.3]), 0.043, 0.034, paint('#fff2cf', 1, m.vary(0.8, 1.05)), 8);
    m.pole('thatch', add(at, [0, 0, 0.14]), add(at, [0, 0, 0.155]), 0.043, 0.043, paint('#8a6a44'), 8);
  } else for (let i = 0; i < 5; i++) m.block('wood', [x0 + 0.24, 0.02 + i * 0.03, z1 + 0.2], [0.24, 0.026, 0.13], shaded(pale, m.vary(0.75, 1.05)), 2);
  for (const [x, z] of [[x0 - 0.03, z0 - 0.06], [x1 + 0.06, z0 - 0.06], [x1 + 0.06, z1 + 0.05], [x0 - 0.03, z1 + 0.05]]) m.pole('wood', [x, -0.05, z], [x, 0.14, z], 0.009, 0.008, pale, 5);
}

/** Poles lashed together and boards on them along the yard wall, while builders work on an upgrade. */
function scaffold(m: HouseMesh, x: number, z0: number, z1: number): void {
  const pole = paint('#b0926c');
  const n = Math.max(2, Math.round((z1 - z0) / 0.4) + 1);
  for (let i = 0; i < n; i++) {
    const z = z0 + ((z1 - z0) * i) / (n - 1);
    for (const out of [0.025, 0.115]) m.pole('wood', [x + out, -0.04, z], [x + out, WALL_TOP + 0.12, z], 0.009, 0.008, pole, 5);
    m.pole('wood', [x + 0.01, 0.3, z + 0.012], [x + 0.13, 0.3, z + 0.012], 0.008, 0.008, pole, 5);
  }
  for (const out of [0.045, 0.09]) m.block('wood', [x + out, 0.315, (z0 + z1) / 2], [0.042, 0.011, z1 - z0 + 0.06], shaded(pole, m.vary(0.85, 1.05)), 2);
  m.mark('scaffold', [x, 0, z0], [x + 0.13, WALL_TOP + 0.12, z1]);
}
