import { fbm } from '../noise';
import { add, blend, cross, lerp3, paint, shaded, sub, unit, type HouseMesh, type Paint, type V2, type V3 } from './houseMesh';

/** The shape of a roof over walls of half-width `hw` round `cx`, its ridge along z. */
export interface RoofShape {
  cx: number;
  hw: number;
  /** Where the walls begin and end (z), and how high they go. */
  z0: number;
  z1: number;
  wallTop: number;
  rise: number;
  /** How far the eaves hang over the walls, and the roof's ends over a gable. */
  eaves: number;
  verge: number;
  /** The share of the roof's height, from the top, that slopes back at the street and the yard end: 0 a gable, 1 a full hip. */
  hips: V2;
}

export interface RoofLines {
  top: number;
  /** The height of the eaves. */
  low: number;
  /** Half the width at the eaves. */
  half: number;
  pitch: number;
  z0: number;
  z1: number;
  /** For each end: where its slope begins (height) and how far back it runs. */
  ends: { from: number; back: number }[];
}

export function roofLines(r: RoofShape): RoofLines {
  const pitch = r.rise / r.hw;
  const half = r.hw + r.eaves;
  const top = r.wallTop + r.rise;
  const low = top - half * pitch;
  const ends = r.hips.map((hip) => ({ from: top - hip * (top - low), back: (hip * (top - low)) / pitch }));
  const over = (hip: number) => (hip >= 1 ? r.eaves : r.verge);
  return { top, low, half, pitch, z0: r.z0 - over(r.hips[0]), z1: r.z1 + over(r.hips[1]), ends };
}

/** How high the roof's underside is over a point beside the ridge. */
export const roofHeight = (r: RoofShape, x: number): number => r.wallTop + r.rise - Math.abs(x - r.cx) * (r.rise / r.hw);

/** One slope: `at(u, t, h)` is the point `u` along the eaves, `t` (0 to 1) of the way up and `h` above it. */
interface Slope {
  at: (u: number, t: number, h: number) => V3;
  normal: V3;
  /** The way along the eaves, to the right seen from outside. */
  along: V3;
  up: V3;
  length: number;
  span: (t: number) => V2;
  /** How much sun it gets, 0 to 1. */
  sun: number;
}

function slopes(r: RoofShape): Slope[] {
  const l = roofLines(r);
  const out: Slope[] = [];
  const slope = (origin: V3, along: V3, ridge: V3, span: (t: number) => V2) => {
    const rise = sub(ridge, origin);
    const length = Math.hypot(...rise);
    const up = unit(rise);
    const normal = unit(cross(along, up));
    out.push({ at: (u, t, h) => add(add(add(origin, along, u), up, t * length), normal, h), normal, along, up, length, span, sun: Math.max(0, 0.55 + normal[0] * 0.5 - normal[2] * 0.35) });
  };
  const mid = (l.z0 + l.z1) / 2;
  const reach = (l.z1 - l.z0) / 2;
  const inset = (end: number, t: number) => Math.max(0, l.ends[end].back - l.half * (1 - t));
  // Facing the right-hand slope from outside, the street is on the left; facing the other, on the right.
  slope([r.cx + l.half, l.low, mid], [0, 0, -1], [r.cx, l.top, mid], (t) => [-reach + inset(1, t), reach - inset(0, t)]);
  slope([r.cx - l.half, l.low, mid], [0, 0, 1], [r.cx, l.top, mid], (t) => [-reach + inset(0, t), reach - inset(1, t)]);
  l.ends.forEach((e, i) => {
    if (e.back < 0.02) return;
    const [z, s] = i ? [l.z1, 1] : [l.z0, -1];
    slope([r.cx, e.from, z], [s, 0, 0], [r.cx, l.top, z - s * e.back], (t) => [-e.back * (1 - t), e.back * (1 - t)]);
  });
  return out;
}

const clamp = (v: number, [a, b]: V2) => Math.min(b, Math.max(a, v));

