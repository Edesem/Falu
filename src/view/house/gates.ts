import { add, blend, paint, shaded, type HouseMesh, type Paint, type V2, type V3 } from './houseMesh';
import { tiled } from './roofSkins';
import { buildNameBoard } from '../villageSign';

/*
 * Gates and street fences, made in the frame of the fence line: x along the street, y up, the street at -z.
 * A gate is centred on x = 0, where the villagers walk through it.
 */

export type GateKind = 'low' | 'plain' | 'covered' | 'walkers' | 'szekely' | 'archway';
export type FenceKind = 'picket' | 'board' | 'wattle' | 'wall';

export interface GateLook {
  kind: GateKind;
  /** The one the family paid for: carved and painted. */
  grand: boolean;
  /** The colour of its paint or carving, and the wood's own. */
  coat: Paint;
  wood: Paint;
  /** A masonry gate's plaster and tiles. */
  plaster: Paint;
  tiles: readonly string[];
  inscription?: string;
}

/** What a gate takes up of the fence line, each way from its middle. */
export const GATE_REACH: Record<GateKind, V2> = { low: [-0.155, 0.155], plain: [-0.185, 0.185], covered: [-0.2, 0.2], walkers: [-0.2, 0.2], szekely: [-0.485, 0.255], archway: [-0.27, 0.255] };

const IRON = paint('#3a3633', 1, 0.42);
const DARK = paint('#1c1512', 1, 0.3);
const CREAM = paint('#efe4c8', 0.22);

/** A post of the gate, set in the ground. */
function post(m: HouseMesh, x: number, w: number, h: number, p: Paint): void {
  m.block('wood', [x, h / 2 - 0.07, 0], [w, h + 0.14, w], p, 1);
  // Its foot is dark with splashed mud.
  m.block('wood', [x, 0.018, 0], [w * 1.12, 0.05, w * 1.12], shaded(p, 0.62), 1);
  m.mark('gatePost', [x - w / 2, 0, -w / 2], [x + w / 2, h, w / 2]);
}

/** A leaf hung at `hinge`, `w` wide, standing open inwards by `open` (radians); `dir` is the way it reaches when shut. */
function leaf(m: HouseMesh, hinge: number, dir: 1 | -1, open: number, w: number, [y0, y1]: V2, p: Paint, style: 'pales' | 'boards'): void {
  m.placed([hinge, 0, 0.012], () => {
    const n = Math.max(3, Math.round(w / (style === 'pales' ? 0.036 : 0.044)));
    const step = w / n;
    const h = y1 - y0;
    for (let i = 0; i < n; i++) {
      const x = dir * (i + 0.5) * step;
      const half = (step * (style === 'pales' ? 0.72 : 0.96)) / 2;
      const top = y1 + (style === 'pales' ? Math.sin(((i + 0.5) / n) * Math.PI) * h * 0.12 : 0) + (m.rand() - 0.5) * 0.004;
      const c = shaded(p, m.vary(0.84, 1.1));
      if (style === 'pales') m.cutout('wood', [[x - half, y0], [x + half, y0], [x + half, top - half], [x, top], [x - half, top - half]], -0.004, 0.008, c);
      else m.block('wood', [x, (y0 + top) / 2, 0], [half * 2, top - y0, 0.009 * m.vary(0.85, 1.15)], c, 1);
    }
    const back = 0.009;
    const mid = (dir * w) / 2;
    for (const at of [0.17, 0.8]) {
      m.block('wood', [mid, y0 + h * at, back], [w, 0.021, 0.01], shaded(p, 0.88));
      m.block('wood', [dir * w * 0.36, y0 + h * at, -0.0075], [w * 0.72, 0.008, 0.004], IRON);
    }
    m.pole('wood', [dir * 0.008, y0 + h * 0.2, back], [dir * (w - 0.012), y0 + h * 0.77, back], 0.011, 0.011, shaded(p, 0.84), 4);
  }, -dir * open);
}

