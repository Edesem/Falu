import { createRng } from '../sim/rng';
import { normalise, struckString } from './instruments';
import { midiToHz } from './music';

/**
 * The village's small sounds, worked out sample by sample: clicks in the menus, blows of the axe, pick and
 * hammer, and the quieter work of field, water and workshop. A struck thing is a handful of tones that die away at their own pace (wood fast, iron slowly) under a
 * short burst of noise from the blow itself. Every seed is a different take, as no two blows ever sound the same.
 * Pure functions returning samples, so they need no Web Audio.
 */

/** Clicks: a hotbar button, shutting a panel, a tab, anything inside a panel, and anything in the main menu. */
export const TAP_SOUNDS = ['hotbar', 'close', 'tab', 'pick', 'menu'] as const;
export type TapSound = (typeof TAP_SOUNDS)[number];

/** Blows heard in the village: an axe in a trunk, a pick on stone, a builder's hammer and a smith's. */
const BLOW_SOUNDS = ['chop', 'mine', 'build', 'smith'] as const;
/**
 * Gentler work: a hoe in soil, a spade in wet clay, a sickle in reeds, berries picked, a line lifted from the water, a
 * sheep's bell, a spinning wheel, combs in wool, a needle in linen, millstones, dough, milk in a pail, curds stirred, vines pruned, brine boiling, a net cast on a pond, a gouge in wood, fruit shaken down and a still dripping.
 */
export const QUIET_SOUNDS = ['hoe', 'dig', 'reap', 'gather', 'fish', 'herd', 'spin', 'card', 'embroider', 'grind', 'knead', 'milk', 'curd', 'prune', 'boil', 'net', 'carve', 'shake', 'drip'] as const;
export const WORK_SOUNDS = [...BLOW_SOUNDS, ...QUIET_SOUNDS] as const;
export type WorkSound = (typeof WORK_SOUNDS)[number];

export type Effect = TapSound | WorkSound;
export const EFFECTS: readonly Effect[] = [...TAP_SOUNDS, ...WORK_SOUNDS];

/** One tone of a struck thing: its pitch in Hz, how loud it speaks, and the seconds it takes to fade to a third. */
type Tone = [freq: number, level: number, fade: number];

/** Seconds of fade at the end of a sound, so it never stops with a click. */
const TAIL = 0.02;

/** A length of sound being put together from blows and rustles. */
class Take {
  readonly rng: () => number;
  private readonly out: Float32Array;

  constructor(seconds: number, private rate: number, seed: number) {
    this.rng = createRng(seed * 7919);
    this.out = new Float32Array(Math.ceil(seconds * rate));
  }

  /** A number between two others, different in every take. */
  between(lo: number, hi: number): number {
    return lo + this.rng() * (hi - lo);
  }

  /** Something struck: its tones, each a little off and unevenly loud. `scale` moves them all (a bigger thing is lower). */
  strike(at: number, level: number, tones: Tone[], scale = 1): void {
    const from = Math.round(at * this.rate);
    for (const [freq, loud, fade] of tones) {
      const hz = freq * scale * this.between(0.95, 1.05);
      const amp = level * loud * this.between(0.6, 1);
      const long = fade * this.between(0.8, 1.25);
      if (hz > this.rate * 0.45) continue;
      const w = (2 * Math.PI * hz) / this.rate;
      const end = Math.min(this.out.length, from + Math.ceil(long * 7 * this.rate));
      for (let s = from; s < end; s++) {
        const i = s - from;
        this.out[s] += amp * Math.sin(w * i) * Math.exp(-i / (long * this.rate));
      }
    }
  }

  /** A burst of noise between two pitches: the bite of a blow, or a rustle when it swells in over `attack` seconds. */
  noise(at: number, level: number, low: number, high: number, fade: number, attack = 0.0005): void {
    const from = Math.round(at * this.rate);
    const end = Math.min(this.out.length, from + Math.ceil((attack + fade * 7) * this.rate));
    const open = 1 - Math.exp((-2 * Math.PI * high) / this.rate);
    const shut = 1 - Math.exp((-2 * Math.PI * low) / this.rate);
    let bright = 0, dark = 0;
    for (let s = Math.max(0, from); s < end; s++) {
      const t = (s - from) / this.rate;
      bright += (this.rng() * 2 - 1 - bright) * open;
      dark += (bright - dark) * shut;
      this.out[s] += level * (bright - dark) * Math.min(1, t / attack) * Math.exp(-Math.max(0, t - attack) / fade);
    }
  }