/** The boards under the covering: seen from below at the eaves, and dark between whatever lies on top. */
function lining(m: HouseMesh, r: RoofShape, name: 'wood' | 'thatch', p: Paint): void {
  for (const s of slopes(r)) {
    // A side slope bends where its ends begin to slope back.
    const bends = [0, ...roofLines(r).ends.map((e) => 1 - e.back / roofLines(r).half), 1].filter((t) => t >= 0 && t <= 1).sort((a, b) => a - b);
    for (let i = 0; i + 1 < bends.length; i++) {
      const [t0, t1] = [bends[i], bends[i + 1]];
      if (t1 - t0 < 1e-6) continue;
      const [[a, b], [d, c]] = [s.span(t0), s.span(t1)];
      const uv: V2[] = [[a, t0 * s.length], [b, t0 * s.length], [c, t1 * s.length], [d, t1 * s.length]];
      const top = [s.at(a, t0, 0), s.at(b, t0, 0), s.at(c, t1, 0), s.at(d, t1, 0)];
      m.face(name, top, uv, p);
      const under = [s.at(a, t0, -0.012), s.at(b, t0, -0.012), s.at(c, t1, -0.012), s.at(d, t1, -0.012)];
      m.face(name, [...under].reverse(), [...uv].reverse(), p);
    }
  }
}

/** The roof's edges where slopes meet: the ridge, then each hip from the eaves (or the gable) up to it. */
function seams(r: RoofShape): { ridge: [V3, V3]; hips: [V3, V3][]; verges: [V3, V3][] } {
  const l = roofLines(r);
  const [a, b] = [l.z0 + l.ends[0].back, l.z1 - l.ends[1].back];
  const hips: [V3, V3][] = [];
  const verges: [V3, V3][] = [];
  l.ends.forEach((e, i) => {
    const [z, tip] = i ? [l.z1, b] : [l.z0, a];
    for (const s of [-1, 1]) {
      if (e.back > 0.02) hips.push([[r.cx + s * e.back, e.from, z], [r.cx, l.top, tip]]);
      if (l.half - e.back > 0.02) verges.push([[r.cx + s * l.half, l.low, z], [r.cx + s * e.back, e.from, z]]);
    }
  });
  return { ridge: [[r.cx, l.top, a], [r.cx, l.top, b]], hips, verges };
}

const STRAW = paint('#fff2cf');
const BLEACHED = paint('#fffbe8', 1, 1.22);
const GREY = paint('#a7a3a3', 1, 0.8);
const DAMP = paint('#6d6142', 1, 0.72);
const MOSS = paint('#7e8a45', 1, 0.66);
const HAZEL = paint('#c9ad84', 1, 1.1);

/** The colour of the straw at a point: bleached near the ridge on the sunny side, grey with age, dark where the damp sits. */
function strawAt(m: HouseMesh, place: V3, t: number, sun: number, age: number, salt: number): Paint {
  // No two roofs were cut from the same reed bed: some are redder, some paler.
  const reed = blend(STRAW, salt % 3 < 1 ? paint('#e8cfa0') : salt % 3 < 2 ? paint('#f6ead0', 1, 1.1) : STRAW, 0.8);
  const [x, , z] = place;
  const drift = fbm(x * 3.1 + salt, z * 3.1 + t * 2, 3, 5);
  const damp = Math.max(0, fbm(x * 2.3 - salt, z * 2.3 + t * 3, 3, 9) - 0.52) * 4 * (1.15 - t);
  let p = blend(reed, GREY, Math.min(1, age * 1.05 + (drift - 0.5) * 0.9));
  p = blend(p, BLEACHED, Math.max(0, Math.min(1, (t - 0.35) * 1.4 * sun)) * (1 - age * 0.5));
  p = blend(p, DAMP, Math.min(0.85, damp * (0.35 + age * 0.6) + (t < 0.08 ? 0.25 : 0)));
  if (sun < 0.55) p = blend(p, MOSS, Math.min(0.7, damp * age * 0.9));
  return shaded(p, m.vary(0.8, 1.14));
}

/**
 * Thatch: bundles of reed laid in courses from the eaves up, each course over the heads of the one below, their cut
 * feet showing. The ridge is capped with bundles bent over it, held down by hazel rods with crossed spars between them
 * and bound with twisted straw. `age` (0 to 1) greys it and lets the damp in; `cover` is how far up it has been laid.
 */