/** A disc cut into a flower of `petals`, as carved on gate posts: painted ground, pale petals, a boss in the middle. */
function rosette(m: HouseMesh, x: number, y: number, z: number, r: number, ground: Paint, petals = 6): void {
  m.pole('wood', [x, y, z], [x, y, z - 0.005], r, r * 0.94, ground, 14);
  const n = petals * 4;
  m.cutout('wood', Array.from({ length: n }, (_, i): V2 => {
    const t = (i / n) * Math.PI * 2;
    const k = r * (0.52 + 0.34 * Math.cos(t * petals));
    return [x + Math.cos(t) * k, y + Math.sin(t) * k];
  }), z - 0.008, 0.004, CREAM);
  m.pole('wood', [x, y, z - 0.007], [x, y, z - 0.0105], r * 0.2, r * 0.14, ground, 6);
  m.mark('gateCarving', [x - r, y - r, z - 0.01], [x + r, y + r, z]);
}

/** A tulip on its stem, the other thing carved everywhere. */
function tulip(m: HouseMesh, x: number, y: number, z: number, k: number, p: Paint, down = false): void {
  const shape: V2[] = [[0.12, 0], [0.12, 0.42], [0.62, 0.58], [0.78, 1.25], [0.36, 0.98], [0, 1.4], [-0.36, 0.98], [-0.78, 1.25], [-0.62, 0.58], [-0.12, 0.42], [-0.12, 0]];
  m.cutout('wood', shape.map(([a, b]): V2 => [x + a * k, y + (down ? -b : b) * k]), z - 0.004, 0.005, p);
  m.mark('gateCarving', [x - k * 0.8, y - (down ? 1.4 * k : 0), z - 0.004], [x + k * 0.8, y + (down ? 0 : 1.4 * k), z]);
}

/** Two braces that make a round-headed way between posts at `a` and `b`, up to a beam at `top`. */
function arch(m: HouseMesh, a: number, b: number, top: number, reach: number, depth: number, p: Paint): void {
  for (const [x, s] of [[a, 1], [b, -1]] as const) {
    const n = 5;
    const inner = Array.from({ length: n + 1 }, (_, i): V2 => {
      const t = (i / n) * (Math.PI / 2);
      return [x + s * reach * (1 - Math.cos(t)), top - reach + reach * Math.sin(t)];
    });
    // The spandrel between the curve, the post and the beam, with a proud rib along the curve.
    m.cutout('wood', [...inner, [x, top]], -depth * 0.28, depth * 0.56, shaded(p, 0.8));
    for (let i = 0; i < n; i++) m.pole('wood', [...inner[i], 0], [...inner[i + 1], 0], depth * 0.5, depth * 0.5, p, 4, false);
    m.mark('gateBrace', [Math.min(x, x + s * reach), top - reach, -depth / 2], [Math.max(x, x + s * reach), top, depth / 2]);
  }
}

/** The long shingled roof over a gate, hipped at its ends, its ridge along the street. */
function roof(m: HouseMesh, a: number, b: number, y: number, hw: number, rise: number, eaves: number, tones: readonly string[], kind: 'shingle' | 'tile' = 'shingle'): void {
  m.placed([(a + b) / 2, 0, 0], () => tiled(m, { cx: 0, hw, z0: (a - b) / 2, z1: (b - a) / 2, wallTop: y, rise, eaves, verge: eaves, hips: [0.999, 0.999] }, { kind, tones, age: 0.5, scale: 0.82 }), Math.PI / 2);
  m.mark('gateRoof', [a - eaves, y - 0.03, -hw - eaves], [b + eaves, y + rise, hw + eaves]);
}

const SHAKES = ['#c4bbae', '#aaa298', '#d0c7b8', '#918a82'];

function name(m: HouseMesh, text: string | undefined, x: number, y: number, z: number, w: number): void {
  if (!text) return;
  const board = buildNameBoard(text, w, 0.055);
  board.name = 'gateInscription';
  board.userData = { text };
  board.position.set(x, y, z);
  m.prop(board);
}

