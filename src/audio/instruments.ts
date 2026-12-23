import { createRng } from '../sim/rng';

/**
 * The village band's instruments, worked out sample by sample instead of with
 * bare oscillators: a string pulled by a bow, heard through a wooden body, with
 * the hiss, wavering pitch and uneven strokes of a real player. Pure functions
 * returning samples, so they need no Web Audio.
 */

/** One bowed note; times in seconds from the start of the line. */
export interface BowedNote {
  freq: number;
  at: number;
  dur: number;
  /** A quick note flicked before this one (its frequency). */
  grace?: number;
  /** Carries on in the same bow as the note before. */
  slur?: boolean;
}

/** One hum of the wooden body: its frequency, how narrow it is, and how strongly it speaks. */
type Resonance = [freq: number, q: number, gain: number];

export interface BowedVoice {
  /** How much of the string itself is heard besides the body. */
  direct: number;
  body: Resonance[];
  /** Highest harmonics let through, in Hz. */
  brightness: number;
  /** Bow hiss, against the string's own sound. */
  hiss: number;
  /** Depth of the vibrato on long notes, in cents. */
  vibrato: number;
  /** Seconds for the bow to bite. */
  attack: number;
}

export const FIDDLE: BowedVoice = {
  direct: 0.25,
  body: [[275, 7, 0.7], [465, 9, 0.9], [550, 10, 0.8], [1050, 4, 0.5], [2500, 2, 0.5]],
  brightness: 4200,
  hiss: 0.1,
  vibrato: 11,
  attack: 0.045,
};
/** The three-stringed viola that plays the chords: darker and rougher. */
export const KONTRA: BowedVoice = {
  direct: 0.2,
  body: [[220, 6, 0.9], [380, 7, 0.9], [700, 5, 0.5], [1500, 2, 0.35]],
  brightness: 2400,
  hiss: 0.14,
  vibrato: 0,
  attack: 0.03,
};
export const BASS: BowedVoice = {
  direct: 0.5,
  body: [[62, 3, 0.6], [110, 4, 0.9], [220, 4, 0.7], [600, 2, 0.3]],
  brightness: 900,
  hiss: 0.1,
  vibrato: 0,
  attack: 0.05,
};

/** Seconds the string rings after the last bow stroke. */
const RELEASE = 0.12;
const GRACE_SECONDS = 0.065;
/** Seconds the pitch takes to move between notes in one bow. */
const GLIDE = 0.018;
/** Loudest sample in a finished line. */
const PEAK = 0.8;

const cents = (c: number) => 2 ** (c / 1200);

/** Scales a sound so its loudest sample is always the same. */
export function normalise(out: Float32Array): Float32Array {
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  if (peak > 0) for (let i = 0; i < out.length; i++) out[i] *= PEAK / peak;
  return out;
}

/** Adds the sound of `input` through one body resonance (a band-pass filter) to `out`. */
function resonate(input: Float32Array, [freq, q, gain]: Resonance, rate: number, out: Float32Array): void {
  if (freq >= rate / 2) return;
  const w = (2 * Math.PI * freq) / rate;
  const alpha = Math.sin(w) / (2 * q);
  const b = (alpha / (1 + alpha)) * gain;
  const a1 = (-2 * Math.cos(w)) / (1 + alpha);
  const a2 = (1 - alpha) / (1 + alpha);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const x = input[i];
    const y = b * (x - x2) - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    out[i] += y;
  }
}

/** Rounds the corner of a sawtooth where it jumps, so it has no harsh digital overtones. */
function softenJump(phase: number, step: number): number {
  if (phase < step) {
    const t = phase / step;
    return t + t - t * t - 1;
  }
  if (phase > 1 - step) {
    const t = (phase - 1) / step;
    return t * t + t + t + 1;
  }
  return 0;
}