export function thatch(m: HouseMesh, r: RoofShape, age: number, cover = 1): void {
  const salt = m.vary(0, 50);
  const thick = m.vary(0.034, 0.044);
  // Reed is cut long or short, so the courses of one roof lie closer than another's.
  const course = m.vary(0.074, 0.098);
  const sewn = m.rand() < 0.35;
  lining(m, r, 'thatch', paint('#8a7a56', 1, 0.5));
  for (const s of slopes(r)) {
    const courses = Math.max(3, Math.round(s.length / course));
    for (let i = -1; i < courses; i++) {
      // The first course is doubled, which makes the thick cut edge at the eaves.
      const t0 = Math.max(0, i) / courses - (i < 0 ? 0.004 : 0);
      if (t0 > cover) break;
      const t1 = Math.min(1, t0 + 2.1 / courses);
      const [from, to] = s.span(Math.max(0, t0));
      const lift = i < 0 ? thick : thick * (i === 0 ? 1.9 : 1.25);
      let u = from - m.vary(0, 0.03);
      while (u < to) {
        const width = m.vary(0.036, 0.066);
        bundle(m, s, u, u + width, t0 + (m.rand() - 0.5) * (i <= 0 ? 0.014 : 0.06), t1, lift * m.vary(0.74, 1.3), i <= 0 ? lift * 0.55 : 0.006, (t, place) => strawAt(m, place, t, s.sun, age, salt));
        u += width * 0.93;
      }
    }
  }
  if (cover < 1) return;
  for (const s of slopes(r)) {
    if (sewn) rods(m, s, 1.55 / Math.max(3, Math.round(s.length / course)), thick * 1.3);
    strays(m, s, thick, (t, place) => strawAt(m, place, t, s.sun, age, salt));
  }
  const { ridge, hips, verges } = seams(r);
  const cap = (t: number) => strawAt(m, ridge[0], t, 1, age * 0.8, salt);
  for (const [foot, tip] of hips) rope(m, foot, tip, thick * 0.95, cap);
  for (const [foot, tip] of verges) rope(m, foot, tip, thick * 0.8, cap);
  ridgeCap(m, r, ridge, thick, cap);
}

/** One bundle on a slope: rounded across, thick at its cut foot, its head tucked under the next course. */
function bundle(m: HouseMesh, s: Slope, a: number, b: number, t0: number, t1: number, thick: number, foot: number, colour: (t: number, place: V3) => Paint): void {
  const mid = (a + b) / 2;
  const [low, high] = [s.span(Math.max(0, t0)), s.span(t1)];
  // Trimmed along the hips and verges.
  const at = (u: number, t: number, h: number) => s.at(clamp(u, t === t1 ? high : low), t, h);
  if (clamp(b, low) - clamp(a, low) < 0.004) return;
  const [l0, m0, r0] = [at(a, t0, thick * 0.72), at(mid, t0 - 0.006, thick), at(b, t0, thick * 0.72)];
  const [l1, m1, r1] = [at(a, t1, 0.004), at(mid, t1, 0.008), at(b, t1, 0.004)];
  const p = colour(Math.max(0, t0), m0);
  const head = shaded(p, 0.8);
  const [nl, nr] = [unit(add(s.normal, s.along, -0.75)), unit(add(s.normal, s.along, 0.75))];
  const [u0, v0] = [m.rand() * 4, m.rand() * 4];
  const w = (b - a) / 2;
  const v = (t1 - t0) * s.length;
  // Each bundle leans its own way.
  const lean = (m.rand() - 0.5) * 0.02;
  m.face('thatch', [l0, m0, m1, l1], [[u0, v0], [u0 + w, v0], [u0 + w + lean, v0 + v], [u0 + lean, v0 + v]], [p, p, head, head], [nl, s.normal, s.normal, nl]);
  m.face('thatch', [m0, r0, r1, m1], [[u0 + w, v0], [u0 + 2 * w, v0], [u0 + 2 * w + lean, v0 + v], [u0 + w + lean, v0 + v]], [p, p, head, head], [s.normal, nr, nr, s.normal]);
  // The cut foot: the ends of the reeds, dark underneath.
  const [lf, mf, rf] = [at(a, t0 + 0.004, foot * 0.1 - 0.004), at(mid, t0 + 0.004, foot * 0.1 - 0.004), at(b, t0 + 0.004, foot * 0.1 - 0.004)];
  const [top, dark] = [shaded(p, 0.86), shaded(p, 0.42)];
  m.face('thatch', [lf, mf, m0, l0], [[u0, v0], [u0 + w, v0], [u0 + w, v0 + thick * 0.6], [u0, v0 + thick * 0.6]], [dark, dark, top, top]);
  m.face('thatch', [mf, rf, r0, m0], [[u0 + w, v0], [u0 + 2 * w, v0], [u0 + 2 * w, v0 + thick * 0.6], [u0 + w, v0 + thick * 0.6]], [dark, dark, top, top]);
  m.mark('bundle', l0, r1);
}