/** A stake each side, no higher than the fence needs, and one small door of odd boards ajar between them. The one paid for is painted, its posts carved. */
function lowGate(m: HouseMesh, { grand, coat, wood, inscription }: GateLook): void {
  const [x, h] = [0.138, m.vary(0.225, 0.25)];
  for (const s of [-1, 1]) {
    const p = shaded(wood, m.vary(0.78, 0.95));
    const top = h * m.vary(0.94, 1);
    // Hardly worked: round, and not quite upright.
    m.pole('wood', [s * x, -0.07, 0], [s * x + m.vary(-0.008, 0.008), top, 0], 0.019, 0.015, p, 7);
    m.mark('gatePost', [s * x - 0.019, 0, -0.019], [s * x + 0.019, top, 0.019]);
    if (grand) rosette(m, s * x, h * 0.72, -0.016, 0.019, coat);
  }
  const [w, y0, y1] = [x * 2 - 0.046, 0.03, h * 0.82];
  const door = grand ? coat : blend(wood, coat, 0.3);
  leaf(m, 0.12, -1, 1.42 + m.vary(0, 0.12), w, [y0, y1], door, grand ? 'pales' : 'boards');
  m.mark('gateDoor', [-0.115, y0, 0], [0.12, y1, 0.02]);
  m.mark('gateWay', [-0.119, 0, -0.02], [0.119, h, 0.02]);
  // Too low to carry a name over the way: it hangs on the fence beside it.
  name(m, inscription, -0.31, 0.125, -0.03, 0.25);
}

/** Two stout posts with cut caps and a pair of palings doors, painted, standing open on the yard. */
function plainGate(m: HouseMesh, { coat, wood }: GateLook): void {
  const [x, h] = [0.165, m.vary(0.38, 0.43)];
  for (const s of [-1, 1]) {
    post(m, s * x, 0.042, h, wood);
    m.pole('wood', [s * x, h, 0], [s * x, h + 0.013, 0], 0.037, 0.037, shaded(wood, 0.85), 4);
    m.pole('wood', [s * x, h + 0.013, 0], [s * x, h + 0.05, 0], 0.03, 0.002, shaded(wood, 0.95), 4);
    leaf(m, s * (x - 0.021), s > 0 ? -1 : 1, 1.02, 0.14, [0.035, h * 0.76], coat, 'pales');
  }
  m.mark('gateWay', [-0.144, 0, -0.02], [0.144, h, 0.02]);
}

/** A carved gate under a little roof: two posts, a round-headed way and doors standing open. */
function coveredGate(m: HouseMesh, { coat, wood, inscription, kind }: GateLook): void {
  const walkers = kind === 'walkers';
  const [x, w, h] = [walkers ? 0.168 : 0.172, walkers ? 0.062 : 0.05, 0.56];
  for (const s of [-1, 1]) {
    post(m, s * x, w, h, wood);
    const face = -w / 2;
    if (walkers) {
      // The column down each post: squares and rosettes by turns, painted in the family's colour.
      for (let i = 0; i < 6; i++) {
        const y = 0.1 + i * 0.07;
        if (i % 2) rosette(m, s * x, y, face, 0.024, coat, 8);
        else {
          for (const [k, p] of [[0.046, coat], [0.028, CREAM]] as const) m.block('wood', [s * x, y, face - (k < 0.04 ? 0.006 : 0.002)], [k, k, 0.006], p);
          m.mark('gateCarving', [s * x - 0.023, y - 0.023, face - 0.009], [s * x + 0.023, y + 0.023, face]);
        }
      }
    } else {
      // A twisted rope between two suns.
      for (const y of [0.13, 0.42]) rosette(m, s * x, y, face, 0.022, coat);
      for (let y = 0.17; y < 0.385; y += 0.02) {
        m.placed([s * x, y, face - 0.001], () => m.pole('wood', [-0.013, -0.007, 0], [0.013, 0.007, 0], 0.006, 0.006, coat, 5));
        m.mark('gateCarving', [s * x - 0.013, y - 0.01, face - 0.007], [s * x + 0.013, y + 0.01, face]);
      }
    }
    leaf(m, s * (x - w / 2), s > 0 ? -1 : 1, 1.05, x - w / 2 - 0.003, [0.035, 0.33], coat, 'boards');
  }
  const inner = x - w / 2;
  arch(m, -inner, inner, h - 0.02, 0.1, 0.034, wood);
  m.block('wood', [0, h + 0.012, 0], [x * 2 + w + 0.06, 0.05, w * 0.9], wood);
  for (let i = -4; i <= 4; i++) m.placed([i * 0.042, h + 0.012, -w * 0.45 - 0.002], () => m.block('wood', [0, 0, 0], [0.019, 0.019, 0.006], i % 2 ? coat : CREAM), 0, Math.PI / 4);
  m.mark('gateBeam', [-x - w / 2 - 0.03, h - 0.013, -w * 0.45], [x + w / 2 + 0.03, h + 0.037, w * 0.45]);
  m.mark('gateWay', [-inner, 0, -0.02], [inner, h - 0.02, 0.02]);
  roof(m, -x - w / 2 - 0.01, x + w / 2 + 0.01, h + 0.045, 0.05, 0.085, 0.035, SHAKES);
  if (walkers) {
    m.turned('wood', [0, h + 0.125, 0], [[0, 0.008], [0.012, 0.018], [0.028, 0.02], [0.04, 0.008], [0.05, 0.011], [0.075, 0.001]], coat, 8);
    m.mark('gateFinial', [-0.02, h + 0.125, -0.02], [0.02, h + 0.2, 0.02]);
  }
  name(m, inscription, 0, h - 0.045, -w / 2 - 0.016, 0.25);
}