/** A line of notes on one bowed string, played through without lifting off. Notes must be in order. */
export function bowedLine(notes: BowedNote[], voice: BowedVoice, rate: number, seed: number): Float32Array {
  const rng = createRng(seed);
  const last = notes[notes.length - 1];
  const end = last.at + last.dur;
  const length = Math.ceil((end + RELEASE) * rate);
  const string = new Float32Array(length);
  // No player is perfectly in tune or evenly loud.
  const strokes = notes.map((n) => ({ ...n, tune: cents((rng() - 0.5) * 8), loud: 0.85 + rng() * 0.15 }));
  const glide = 1 - Math.exp(-1 / (GLIDE * rate));
  const damp = 1 - Math.exp((-2 * Math.PI * Math.min(voice.brightness, rate * 0.45)) / rate);
  const drift = 1 - Math.exp(-1 / (0.15 * rate));
  const vibratoRate = 5 + rng() * 0.6;
  let i = 0;
  let phase = rng();
  let freq = strokes[0].grace ?? strokes[0].freq;
  let loud = strokes[0].loud;
  let wander = 0;
  let aim = 0;
  let smooth = 0;
  let smoother = 0;
  for (let s = 0; s < length; s++) {
    const t = s / rate;
    while (i + 1 < strokes.length && t >= strokes[i + 1].at) i++;
    const n = strokes[i];
    const into = t - n.at;
    const target = (n.grace && into < GRACE_SECONDS ? n.grace : n.freq) * n.tune;
    freq += (target - freq) * glide;
    // The pitch wanders a few cents, aiming somewhere new ten times a second.
    if (s % Math.ceil(rate / 10) === 0) aim = (rng() - 0.5) * 12;
    wander += (aim - wander) * drift;
    const shake = voice.vibrato * Math.min(1, Math.max(0, (into - 0.2) / 0.3)) * Math.sin(2 * Math.PI * vibratoRate * t);
    // 2^(c/1200) for a few cents, without the cost of a power on every sample.
    const step = (freq * (1 + (wander + shake) * 0.00057762)) / rate;
    phase += step;
    if (phase >= 1) phase -= 1;
    const saw = 2 * phase - 1 - softenJump(phase, step);

    // The bow bites at each new stroke, swells a little, and eases off before it turns.
    const next = strokes[i + 1];
    loud += (n.loud - loud) * glide;
    let bow = loud * (0.88 + 0.12 * Math.sin(Math.PI * Math.min(1, into / n.dur)));
    if (!n.slur) {
      const bite = Math.min(1, into / voice.attack);
      bow *= i === 0 ? bite * bite * (3 - 2 * bite) : 0.4 + 0.6 * bite;
    }
    if (next && !next.slur) bow *= 0.4 + 0.6 * Math.min(1, (next.at - t) / 0.03);
    if (t > end) bow *= Math.max(0, 1 - (t - end) / RELEASE) ** 2;
    // The hiss is strongest while the string slips.
    const hiss = (rng() * 2 - 1) * voice.hiss * (0.4 + phase);
    smooth += ((saw + hiss) * bow - smooth) * damp;
    smoother += (smooth - smoother) * damp;
    string[s] = smoother;
  }
  const out = string.map((v) => v * voice.direct);
  for (const r of voice.body) resonate(string, r, rate, out);
  // The body hums on for a moment; bring it to rest with the string.
  const fade = Math.min(length, Math.ceil(0.03 * rate));
  for (let s = 0; s < fade; s++) out[length - 1 - s] *= s / fade;
  return normalise(out);
}

/** A cimbalom note: wire strings struck with a padded hammer, in pairs that are never quite in tune. */
export function struckString(freq: number, dur: number, rate: number, seed: number): Float32Array {
  const rng = createRng(seed);
  const length = Math.ceil(dur * rate);
  const out = new Float32Array(length);
  for (let k = 1; k <= 12; k++) {
    // Stiff wire: the overtones run a little sharp, and the high ones die first.
    const partial = freq * k * Math.sqrt(1 + 0.0003 * k * k);
    if (partial > rate * 0.45) break;
    const level = Math.abs(Math.sin(Math.PI * k * 0.13)) / k ** 1.1;
    const decay = Math.exp(-(2.2 + 0.9 * k + freq / 400) / rate);
    for (const detune of [-1.5, 1.5]) {
      const w = (2 * Math.PI * partial * cents(detune + rng() - 0.5)) / rate;
      const turn = 2 * decay * Math.cos(w);
      const loss = decay * decay;
      let y1 = 0;
      let y = level * Math.sin(w);
      for (let s = 1; s < length; s++) {
        out[s] += y;
        const y2 = y1;
        y1 = y;
        y = turn * y1 - loss * y2;
      }
    }
  }
  // The tap of the hammer.
  const tap = Math.min(length, Math.ceil(0.012 * rate));
  let thud = 0;
  for (let s = 0; s < tap; s++) {
    thud += (rng() * 2 - 1 - thud) * 0.25;
    out[s] += thud * 0.5 * (1 - s / tap);
  }
  const fade = Math.min(length, Math.ceil(0.05 * rate));
  for (let s = 0; s < fade; s++) out[length - 1 - s] *= s / fade;
  return normalise(out);
}

/** The echo of a small wooden room, for each ear: a few early knocks off the walls, then a soft tail. */
export function roomEcho(rate: number): [Float32Array, Float32Array] {
  const ear = (seed: number) => {
    const rng = createRng(seed);
    const out = new Float32Array(Math.ceil(0.9 * rate));
    let soft = 0;
    for (let s = 0; s < out.length; s++) {
      const t = s / rate;
      soft += (rng() * 2 - 1 - soft) * 0.35;
      out[s] = soft * Math.min(1, t / 0.01) * Math.exp(-t * 7);
    }
    for (let i = 0; i < 6; i++) out[Math.floor((0.006 + rng() * 0.035) * rate)] += (rng() < 0.5 ? -1 : 1) * 0.6;
    return out;
  };
  return [ear(11), ear(12)];
}
