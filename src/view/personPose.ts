import { createRng } from '../sim/rng';
import type { Activity } from './activity';

/**
 * How a figure holds itself, in radians, in terms of the body rather than of axes: positive `arm`, `hip` and `lean`
 * go forward, `out` lifts an arm away from the side, `elbow` and `knee` bend the way they do in life, `in` turns the
 * forearm across the body, `wrist` tips the tool forward from the line of the forearm,
 * `roll` turns the tool about its own handle. R and L are the figure's own.
 */
export interface Pose {
  lean: number;
  twist: number;
  tilt: number;
  nod: number;
  turn: number;
  armR: number;
  outR: number;
  elbowR: number;
  inR: number;
  armL: number;
  outL: number;
  elbowL: number;
  inL: number;
  wrist: number;
  /** 0: the tool's working side faces away from the body with the arm hanging. `STRIKE`: it faces down with the tool held out in front. */
  roll: number;
  /** 0..1: how firmly the left hand holds the tool as well. */
  grip: number;
  hipR: number;
  kneeR: number;
  hipL: number;
  kneeL: number;
  /** Sideways swing of the skirt; it follows the legs forward and back. */
  sway: number;
}

const REST: Pose = {
  lean: 0, twist: 0, tilt: 0, nod: 0, turn: 0,
  armR: 0.04, outR: 0.12, elbowR: 0.22, inR: 0.1,
  armL: 0.04, outL: 0.12, elbowL: 0.22, inL: 0.1,
  wrist: 0.5, roll: 0, grip: 0,
  hipR: 0, kneeR: 0, hipL: 0, kneeL: 0, sway: 0,
};
const KEYS = Object.keys(REST) as (keyof Pose)[];
const TAU = Math.PI * 2;
/** The half turn of the handle that puts an axe's edge, a hammer's flat or a hoe's blade in front of the blow. Negative turns it round the outside, clear of the body. */
const STRIKE = -Math.PI;

/** Lengths of the figure's leg, hip to knee and knee to sole. */
export const THIGH = 0.08;
export const SHIN = 0.092;

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (k: number) => {
  const c = Math.min(1, Math.max(0, k));
  return c * c * (3 - 2 * c);
};

export function blendPose(a: Pose, b: Pose, k: number): Pose {
  const out = { ...a };
  for (const key of KEYS) out[key] = mix(a[key], b[key], k);
  return out;
}

/** Walking cadence in radians a second for a pace in world units a second: quicker steps for a quicker pace and for shorter legs, within what looks human. */
export function cadence(speed: number, scale: number): number {
  return Math.min(2, Math.max(0.8, speed / (0.8 * scale))) * TAU;
}

/** One moment of a walk; a full turn of `phase` is two steps. Skirts take shorter strides. */
export function walkPose(phase: number, skirt: boolean): Pose {
  const s = Math.sin(phase);
  const stride = skirt ? 0.25 : 0.46;
  // The knee folds as its leg swings through and straightens to land.
  const fold = (p: number) => 0.08 + 0.95 * Math.max(0, Math.cos(p + 0.45)) ** 1.5;
  const armSwing = skirt ? 0.3 : 0.42;
  return {
    ...REST,
    lean: 0.06,
    twist: -s * 0.12,
    turn: s * 0.1,
    tilt: Math.cos(phase) * 0.025,
    armR: 0.05 - s * armSwing,
    armL: 0.05 + s * armSwing,
    elbowR: 0.4 - s * 0.18,
    elbowL: 0.4 + s * 0.18,
    hipR: s * stride + 0.04,
    hipL: -s * stride + 0.04,
    kneeR: skirt ? 0 : fold(phase),
    kneeL: skirt ? 0 : fold(phase + Math.PI),
    sway: Math.cos(phase) * 0.035,
  };
}

/** Staves, axes and rods go over the shoulder on the road. At rest a staff stands on the ground, a rod is held upright and the others hang in the hand. */
export type ToolKind = 'staff' | 'axe' | 'rod' | 'short';

/** How a tool is carried while walking. */
export function carry(p: Pose, tool: ToolKind | 'none'): Pose {
  if (tool === 'short' || tool === 'none') return p;
  return { ...p, armR: 0.3 + (p.armR - 0.05) * 0.15, outR: 0.1, elbowR: 1.95, inR: 0.05, wrist: 1.75 };
}