/**
 * The great gate of the Székely (after the one photographed in Gyergyószentmiklós in 1961): three posts, a wide way for
 * carts under a braced beam and the walkers' door beside it, a pierced panel over the door, and one long shingled roof
 * over all. The one a family pays for is carved and painted from the ground up, with a dovecote under the roof.
 */
function szekelyGate(m: HouseMesh, { grand, coat, wood, inscription }: GateLook): void {
  // The way for carts is the one the villagers use: its middle is x = 0.
  const w = 0.052;
  const [walker, middle, outer] = [-0.458, -0.236, 0.232];
  const h = 0.63;
  for (const x of [walker, middle, outer]) post(m, x, w, h, shaded(wood, m.vary(0.9, 1.08)));
  const [a, b] = [middle + w / 2, outer - w / 2];
  arch(m, a, b, h - 0.03, 0.15, 0.04, wood);
  // The beam in two lifts, its underside notched.
  m.block('wood', [(walker + outer) / 2, h, 0], [outer - walker + w + 0.07, 0.06, w * 0.92], wood);
  m.block('wood', [(walker + outer) / 2, h + 0.044, 0], [outer - walker + w + 0.11, 0.028, w * 1.35], shaded(wood, 0.86));
  m.mark('gateBeam', [walker - w / 2 - 0.035, h - 0.03, -w / 2], [outer + w / 2 + 0.035, h + 0.06, w / 2]);
  m.mark('gateWay', [a, 0, -0.02], [b, h - 0.03, 0.02]);
  for (const [x, dir] of [[a, 1], [b, -1]] as const) leaf(m, x, dir, 1.36, (b - a) / 2 - 0.004, [0.04, 0.36], shaded(wood, 0.95), 'boards');
  // The walkers' door: round-headed, boarded, a little ajar.
  const [c, d] = [walker + w / 2, middle - w / 2];
  const mid = (c + d) / 2;
  const head = 0.42;
  arch(m, c, d, head, 0.06, 0.03, wood);
  m.block('wood', [mid, head + 0.012, 0], [d - c, 0.026, w * 0.8], wood);
  leaf(m, d, -1, 0.3, d - c - 0.004, [0.03, head - 0.006], grand ? coat : shaded(wood, 1.05), 'boards');
  m.mark('gateDoor', [c, 0.02, -0.01], [d, head, 0.03]);
  // Over it a panel of boards pierced with bottle shapes.
  const [p0, p1] = [head + 0.025, h - 0.03];
  const boards = 5;
  for (let i = 0; i < boards; i++) m.block('wood', [c + ((i + 0.5) * (d - c)) / boards, (p0 + p1) / 2, 0], [(d - c) / boards - 0.002, p1 - p0, 0.011], shaded(wood, m.vary(0.82, 1.12)), 1);
  for (let i = 1; i < boards; i++) {
    const x = c + (i * (d - c)) / boards;
    const k = p1 - p0;
    const bottle: V2[] = [[0, 0.12], [0.075, 0.2], [0.075, 0.38], [0.02, 0.5], [0.05, 0.66], [0.05, 0.78], [0, 0.88]];
    const rim = [...bottle, ...bottle.slice(1, -1).reverse().map(([u, v]): V2 => [-u, v])].map(([u, v]): V2 => [x + u * 0.12, p0 + v * k]);
    m.cutout('wood', rim, -0.0085, 0.017, DARK);
  }
  m.mark('gatePanel', [c, p0, -0.01], [d, p1, 0.01]);
  const [left, right] = [walker - w / 2 - 0.012, outer + w / 2 - 0.02];
  let top = h + 0.058;
  if (grand) {
    const face = -w / 2;
    const [green, red] = [paint('#3f6b4a', 0.2), coat];
    // Carved from the ground up: a vine of tulips and roses climbs every post.
    for (const x of [walker, middle, outer]) {
      for (let i = 0; i < 4; i++) {
        const y = 0.09 + i * 0.13;
        rosette(m, x, y, face, 0.0225, i % 2 ? green : red, i % 2 ? 8 : 6);
        if (i < 3) tulip(m, x, y + 0.034, face, 0.026, i % 2 ? red : green);
      }
    }
    for (const x of [a + 0.052, b - 0.052]) tulip(m, x, h - 0.036, -0.013, 0.03, red, true);
    for (let i = 0; i < 9; i++) {
      const x = a + 0.03 + (i * (b - a - 0.06)) / 8;
      if (inscription && Math.abs(x) < 0.17) continue;
      rosette(m, x, h, -w * 0.46, 0.017, i % 2 ? red : green);
    }
    rosette(m, mid, h, -w * 0.46, 0.02, red, 8);
    // The dovecote: a boarded box as long as the gate, with a row of round-headed holes.
    const high = 0.088;
    m.block('wood', [(left + right) / 2, top + high / 2 + 0.035, 0], [right - left, high + 0.07, 0.074], shaded(wood, 1.02));
    const holes = Math.round((right - left) / 0.055);
    for (let i = 0; i < holes; i++) {
      const x = left + ((i + 0.5) * (right - left)) / holes;
      const round = (k: number): V2[] => [[x - k, top + 0.022], [x + k, top + 0.022], ...Array.from({ length: 5 }, (_, j): V2 => [x + Math.cos((j / 4) * Math.PI) * k, top + 0.048 + Math.sin((j / 4) * Math.PI) * k])];
      m.cutout('wood', round(0.0175), -0.0405, 0.081, i % 2 ? red : green);
      m.cutout('wood', round(0.0115), -0.0425, 0.085, DARK);
    }
    m.block('wood', [(left + right) / 2, top + 0.013, 0], [right - left + 0.012, 0.009, 0.1], wood);
    m.mark('gateDovecote', [left, top, -0.037], [right, top + high, 0.037]);
    top += high + 0.028;
  }
  roof(m, left, right, top + 0.012, 0.075, 0.1, 0.045, SHAKES);
  name(m, inscription, (a + b) / 2, h, -w * 0.46 - 0.016, 0.32);
}