/** Two hazel rods pegged down along the eaves, with crossed spars between them, where the wind would lift the straw. */
function rods(m: HouseMesh, s: Slope, t: number, h: number): void {
  const [low, high] = [t, t + 0.055 / s.length];
  const [a, b] = s.span(high);
  if (b - a < 0.2) return;
  for (const at of [low, high]) {
    m.pole('wood', s.at(a, at, h), s.at(b, at, h), 0.0036, 0.0036, HAZEL, 5, false);
    m.mark('binding', s.at(a, at, h), s.at(b, at, h));
  }
  const n = Math.max(2, Math.round((b - a) / 0.09));
  for (let i = 0; i < n; i++) {
    const [u, v] = [a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n];
    m.pole('wood', s.at(u, low, h), s.at(v, high, h), 0.0024, 0.0024, HAZEL, 4, false);
    m.pole('wood', s.at(u, high, h + 0.003), s.at(v, low, h + 0.003), 0.0024, 0.0024, HAZEL, 4, false);
  }
}

/** Straws that have worked loose: a few on the slope, more along the eaves. */
function strays(m: HouseMesh, s: Slope, thick: number, colour: (t: number, place: V3) => Paint): void {
  const n = Math.round(s.length * (s.span(0)[1] - s.span(0)[0]) * 90);
  for (let i = 0; i < n; i++) {
    const t = m.rand() < 0.6 ? 0 : m.vary(0.05, 0.85);
    const [a, b] = s.span(t);
    const u = m.vary(a, b);
    const from = s.at(u, t + 0.03, thick * (t ? 1.35 : 1.2));
    m.pole('thatch', from, s.at(clamp(u + m.vary(-0.03, 0.03), [a, b]), t - m.vary(0.02, 0.055) / s.length, thick * m.vary(0.5, 1.7)), 0.0022, 0.0012, shaded(colour(t, from), 1.15), 3, false);
  }
}

/** Bundles laid end over end along a hip or a gable's edge. */
function rope(m: HouseMesh, foot: V3, tip: V3, r: number, colour: (t: number) => Paint): void {
  const length = Math.hypot(...sub(tip, foot));
  const n = Math.max(2, Math.round(length / 0.1));
  for (let i = 0; i < n; i++) {
    const [a, b] = [lerp3(foot, tip, i / n - (i ? 0.03 : 0)), lerp3(foot, tip, Math.min(1, (i + 1.15) / n))];
    m.pole('thatch', add(a, [0, r * 0.5, 0]), add(b, [0, r * 0.3, 0]), r * m.vary(1, 1.15), r * 0.72, colour(i / n), 7);
  }
}