/** 0..1..0 over a stroke: a slow lift, a short pause at the top, a quick blow and a moment's rest. */
function stroke(u: number): number {
  if (u < 0.5) return smooth(u / 0.5);
  if (u < 0.58) return 1;
  if (u < BLOW_AT) return 1 - ((u - 0.58) / (BLOW_AT - 0.58)) ** 2;
  return 0;
}

/** Where in a stroke the tool comes down, as a share of it (see `stroke`). */
const BLOW_AT = 0.74;
/** Seconds one stroke takes. */
const STROKE_SECONDS = { chop: 1.9, hoe: 2.2, hammer: 1.1 } as const;
/** A gap longer than this (a hidden tab, seconds) is not a frame: whatever landed in it is past. */
const FRAME_GAP = 0.5;

const strokes = (t: number, seconds: number, seed: number) => t / seconds + seed * 0.381;

/** The angle, in radians, that drives each movement that sways to and fro instead of striking. */
const SWAY = {
  reap: (t: number, seed: number) => (t / 1.8 + seed * 0.381) * TAU,
  pick: (t: number, seed: number) => (t / 2.4 + seed * 0.381) * TAU,
  fish: (t: number, seed: number) => t * 0.7 + seed * 2.1,
  tend: (t: number, seed: number) => t * 0.45 + seed * 1.7,
  craft: (t: number, seed: number) => t * 3.1 + seed,
  fiddle: (t: number, seed: number) => t * 5.2 + seed,
};
/** Where in a sway its sound comes, as shares of a whole turn (a quarter turn is as far as it goes one way). */
const HEARD_AT: Record<keyof typeof SWAY, { at: number; perTurn: 1 | 2 }> = {
  /** The sickle is drawn back through the stalks. */
  reap: { at: 0.44, perTurn: 1 },
  /** One hand or the other has reached the bush. */
  pick: { at: 0.25, perTurn: 2 },
  /** The rod goes up and the line leaves the water (see the lift in `workPose`). */
  fish: { at: 0.17, perTurn: 1 },
  /** The weight comes down on the other foot, and on the staff. */
  tend: { at: 0.25, perTurn: 1 },
  /** The right hand has pushed out. */
  craft: { at: 0.25, perTurn: 1 },
  /** The bow turns. */
  fiddle: { at: 0.25, perTurn: 2 },
};

/** How many sounds a movement has made by a moment of the pose's clock; null for one that makes none. */
function landed(a: Activity, t: number, seed: number): number | null {
  if (a in STROKE_SECONDS) return Math.floor(strokes(t, STROKE_SECONDS[a as keyof typeof STROKE_SECONDS], seed) - BLOW_AT);
  if (!(a in SWAY)) return null;
  const { at, perTurn } = HEARD_AT[a as keyof typeof SWAY];
  return Math.floor((SWAY[a as keyof typeof SWAY](t, seed) / TAU - at) * perTurn);
}

/**
 * Whether the work of someone is heard between two moments of the pose's clock: the tool comes down, or a hand gets to
 * the end of its reach. With a `share` under 1 only about that many of the strokes count, the others pass in silence.
 */
export function blowLands(a: Activity, from: number, to: number, seed: number, share = 1): boolean {
  if (to - from > FRAME_GAP) return false;
  const now = landed(a, to, seed);
  if (now === null || now <= landed(a, from, seed)!) return false;
  return share >= 1 || createRng(now * 7919 + seed * 104729)() < share;
}

const cycle = (t: number, seconds: number, seed: number) => {
  const u = strokes(t, seconds, seed);
  return u - Math.floor(u);
};

/** Standing about: breathing, shifting weight and looking around, with one of three ways to hold the hands. */
function restPose(t: number, seed: number, skirt: boolean, tool: ToolKind | 'none'): Pose {
  const shift = Math.sin(SWAY.tend(t, seed));
  const breath = Math.sin(t * 1.7 + seed);
  const p: Pose = {
    ...REST,
    lean: 0.012 * breath,
    tilt: shift * 0.025,
    twist: Math.sin(t * 0.31 + seed) * 0.06,
    turn: Math.sin(t * 0.37 + seed * 2.3) * Math.sin(t * 0.17 + seed) * 0.6,
    nod: 0.05 + Math.sin(t * 0.53 + seed * 1.1) * 0.05,
    hipR: skirt ? 0 : 0.05 + shift * 0.05,
    kneeR: skirt ? 0 : 0.1 + shift * 0.1,
    sway: shift * 0.012,
  };
  // The free hand: hanging, on the belt, or, for women, both folded in front.
  if (skirt && tool === 'none' && seed % 3 !== 0) Object.assign(p, { armR: 0.42, armL: 0.42, outR: 0.12, outL: 0.12, elbowR: 1.25, elbowL: 1.25, inR: 0.85, inL: 0.85 });
  else if (seed % 3 === 1) Object.assign(p, { armL: -0.1, outL: 0.62, elbowL: 1.35, inL: 1.1 });
  if (tool === 'staff') Object.assign(p, { armR: 0.35, outR: 0.3, elbowR: 0.9, inR: 0, wrist: -1.25 });
  if (tool === 'axe') p.wrist = 0.9;
  if (tool === 'rod') Object.assign(p, { armR: 0.25, outR: 0.2, elbowR: 1.2, inR: 0, wrist: 1.55 });
  p.armR += 0.02 * breath;
  p.armL += 0.02 * breath;
  return p;
}