  /**
   * Something drawn along or stirred: noise kept closely between two pitches, swelling in over `attack` seconds and dying
   * away, uneven as real stuff is. `grain` (0..1) is how coarse it is. `level` is its loudest sample.
   */
  rustle(at: number, level: number, low: number, high: number, attack: number, fade: number, grain: number): void {
    const from = Math.round(at * this.rate);
    const part = new Float32Array(Math.max(0, Math.min(this.out.length - from, Math.ceil((attack + fade * 5) * this.rate))));
    const open = 1 - Math.exp((-2 * Math.PI * high) / this.rate);
    const shut = 1 - Math.exp((-2 * Math.PI * low) / this.rate);
    const every = Math.ceil(this.rate / 140);
    let a = 0, b = 0, c = 0, dark = 0, aim = 1, rough = 1, peak = 0;
    for (let i = 0; i < part.length; i++) {
      const t = i / this.rate;
      a += (this.rng() * 2 - 1 - a) * open;
      b += (a - b) * open;
      c += (b - c) * open;
      dark += (c - dark) * shut;
      if (i % every === 0) aim = 1 - grain * this.rng();
      rough += (aim - rough) * 0.02;
      const swell = t < attack ? Math.sin((Math.PI / 2) * (t / attack)) ** 2 : Math.exp(-(t - attack) / fade);
      part[i] = (c - dark) * rough * swell;
      peak = Math.max(peak, Math.abs(part[i]));
    }
    if (peak > 0) for (let i = 0; i < part.length; i++) this.out[from + i] += (part[i] * level) / peak;
  }

  /** A drop falling into water: a small round tone that slides up as the bubble closes. */
  drip(at: number, level: number, freq: number, fade: number): void {
    const from = Math.round(at * this.rate);
    const end = Math.min(this.out.length, from + Math.ceil(fade * 7 * this.rate));
    let phase = 0;
    for (let s = from; s < end; s++) {
      const t = (s - from) / this.rate;
      phase += (2 * Math.PI * freq * (1 + 0.5 * Math.min(1, t / (fade * 2)))) / this.rate;
      this.out[s] += level * Math.sin(phase) * Math.min(1, t / 0.002) * Math.exp(-t / fade);
    }
  }

  /** Lays ready-made samples over what is there. */
  add(samples: Float32Array, level: number): void {
    for (let i = 0; i < Math.min(samples.length, this.out.length); i++) this.out[i] += samples[i] * level;
  }

  done(): Float32Array {
    const fade = Math.min(this.out.length, Math.ceil(TAIL * this.rate));
    for (let i = 0; i < fade; i++) this.out[this.out.length - 1 - i] *= i / fade;
    return normalise(this.out);
  }
}

const TRUNK: Tone[] = [[105, 1, 0.055], [190, 0.9, 0.05], [410, 0.5, 0.03], [920, 0.25, 0.014]];
const ROCK: Tone[] = [[620, 0.5, 0.02], [1850, 1, 0.035], [2950, 0.8, 0.028], [4400, 0.5, 0.02]];
const BEAM: Tone[] = [[210, 1, 0.04], [480, 0.8, 0.03], [1050, 0.45, 0.018]];
const NAIL: Tone[] = [[2400, 0.4, 0.035], [3700, 0.25, 0.03]];
const ANVIL: Tone[] = [[180, 0.6, 0.03], [1180, 1, 0.16], [2640, 0.7, 0.12], [4150, 0.35, 0.07]];
const LID: Tone[] = [[230, 1, 0.045], [520, 0.7, 0.03], [1150, 0.3, 0.014]];
const PEG: Tone[] = [[880, 1, 0.018], [1720, 0.6, 0.012], [2700, 0.3, 0.007]];
const SOIL: Tone[] = [[88, 1, 0.032], [155, 0.7, 0.026], [290, 0.25, 0.014]];
const CLAY: Tone[] = [[64, 1, 0.05], [118, 0.8, 0.04]];
const BASKET: Tone[] = [[340, 1, 0.014], [710, 0.5, 0.009]];
const SHEEP_BELL: Tone[] = [[640, 1, 0.1], [1030, 0.7, 0.08], [1690, 0.5, 0.055], [2560, 0.25, 0.03]];
const TREADLE: Tone[] = [[165, 1, 0.032], [385, 0.55, 0.02]];
const LINEN: Tone[] = [[520, 1, 0.012], [1150, 0.5, 0.007]];
const DOUGH: Tone[] = [[78, 1, 0.045], [142, 0.7, 0.035]];
const PAIL: Tone[] = [[330, 1, 0.045], [745, 0.6, 0.03]];
/** Notes of the menu's cimbalom, from the scale of the tunes, so clicking about never sounds wrong. */
const MENU_NOTES = [62, 64, 67, 69, 71, 74];