/** The ridge: bundles bent over it, wrapped with twists of straw and held by rods and crossed spars. */
function ridgeCap(m: HouseMesh, r: RoofShape, [from, to]: [V3, V3], thick: number, colour: (t: number) => Paint): void {
  const [a, b] = [from[2] - 0.035, to[2] + 0.035];
  const pitch = r.rise / r.hw;
  const down = unit([1, -pitch, 0]);
  const out: V3 = unit([pitch, 1, 0]);
  const drop = 0.15;
  const top = from[1] + thick * 1.5;
  const n = Math.max(3, Math.round((b - a) / 0.062));
  const step = (b - a) / n;
  for (let i = 0; i < n; i++) {
    const [z0, z1] = [a + i * step, a + (i + 1) * step];
    const zm = (z0 + z1) / 2;
    const p = colour(1);
    const hang = drop * m.vary(0.88, 1.14);
    for (const s of [-1, 1]) {
      const side = (d: number, z: number, h: number): V3 => [r.cx + s * (down[0] * d + out[0] * h), top + down[1] * d + out[1] * h - thick * 0.4, z];
      const [u0, v0] = [m.rand() * 4, m.rand() * 4];
      const nrm: V3 = [s * out[0], out[1], 0];
      const crown: V3 = [r.cx, top + thick * 0.35, zm];
      // Scalloped: each bundle hangs lower in its middle.
      const corners: V3[] = [side(hang * 0.84, z0, thick * 0.3), side(hang, zm, thick * 0.62), side(hang * 0.84, z1, thick * 0.3), [r.cx, crown[1], z1], [r.cx, crown[1], z0]];
      const normals: V3[] = [unit([nrm[0], nrm[1], -0.6]), nrm, unit([nrm[0], nrm[1], 0.6]), [s * 0.3, 0.95, 0], [s * 0.3, 0.95, 0]];
      const uv: V2[] = [[u0, v0], [u0 + step / 2, v0 - 0.02], [u0 + step, v0], [u0 + step, v0 + hang], [u0, v0 + hang]];
      const paints = [shaded(p, 0.8), shaded(p, 0.86), shaded(p, 0.8), p, p];
      // From the right the street is on the left, from the left on the right.
      const order = s > 0 ? [2, 1, 0, 4, 3] : [0, 1, 2, 3, 4];
      m.face('thatch', order.map((k) => corners[k]), order.map((k) => uv[k]), paints, order.map((k) => normals[k]));
      const foot = [side(hang * 0.84, z0, -thick * 0.5), side(hang, zm, -thick * 0.5), side(hang * 0.84, z1, -thick * 0.5)];
      for (const k of [0, 1]) {
        const quad = [foot[k], foot[k + 1], corners[k + 1], corners[k]];
        const q = s > 0 ? [quad[1], quad[0], quad[3], quad[2]] : quad;
        m.face('thatch', q, [[u0, v0], [u0 + step / 2, v0], [u0 + step / 2, v0 + 0.03], [u0, v0 + 0.03]], shaded(p, 0.5));
      }
    }
  }
  // The cap's ends: the cut butts of its straw.
  for (const [z, s] of [[a, -1], [b, 1]] as const) {
    const at = (x: number): V3 => [r.cx + x * down[0] * drop * 0.84, top - pitch * drop * down[0] * 0.84 - thick * 0.6, z];
    const [p, q] = [at(-s), at(s)];
    m.face('thatch', [p, q, [r.cx, top + thick * 0.35, z]], [[0, 0], [0.05, 0], [0.025, 0.04]], [shaded(colour(1), 0.45), shaded(colour(1), 0.45), shaded(colour(1), 0.8)]);
  }
  const rod = (p: V3, q: V3, w: number) => m.pole('wood', p, q, w, w * 0.85, HAZEL, 5, false);
  const lies = thick * 0.36;
  for (const s of [-1, 1]) {
    const on = (d: number, z: number, h = lies): V3 => [r.cx + s * (down[0] * d + out[0] * h), top + down[1] * d + out[1] * h - thick * 0.4 + 0.004, z];
    for (const d of [0.045, 0.108]) {
      rod(on(d, a + 0.004), on(d, b - 0.004), 0.0042);
      m.mark('binding', on(d, a), on(d, b));
    }
    const crossings = Math.max(2, Math.round((b - a) / 0.075));
    for (let i = 0; i < crossings; i++) {
      const [p, q] = [a + ((b - a) * i) / crossings, a + ((b - a) * (i + 1)) / crossings];
      rod(on(0.045, p + 0.004), on(0.108, q - 0.004), 0.0032);
      rod(on(0.108, p + 0.004, lies + 0.003), on(0.045, q - 0.004, lies + 0.003), 0.0032);
      m.mark('binding', on(0.045, p), on(0.108, q));
    }
  }
  // Twists of straw round the whole cap.
  const twists = Math.max(2, Math.round((b - a) / 0.2));
  for (let i = 0; i <= twists; i++) {
    const z = a + 0.014 + ((b - a - 0.028) * i) / twists;
    const at = (d: number, s: number): V3 => [r.cx + s * (down[0] * d + out[0] * lies * 1.2), top + down[1] * d + out[1] * lies * 1.2 - thick * 0.4 + 0.004, z];
    const crown: V3 = [r.cx, top + thick * 0.42, z];
    for (const s of [-1, 1]) m.pole('thatch', at(0.13, s), crown, 0.0075, 0.0085, shaded(colour(1), 1.1), 5);
    m.mark('binding', at(0.13, -1), crown);
  }
}

export interface Tiling {
  /** Split shakes of wood, square; or fired clay tiles with rounded tails. */
  kind: 'shingle' | 'tile';
  /** The colours they vary between. */
  tones: readonly string[];
  age: number;
  cover?: number;
  /** How big they are drawn: 1 on a house. */
  scale?: number;
}