/** One moment of a kind of work. `seed` keeps neighbours out of step. */
export function workPose(a: Exclude<Activity, 'rest'>, t: number, seed: number, skirt = false): Pose {
  // Skirted figures have no knees to show, so they bend from the waist only.
  const knee = (hip: number, bend: number, side: 'R' | 'L') => (skirt ? {} : side === 'R' ? { hipR: hip, kneeR: bend } : { hipL: hip, kneeL: bend });
  switch (a) {
    case 'chop': {
      const up = stroke(cycle(t, STROKE_SECONDS.chop, seed));
      return {
        ...REST, grip: 1, roll: STRIKE,
        lean: mix(0.42, -0.08, up), twist: mix(0.1, -0.22, up), nod: mix(0.12, 0.1, up),
        armR: mix(0.75, 1.75, up), outR: mix(-0.12, 0.1, up), elbowR: mix(0.35, 1.2, up), inR: mix(0.5, 0.3, up),
        wrist: mix(0.75, 1.1, up),
        ...knee(mix(0.42, 0.2, up), mix(0.5, 0.15, up), 'L'), ...knee(mix(-0.12, -0.18, up), mix(0.35, 0.1, up), 'R'),
      };
    }
    case 'hoe': {
      const up = stroke(cycle(t, STROKE_SECONDS.hoe, seed));
      return {
        ...REST, grip: 1, roll: STRIKE,
        lean: mix(0.6, 0.3, up), twist: mix(0.08, -0.1, up), nod: 0.1,
        armR: mix(0.55, 1.05, up), outR: -0.08, elbowR: mix(0.45, 0.95, up), inR: 0.5,
        wrist: mix(0.35, 0.7, up),
        ...knee(0.35, mix(0.45, 0.3, up), 'L'), ...knee(-0.15, 0.25, 'R'),
      };
    }
    case 'reap': {
      // Gather a handful with the left hand, then draw the sickle through it.
      const s = Math.sin(SWAY.reap(t, seed));
      return {
        ...REST,
        lean: 0.85 + s * 0.05, twist: s * 0.3, nod: -0.25,
        armR: 0.95 + s * 0.2, outR: 0.25 - s * 0.2, elbowR: 0.55 - s * 0.25, inR: 0.3, wrist: 1.1,
        armL: 1.2, outL: 0.05, elbowL: 0.35, inL: 0.3,
        ...knee(0.55, 0.7, 'L'), ...knee(0.2, 0.55, 'R'),
      };
    }
    case 'pick': {
      const s = Math.sin(SWAY.pick(t, seed));
      const right = smooth(0.5 + s * 0.5);
      return {
        ...REST,
        lean: 0.5 + 0.04 * s, twist: -s * 0.12, nod: -0.05,
        armR: mix(0.55, 1.35, right), elbowR: mix(1.3, 0.35, right), inR: 0.35, outR: 0.1,
        armL: mix(1.35, 0.55, right), elbowL: mix(0.35, 1.3, right), inL: 0.35, outL: 0.1,
        ...knee(0.45, 0.6, 'L'), ...knee(0.1, 0.4, 'R'),
      };
    }
    case 'hammer': {
      const up = stroke(cycle(t, STROKE_SECONDS.hammer, seed));
      return {
        ...REST,
        lean: mix(0.3, 0.2, up), twist: mix(0.12, -0.08, up), nod: 0.15,
        armR: mix(0.75, 1.35, up), outR: mix(0.1, 0.25, up), elbowR: mix(0.75, 1.65, up), inR: 0.2, wrist: 1.35, roll: STRIKE,
        armL: 0.8, outL: 0.02, elbowL: 0.75, inL: 0.45,
        ...knee(0.3, 0.35, 'L'), ...knee(-0.1, 0.2, 'R'),
      };
    }
    case 'fish': {
      // Mostly waiting; now and then the rod is lifted to look at the line.
      const lift = smooth((Math.sin(SWAY.fish(t, seed)) - 0.75) * 4);
      const s = Math.sin(t * 1.1 + seed);
      return {
        ...REST, grip: 1,
        lean: 0.05 - lift * 0.08, twist: s * 0.02, nod: 0.12, turn: Math.sin(t * 0.23 + seed) * 0.2,
        armR: 0.45 + lift * 0.3, outR: 0, elbowR: 1.0 + s * 0.03 + lift * 0.25, inR: 0.5, wrist: 0.5,
        ...knee(0.12, 0.12, 'L'),
      };
    }
    case 'tend': {
      const p = restPose(t, seed, skirt, 'staff');
      return { ...p, lean: 0.07 + p.lean, turn: p.turn * 1.3, armL: 0.5, outL: 0.05, elbowL: 1.1, inL: 0.8 };
    }
    case 'fiddle': {
      const bow = Math.sin(SWAY.fiddle(t, seed));
      return {
        ...REST,
        lean: 0.05 + Math.sin(t * 2.6 + seed) * 0.03, tilt: Math.sin(t * 1.3 + seed) * 0.05, turn: 0.35, nod: 0.12,
        armL: 0.95, outL: 0.3, elbowL: 1.35, inL: 0.1,
        armR: 0.95 + bow * 0.1, outR: 0.35 - bow * 0.12, elbowR: 1.35 + bow * 0.35, inR: 0.75, wrist: 0.7,
        ...knee(0.06, 0.1 + 0.06 * Math.sin(t * 5.2), 'R'),
      };
    }
    case 'craft': {
      const s = Math.sin(SWAY.craft(t, seed));
      const c = Math.cos(SWAY.craft(t, seed));
      return {
        ...REST,
        lean: 0.14, nod: 0.3, twist: s * 0.03,
        armR: 0.55 + s * 0.12, elbowR: 1.3 + c * 0.16, inR: 0.5, outR: 0.12,
        armL: 0.55 - c * 0.1, elbowL: 1.3 + s * 0.14, inL: 0.5, outL: 0.12, wrist: 0.6,
      };
    }
    case 'dance': {
      // A step-hop with alternating kicks; the raised arm changes sides every eight beats.
      const beat = t * 5 + seed * 0.4;
      const s = Math.sin(beat);
      const side = smooth(0.5 + Math.sin(beat / 8) * 2);
      const kick = (k: number) => Math.max(0, k);
      return {
        ...REST,
        lean: 0.02, tilt: Math.cos(beat) * 0.06, twist: s * 0.28, turn: -s * 0.2,
        armR: mix(-0.1, 2.5, side), outR: mix(0.7, 0.35, side), elbowR: mix(1.4, 0.5, side), inR: mix(1.1, 0.2, side),
        armL: mix(2.5, -0.1, side), outL: mix(0.35, 0.7, side), elbowL: mix(0.5, 1.4, side), inL: mix(0.2, 1.1, side),
        hipR: kick(s) * (skirt ? 0.25 : 0.75), hipL: kick(-s) * (skirt ? 0.25 : 0.75),
        kneeR: skirt ? 0 : 0.12 + kick(s) * 0.7, kneeL: skirt ? 0 : 0.12 + kick(-s) * 0.7,
        sway: s * 0.1,
      };
    }
  }
}

/** The pose of someone standing still at an activity at a moment. */
export function poseFor(a: Activity, t: number, seed: number, skirt: boolean, tool: ToolKind | 'none' = 'none'): Pose {
  return a === 'rest' ? restPose(t, seed, skirt, tool) : workPose(a, t, seed, skirt);
}

/** How far the hips drop (never above 0) so that the longer-reaching leg still stands on the ground. */
export function legRise(hipR: number, kneeR: number, hipL: number, kneeL: number, knees: boolean): number {
  const full = THIGH + SHIN;
  const reach = (hip: number, knee: number) => (knees ? THIGH * Math.cos(hip) + SHIN * Math.cos(hip - knee) : full * Math.cos(hip));
  return Math.max(reach(hipR, kneeR), reach(hipL, kneeL)) - full;
}