/** A Saxon yard's gateway: a plastered wall with a round arch through it, tiled on top, its boarded doors folded back. */
function archway(m: HouseMesh, { grand, coat, plaster, tiles, inscription }: GateLook): void {
  const [r, spring, top] = [0.175, 0.36, grand ? 0.68 : 0.635];
  const [x0, x1] = GATE_REACH.archway;
  const depth = 0.095;
  const curve = (k: number, n = 10): V2[] => Array.from({ length: n + 1 }, (_, i): V2 => [Math.cos((i / n) * Math.PI) * k, spring + Math.sin((i / n) * Math.PI) * k]);
  m.cutout('limedBrick', [[x0, -0.14], [x0, top], [x1, top], [x1, -0.14], [r, -0.14], ...curve(r), [-r, -0.14]], -depth / 2, depth, plaster);
  for (const [a, b] of [[x0, -r], [r, x1]]) m.mark('gatePost', [a, 0, -depth / 2], [b, top, depth / 2]);
  const trim = grand ? shaded(coat, 1.05) : paint('#f1ece0', 0.16);
  // A band round the arch and stones at its feet against the carts' hubs.
  m.cutout('plaster', [[r, spring - 0.012], ...curve(r), [-r, spring - 0.012], [-r - 0.03, spring - 0.012], ...curve(r + 0.03).reverse(), [r + 0.03, spring - 0.012]], -depth / 2 - 0.008, 0.012, trim);
  for (const s of [-1, 1]) {
    m.block('plaster', [s * (r + 0.02), spring - 0.014, 0], [0.056, 0.02, depth + 0.022], trim);
    m.pole('stone', [s * (r + 0.012), -0.05, -depth / 2 - 0.012], [s * (r + 0.004), 0.1, -depth / 2 + 0.006], 0.034, 0.019, paint('#c9c0b2'), 7);
    leaf(m, s * r, s > 0 ? -1 : 1, 1.38, r - 0.004, [0.03, spring + 0.09], grand ? coat : shaded(coat, 0.9), 'boards');
  }
  if (grand) {
    rosette(m, 0, spring + r + 0.052, -depth / 2 - 0.002, 0.028, coat, 8);
    for (const s of [-1, 1]) {
      rosette(m, s * 0.115, spring + r + 0.02, -depth / 2 - 0.002, 0.021, coat);
      tulip(m, s * (r + 0.042), 0.16, -depth / 2 - 0.002, 0.036, coat);
      tulip(m, s * (r + 0.042), 0.25, -depth / 2 - 0.002, 0.036, coat);
      rosette(m, s * (r + 0.042), 0.13, -depth / 2 - 0.002, 0.02, coat);
    }
  }
  m.mark('gateWay', [-r, 0, -depth / 2], [r, spring + r, depth / 2]);
  roof(m, x0, x1, top, depth / 2, 0.055, 0.026, tiles, 'tile');
  name(m, inscription, 0, spring + r + 0.045, -depth / 2 - 0.022, 0.26);
}