/** A roof of shingles or tiles, each its own piece, lapped over the heads of the course below. */
export function tiled(m: HouseMesh, r: RoofShape, { kind, tones, age, cover = 1, scale = 1 }: Tiling): void {
  const [name, wide, shows, thick] = kind === 'tile' ? (['clay', 0.056, 0.066, 0.008] as const) : (['wood', 0.05, 0.072, 0.009] as const);
  const paints = tones.map((c) => paint(c));
  const [old, moss] = [paint('#6d675e', 1, 0.8), paint('#6e7a42', 1, 0.7)];
  const salt = m.vary(0, 50);
  lining(m, r, 'wood', paint('#6a5238', 1, 0.45));
  const one = () => {
    let p = blend(m.pick(paints), m.pick(paints), m.rand());
    if (m.rand() < 0.06 + age * 0.12) p = blend(p, old, 0.6);
    return shaded(p, m.vary(0.72, 1.18));
  };
  for (const s of slopes(r)) {
    const rows = Math.max(2, Math.round(s.length / (shows * scale)));
    for (let i = 0; i < rows; i++) {
      const t0 = i / rows;
      if (t0 > cover) break;
      const t1 = Math.min(1, (i + 1.45) / rows);
      const [low, high] = [s.span(t0), s.span(t1)];
      const step = wide * scale;
      let u = low[0] - (i % 2 ? step / 2 : 0) - m.vary(0, 0.008);
      while (u < low[1]) {
        const w = kind === 'tile' ? step : step * m.vary(0.66, 1.3);
        const [a, b] = [clamp(u + 0.0012, low), clamp(u + w - 0.0012, low)];
        u += w;
        if (b - a < 0.005) continue;
        const [d, c] = [clamp(a, high), clamp(b, high)];
        // Each lies a little its own way: some have slipped, some curl.
        const slip = t0 - (m.rand() < 0.05 + age * 0.06 ? 0.012 : 0) + (m.rand() - 0.5) * (kind === 'tile' ? 0.004 : 0.014);
        const lift = thick * scale * m.vary(1.4, 2.1);
        const place = s.at(a, t0, 0);
        let p = one();
        const damp = Math.max(0, fbm(place[0] * 2.6 + salt, place[2] * 2.6 + t0 * 3, 3, 9) - 0.55) * 4;
        p = blend(p, moss, Math.min(0.65, damp * age * (1.3 - s.sun)));
        const [u0, v0] = [m.rand() * 4, m.rand() * 4];
        const run = (t1 - t0) * s.length;
        const wh = b - a;
        const tail: V2[] = kind === 'tile' ? [[a, 0.36], [a + wh * 0.28, 0.06], [b - wh * 0.28, 0.06], [b, 0.36]] : [[a, 0], [b, 0]];
        const foot = tail.map(([x, k]): V3 => s.at(x, slip + (k * 0.6) / rows, lift));
        const uv = tail.map(([x, k]): V2 => [u0 + x - a, v0 + k * 0.04]);
        const head = shaded(p, 0.62);
        m.face(name, [...foot, s.at(c, t1, 0.002), s.at(d, t1, 0.002)], [...uv, [u0 + wh, v0 + run], [u0, v0 + run]], [...foot.map(() => p), head, head]);
        const edge = shaded(p, 0.5);
        for (let k = 0; k + 1 < foot.length; k++) {
          const [f, g] = [add(foot[k], s.normal, -thick * scale), add(foot[k + 1], s.normal, -thick * scale)];
          m.face(name, [f, g, foot[k + 1], foot[k]], [[u0, v0], [u0 + 0.02, v0], [u0 + 0.02, v0 + 0.01], [u0, v0 + 0.01]], edge);
        }
      }
    }
  }
  if (cover < 1) return;
  const { ridge, hips, verges } = seams(r);
  const size = kind === 'tile' ? 0.024 * scale : 0.019 * scale;
  for (const [foot, tip] of [...hips, ridge]) {
    const long = 0.095 * scale;
    const n = Math.max(1, Math.round(Math.hypot(...sub(tip, foot)) / long));
    // Half-round tiles, or lapped boards, along every edge.
    for (let i = 0; i < n; i++) m.pole(name, lerp3(foot, tip, i / n), lerp3(foot, tip, Math.min(1, (i + 1.12) / n)), size * 1.12, size * 0.9, one(), kind === 'tile' ? 7 : 4);
  }
  for (const [foot, tip] of verges) {
    const [b, a] = [add(tip, [0, -0.016, 0]), add(foot, [0, -0.016, 0])];
    m.pole('wood', a, b, 0.016 * scale, 0.016 * scale, paint('#7a6248', 1, 0.75), 4);
  }
}
