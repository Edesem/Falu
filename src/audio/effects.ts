import { createRng } from '../sim/rng';
import { normalise, struckString } from './instruments';
import { midiToHz } from './music';

/**
 * The village's small sounds, worked out sample by sample: clicks in the menus, and blows of the axe, pick and
 * hammer. A struck thing is a handful of tones that die away at their own pace (wood fast, iron slowly) under a
 * short burst of noise from the blow itself. Every seed is a different take, as no two blows ever sound the same.
 * Pure functions returning samples, so they need no Web Audio.
 */

/** Clicks: a hotbar button, shutting a panel, a tab, anything inside a panel, and anything in the main menu. */
export const TAP_SOUNDS = ['hotbar', 'close', 'tab', 'pick', 'menu'] as const;
export type TapSound = (typeof TAP_SOUNDS)[number];

/** Blows heard in the village: an axe in a trunk, a pick on stone, a builder's hammer and a smith's. */
export const WORK_SOUNDS = ['chop', 'mine', 'build', 'smith'] as const;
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

const SECONDS: Record<Effect, number> = { chop: 0.45, mine: 0.42, build: 0.35, smith: 0.8, hotbar: 0.3, close: 0.3, tab: 0.28, pick: 0.14, menu: 0.7 };

/** One take of a sound; the same seed always gives the same take. */
export function effectSamples(effect: Effect, rate: number, seed: number): Float32Array {
  return RECIPES[effect](SECONDS[effect], rate, seed).done();
}