export function gate(m: HouseMesh, look: GateLook): void {
  if (look.kind === 'szekely') szekelyGate(m, look);
  else if (look.kind === 'archway') archway(m, look);
  else if (look.kind === 'plain') plainGate(m, look);
  else if (look.kind === 'low') lowGate(m, look);
  else coveredGate(m, look);
}

export interface FenceLook {
  kind: FenceKind;
  wood: Paint;
  coat: Paint;
  plaster: Paint;
  tiles: readonly string[];
  /** The share of its stakes and pales that have come loose. */
  loose: number;
}

/** The street fence from `x0` to `x1`, its foot at `ground`. */
export function streetFence(m: HouseMesh, [x0, x1]: V2, ground: (x: number) => number, look: FenceLook): void {
  const length = x1 - x0;
  if (length < 0.03) return;
  const spans = Math.max(1, Math.round(length / 0.24));
  for (let i = 0; i < spans; i++) {
    const [a, b] = [x0 + (i * length) / spans, x0 + ((i + 1) * length) / spans];
    m.placed([(a + b) / 2, (ground(a) + ground(b)) / 2, 0], () => panel(m, (b - a) / 2, look, i === 0), 0, Math.atan2(ground(b) - ground(a), b - a));
  }
  m.mark('fence', [x0, 0, -0.02], [x1, 0.2, 0.02]);
}

/** A unit of the plain fence between two plots: split pales nailed to two rails, no two of a height. */
export function paling(m: HouseMesh, wood: Paint): void {
  for (const x of [-0.5, -0.17, 0.17]) m.block('wood', [x + 0.014, 0.075, 0.016], [0.028, 0.29, 0.028], shaded(wood, m.vary(0.62, 0.8)), 1);
  for (const y of [0.06, 0.145]) m.block('wood', [0, y, 0.004], [1, 0.02, 0.012], shaded(wood, 0.75), 0);
  const n = 17;
  for (let i = 0; i < n; i++) {
    const h = m.vary(0.165, 0.215);
    m.placed([-0.5 + (i + 0.5) / n, 0, -0.007], () => m.block('wood', [0, h / 2 - 0.01, 0], [m.vary(0.026, 0.04), h + 0.02, 0.009], shaded(wood, m.vary(0.7, 1.05)), 1), 0, m.vary(-0.045, 0.045));
  }
}