const RECIPES: Record<Effect, (seconds: number, rate: number, seed: number) => Take> = {
  /** The bite of the blade, the trunk's thud, and now and then chips falling. */
  chop: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    const size = t.between(0.82, 1.2);
    t.noise(0, t.between(0.7, 1.4), 500, 3200, t.between(0.008, 0.016));
    t.strike(0, 1, TRUNK, size);
    const chips = Math.floor(t.between(0, 4));
    for (let i = 0; i < chips; i++) t.strike(t.between(0.09, 0.28), t.between(0.04, 0.12), PEG, t.between(0.7, 1.3));
    return t;
  },
  /** A hard clink, then crumbs of stone rattling down. */
  mine: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    t.noise(0, t.between(0.7, 1.2), 1500, 9000, t.between(0.005, 0.01));
    t.strike(0, 0.8, ROCK, t.between(0.8, 1.2));
    const crumbs = 2 + Math.floor(t.between(0, 5));
    for (let i = 0; i < crumbs; i++) t.noise(t.between(0.05, 0.32), t.between(0.08, 0.3), 1200, 6000, t.between(0.003, 0.008));
    return t;
  },
  /** A hammer on a beam: sometimes a nail rings, sometimes the hammer bounces. */
  build: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    const size = t.between(0.8, 1.3);
    t.noise(0, t.between(0.4, 0.9), 700, 4500, 0.006);
    t.strike(0, 1, BEAM, size);
    if (t.rng() < 0.6) t.strike(0, t.between(0.4, 0.9), NAIL, t.between(0.85, 1.2));
    if (t.rng() < 0.4) t.strike(t.between(0.09, 0.14), t.between(0.15, 0.35), BEAM, size * 1.05);
    return t;
  },
  /** The ring of an anvil. */
  smith: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    t.noise(0, 0.6, 1500, 8000, 0.004);
    t.strike(0, 1, ANVIL, t.between(0.92, 1.1));
    if (t.rng() < 0.4) t.strike(t.between(0.13, 0.18), t.between(0.1, 0.25), ANVIL, 1.04);
    return t;
  },
  /** A hoe in dry soil: a crisp bite, then the earth drawn back; now and then it finds a pebble. */
  hoe: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    t.noise(0, t.between(0.8, 1.3), 500, 2600, t.between(0.009, 0.016));
    t.strike(0, 0.7, SOIL, t.between(0.85, 1.2));
    t.rustle(t.between(0.05, 0.08), t.between(0.22, 0.4), 500, 3000, 0.05, t.between(0.035, 0.055), 0.9);
    if (t.rng() < 0.35) t.strike(0.002, t.between(0.08, 0.16), ROCK, t.between(0.8, 1.1));
    return t;
  },
  /** A spade in wet clay: a dull slap, then the clay sucking as it lets go. */
  dig: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    t.rustle(0, t.between(0.5, 0.8), 120, 750, 0.006, t.between(0.03, 0.045), 0.4);
    t.strike(0, 0.8, CLAY, t.between(0.85, 1.2));
    const pull = t.between(0.2, 0.28);
    t.rustle(pull, t.between(0.25, 0.4), 260, 850, t.between(0.07, 0.11), 0.025, 0.8);
    const bubbles = 1 + Math.floor(t.between(0, 3));
    for (let i = 0; i < bubbles; i++) t.drip(pull + t.between(0.06, 0.16), t.between(0.15, 0.35), t.between(170, 330), t.between(0.014, 0.025));
    return t;
  },
  /** A sickle drawn through dry reeds: stalks snapping within one long rustle. */
  reap: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    const draw = t.between(0.1, 0.15);
    t.rustle(0, 0.6, 1100, 4200, draw, t.between(0.035, 0.055), 0.9);
    const stalks = 4 + Math.floor(t.between(0, 5));
    for (let i = 0; i < stalks; i++) t.noise(t.between(0.03, draw + 0.06), t.between(0.4, 1), 1100, 5000, t.between(0.002, 0.005));
    t.rustle(t.between(0.22, 0.27), t.between(0.12, 0.25), 800, 3200, 0.05, 0.035, 0.9);
    return t;
  },
  /** A berry picked: leaves stirred, the stem's small snap, and often the berry dropped in the basket. */
  gather: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    const reach = t.between(0.04, 0.07);
    t.rustle(0, 0.5, 1000, 3800, reach, t.between(0.02, 0.035), 0.9);
    t.strike(reach + 0.01, t.between(0.25, 0.5), PEG, t.between(1.1, 1.5));
    if (t.rng() < 0.65) t.strike(t.between(0.18, 0.24), t.between(0.35, 0.6), BASKET, t.between(0.85, 1.25));
    return t;
  },
  /** The line lifted out of the water: a plop, and drops falling back. */
  fish: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    t.drip(0, 1, t.between(320, 480), t.between(0.028, 0.04));
    t.rustle(0, t.between(0.15, 0.3), 400, 1900, 0.03, t.between(0.05, 0.08), 0.7);
    const drops = 3 + Math.floor(t.between(0, 5));
    for (let i = 0; i < drops; i++) t.drip(t.between(0.13, 0.75), t.between(0.12, 0.4), t.between(700, 1500), t.between(0.01, 0.02));
    return t;
  },
  /** A shepherd shifts on the staff, and a sheep close by shakes its little bell. */
  herd: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    const size = t.between(0.85, 1.18);
    t.strike(0, 0.5, SOIL, t.between(0.9, 1.1));
    const clanks = 2 + Math.floor(t.between(0, 3));
    let at = t.between(0.04, 0.1);
    for (let i = 0; i < clanks; i++) {
      t.strike(at, t.between(0.35, 1), SHEEP_BELL, size);
      at += t.between(0.09, 0.19);
    }
    return t;
  },
  /** A push on the treadle and the wheel whirring round, its bobbin ticking. */
  spin: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    t.strike(0, t.between(0.3, 0.5), TREADLE, t.between(0.9, 1.15));
    t.rustle(0.02, 0.4, 200, 900, t.between(0.2, 0.3), t.between(0.1, 0.13), 0.5);
    const turn = t.between(0.075, 0.1);
    for (let at = 0.06; at < 0.72; at += turn) t.strike(at, t.between(0.08, 0.18), PEG, t.between(0.8, 0.95));
    return t;
  },
  /** Wool combed between two carding boards, there and back. */
  card: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    t.strike(0, t.between(0.1, 0.25), LID, t.between(1.2, 1.5));
    t.rustle(0.01, 0.7, 900, 3000, t.between(0.1, 0.14), t.between(0.03, 0.045), 1);
    t.rustle(t.between(0.3, 0.36), t.between(0.35, 0.55), 750, 2600, t.between(0.08, 0.12), t.between(0.03, 0.045), 1);
    return t;
  },
  /** A needle popped through stretched linen, and the thread drawn after it. */
  embroider: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    t.noise(0, 0.8, 1500, 6000, 0.003);
    t.strike(0, t.between(0.3, 0.5), LINEN, t.between(0.9, 1.25));
    t.rustle(t.between(0.06, 0.1), t.between(0.14, 0.25), 1800, 5000, t.between(0.12, 0.2), t.between(0.03, 0.05), 0.5);
    return t;
  },
  /** The millstone comes round: a low rumble, grain cracking under it, and the clack of the hopper. */
  grind: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    const swell = t.between(0.25, 0.35);
    t.rustle(0, 0.6, 80, 420, swell, 0.12, 0.6);
    t.rustle(0.03, t.between(0.12, 0.2), 500, 1700, swell, 0.1, 1);
    const grains = 8 + Math.floor(t.between(0, 8));
    for (let i = 0; i < grains; i++) t.noise(t.between(0.08, 0.65), t.between(0.08, 0.3), 700, 3200, t.between(0.002, 0.005));
    const clack = t.between(0.2, 0.26);
    for (let i = 0; i < 3; i++) t.strike(0.05 + i * clack, t.between(0.12, 0.25), LID, t.between(1, 1.1));
    return t;
  },
  /** Dough pushed into the table with one hand and then, softer, with the other. */
  knead: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    const push = (at: number, level: number) => {
      t.strike(at, level, DOUGH, t.between(0.85, 1.2));
      t.rustle(at, level * t.between(0.35, 0.6), 160, 900, 0.005, t.between(0.02, 0.035), 0.3);
      t.rustle(at + 0.06, level * t.between(0.12, 0.25), 250, 1000, 0.07, 0.035, 0.7);
    };
    push(0, 1);
    push(t.between(0.47, 0.54), t.between(0.35, 0.7));
    return t;
  },
  /** Two jets of milk into a wooden pail, one from each hand. */
  milk: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    for (const at of [0, t.between(0.48, 0.53)]) {
      t.rustle(at, t.between(0.45, 0.65), 1000, 3600, t.between(0.06, 0.09), t.between(0.035, 0.05), 0.5);
      t.strike(at + 0.03, t.between(0.15, 0.3), PAIL, t.between(0.9, 1.15));
    }
    return t;
  },
  /** A ladle drawn through curds and whey: a slow slosh with bubbles, and a knock on the side of the vat. */
  curd: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    t.rustle(0, 0.5, 220, 900, t.between(0.13, 0.2), t.between(0.07, 0.1), 0.8);
    const bubbles = 2 + Math.floor(t.between(0, 4));
    for (let i = 0; i < bubbles; i++) t.drip(t.between(0.08, 0.6), t.between(0.15, 0.4), t.between(260, 620), t.between(0.015, 0.03));
    if (t.rng() < 0.6) t.strike(t.between(0.3, 0.5), t.between(0.2, 0.35), LID, t.between(0.8, 1.05));
    return t;
  },
  /** Pruning shears among the vines: a rustle of leaves and two dry snips. */
  prune: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    t.rustle(0, t.between(0.2, 0.35), 900, 2600, t.between(0.1, 0.16), t.between(0.05, 0.08), 0.7);
    const at = t.between(0.15, 0.3);
    for (const d of [0, t.between(0.16, 0.24)]) t.rustle(at + d, t.between(0.4, 0.6), 2400, 5200, 0.002, t.between(0.01, 0.018), 0.5);
    return t;
  },
  /** Brine boiling in the wide pan: a long hiss, quick small bubbles and now and then the rake on iron. */
  boil: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    t.rustle(0, 0.3, 1800, 4200, t.between(0.15, 0.25), t.between(0.14, 0.2), 0.9);
    const bubbles = 5 + Math.floor(t.between(0, 5));
    for (let i = 0; i < bubbles; i++) t.drip(t.between(0.05, 0.7), t.between(0.12, 0.3), t.between(500, 1100), t.between(0.008, 0.018));
    if (t.rng() < 0.4) t.rustle(t.between(0.35, 0.5), t.between(0.2, 0.3), 2600, 5600, 0.01, t.between(0.04, 0.08), 0.6);
    return t;
  },
  /** A net cast on a still pond: the swish of the throw, a wide soft slap on the water and drops as it is drawn in. */
  net: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    t.rustle(0, t.between(0.12, 0.2), 500, 1500, t.between(0.12, 0.18), t.between(0.06, 0.09), 0.7);
    t.rustle(t.between(0.2, 0.3), t.between(0.35, 0.5), 250, 2200, 0.004, t.between(0.09, 0.14), 0.8);
    const drops = 3 + Math.floor(t.between(0, 4));
    for (let i = 0; i < drops; i++) t.drip(t.between(0.45, 0.85), t.between(0.1, 0.28), t.between(700, 1400), t.between(0.008, 0.02));
    return t;
  },
  /** A gouge pushed through wood: two or three short dry scrapes and a light tap of the mallet. */
  carve: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    const strokes = 2 + Math.floor(t.between(0, 2));
    for (let i = 0; i < strokes; i++) t.rustle(i * t.between(0.18, 0.24), t.between(0.35, 0.5), 900, 3200, 0.01, t.between(0.03, 0.06), 0.8);
    t.rustle(t.between(0.65, 0.72), t.between(0.3, 0.45), 300, 1100, 0.002, t.between(0.015, 0.025), 0.4);
    return t;
  },
  /** A bough shaken: its leaves rustle and a few fruit drop into the grass. */
  shake: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    t.rustle(0, t.between(0.45, 0.6), 1500, 5000, 0.05, t.between(0.03, 0.05), 0.6);
    const fruit = 2 + Math.floor(t.between(0, 3));
    for (let i = 0; i < fruit; i++) t.rustle(t.between(0.35, 0.7), t.between(0.25, 0.45), 120, 500, 0.002, t.between(0.02, 0.035), 0.3);
    return t;
  },
  /** A still at work: the low fire under the kettle and slow drops into a crock. */
  drip: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    t.rustle(0, t.between(0.12, 0.2), 250, 900, 0.15, t.between(0.3, 0.4), 0.5);
    const drops = 2 + Math.floor(t.between(0, 2));
    for (let i = 0; i < drops; i++) t.drip(t.between(0.1, 0.7), t.between(0.25, 0.4), t.between(900, 1500), t.between(0.01, 0.02));
    return t;
  },
  /** A wooden chest opened: a hollow knock and the click of its latch. */
  hotbar: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    t.noise(0, 0.35, 500, 3000, 0.006);
    t.strike(0, 1, LID, t.between(0.96, 1.08));
    t.strike(t.between(0.045, 0.06), 0.4, PEG, t.between(0.95, 1.1));
    return t;
  },
  /** The same chest shut: the latch first, then the lid, lower. */
  close: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    t.strike(0, 0.3, PEG, t.between(0.8, 0.9));
    t.noise(0.035, 0.3, 300, 1800, 0.008);
    t.strike(0.035, 1, LID, t.between(0.68, 0.76));
    return t;
  },
  /** A page of the village book turned: two brushes of paper. */
  tab: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    t.noise(0, 0.7, 1500, 6500, t.between(0.018, 0.028), t.between(0.015, 0.03));
    t.noise(t.between(0.05, 0.075), 1, 1000, 5000, t.between(0.02, 0.03), 0.012);
    return t;
  },
  /** A wooden peg set down. */
  pick: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    t.noise(0, 0.25, 1000, 5000, 0.003);
    t.strike(0, 1, PEG, t.between(0.9, 1.12));
    return t;
  },
  /** A knock on the table and a note of the cimbalom. */
  menu: (seconds, rate, seed) => {
    const t = new Take(seconds, rate, seed);
    const note = MENU_NOTES[seed % MENU_NOTES.length];
    t.add(struckString(midiToHz(note), seconds, rate, seed), 0.6);
    t.strike(0, 0.55, LID, t.between(1.1, 1.25));
    return t;
  },
};

const SECONDS: Record<Effect, number> = {
  chop: 0.45, mine: 0.42, build: 0.35, smith: 0.8,
  hoe: 0.42, dig: 0.6, reap: 0.5, gather: 0.36, fish: 0.9, herd: 0.95,
  spin: 0.95, card: 0.75, embroider: 0.55, grind: 0.95, knead: 0.85, milk: 0.85, curd: 0.9, prune: 0.7, boil: 0.9, net: 0.95, carve: 0.85, shake: 0.8, drip: 0.9,
  hotbar: 0.3, close: 0.3, tab: 0.28, pick: 0.14, menu: 0.7,
};

/** One take of a sound; the same seed always gives the same take. */
export function effectSamples(effect: Effect, rate: number, seed: number): Float32Array {
  return RECIPES[effect](SECONDS[effect], rate, seed).done();
}