function panel(m: HouseMesh, half: number, { kind, wood, coat, plaster, tiles, loose }: FenceLook, first: boolean): void {
  const stake = (x: number, h: number, w = 0.03) => m.block('wood', [x, h / 2 - 0.05, 0.012], [w, h + 0.1, w], shaded(wood, m.vary(0.75, 0.95)), 1);
  if (kind === 'wall') {
    m.block('limedBrick', [0, 0.1, 0], [half * 2, 0.36, 0.05], plaster);
    const n = Math.max(1, Math.round((half * 2) / 0.05));
    for (let i = 0; i < n; i++) {
      const x = -half + ((i + 0.5) * half * 2) / n;
      const p = shaded(paint(m.pick(tiles)), m.vary(0.75, 1.15));
      // Two rows of tiles leaning together, and a half-round one over them.
      for (const s of [-1, 1]) m.placed([x, 0.296, s * 0.021], () => m.block('clay', [0, 0, 0], [(half * 2) / n - 0.003, 0.008, 0.052], p, 2), 0, 0, s * 0.5);
      m.pole('clay', [x - half / n, 0.311, 0], [x + half / n + 0.004, 0.311, 0], 0.0155, 0.0135, shaded(p, 0.92), 6);
    }
    return;
  }
  if (first) stake(-half + 0.012, 0.24);
  stake(half - 0.012, 0.24);
  if (kind === 'wattle') {
    // Withies woven in and out of the stakes.
    const n = Math.max(2, Math.round((half * 2) / 0.058));
    const step = (half * 2) / n;
    for (let i = 1; i < n; i++) m.pole('wood', [-half + i * step, -0.05, 0], [-half + i * step + (m.rand() - 0.5) * (m.rand() < loose ? 0.07 : 0.008), m.vary(m.rand() < loose ? 0.12 : 0.19, 0.225), 0], 0.0075, 0.006, shaded(wood, m.vary(0.7, 0.95)), 5);
    for (let r = 0; r < 9; r++) {
      // A top row or two has rotted away along a loose stretch.
      if (r > 6 && m.rand() < loose) continue;
      const y = 0.022 + r * 0.0185;
      const p = shaded(blend(wood, paint('#a8926f'), m.rand() * 0.7), m.vary(0.72, 1.15));
      for (let i = 0; i < n; i++) {
        const side = ((i + r) % 2 ? 1 : -1) * 0.0085;
        const at = (x: number, z: number): V3 => [x, y + (m.rand() - 0.5) * 0.004, z];
        m.pole('wood', at(-half + i * step, -side), at(-half + (i + 1) * step, side), 0.0086, 0.0086, p, 4, false);
      }
    }
    return;
  }
  const board = kind === 'board';
  for (const y of board ? [0.055, 0.2] : [0.05, 0.135]) m.block('wood', [0, y, 0.007], [half * 2, 0.018, 0.012], shaded(wood, 0.82));
  const n = Math.max(1, Math.round((half * 2) / (board ? 0.036 : 0.043)));
  for (let i = 0; i < n; i++) {
    const x = -half + ((i + 0.5) * half * 2) / n;
    const w = (half / n) * (board ? 0.95 : 0.62);
    const h = (board ? 0.262 : 0.182) * m.vary(0.95, 1.05);
    const p = shaded(board ? wood : coat, m.vary(0.76, 1.12));
    // Now and then one has come loose and leans.
    const lean = m.rand() < loose ? m.vary(-0.16, 0.16) : (m.rand() - 0.5) * 0.02;
    m.placed([x, 0, -0.006], () => m.cutout('wood', board ? [[-w, 0.01], [w, 0.01], [w, h - 0.012], [w * 0.4, h], [-w * 0.4, h], [-w, h - 0.012]] : [[-w, 0.014], [w, 0.014], [w, h - w * 1.3], [0, h], [-w, h - w * 1.3]], -0.0045, 0.009, p), 0, lean);
  }
}

/** Something to sit on by the street wall: a plank on two trestles. */
export function bench(m: HouseMesh, at: V3): void {
  m.placed(at, () => {
    m.block('wood', [0, 0.095, 0], [0.24, 0.014, 0.062], paint('#a08a6c'));
    for (const s of [-1, 1]) for (const z of [-0.016, 0.016]) m.pole('wood', add([0, 0, 0], [s * 0.092, -0.02, z * 1.5]), [s * 0.084, 0.09, z], 0.0085, 0.0085, paint('#7d6a52'), 4);
  });
}
