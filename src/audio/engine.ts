import type { Season } from '../sim/calendar';
import type { KeyValueStorage } from '../sim/store';
import type { SoundEvent } from './events';
import { composeTune, MODES, midiToHz, SEASON_MUSIC, type Tune } from './music';

export interface AudioSettings {
  music: boolean;
  sfx: boolean;
}

const SETTINGS_KEY = 'falu-audio';
const DEFAULTS: AudioSettings = { music: true, sfx: true };

export function loadAudioSettings(storage?: KeyValueStorage): AudioSettings {
  try {
    const saved = JSON.parse((storage ?? localStorage).getItem(SETTINGS_KEY) ?? 'null');
    if (saved && typeof saved === 'object') {
      return { music: saved.music !== false, sfx: saved.sfx !== false };
    }
  } catch {
    // Unreadable settings: use the defaults.
  }
  return { ...DEFAULTS };
}

export function saveAudioSettings(settings: AudioSettings, storage: KeyValueStorage = localStorage): void {
  storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

const MUSIC_VOLUME = 0.22;
const SFX_VOLUME = 0.5;
/**
 * How far ahead of the clock music is scheduled, in seconds. Longer than the
 * once-a-second timer browsers allow background tabs, so music keeps time there.
 */
const LOOKAHEAD = 1.5;
/** Notes this late mean the tab was asleep: skip them and start afresh. */
const STALL = 3;
/** Silence between one tune and the next, in bars. */
const REST_BARS = 1;

interface Scheduled {
  at: number;
  play: (at: number) => void;
}

/**
 * Makes every sound in the game with plain Web Audio oscillators and noise:
 * no recordings. Browsers only allow sound after the player has interacted
 * with the page, so nothing is created until `unlock()`.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private season: Season | null = null;
  private queue: Scheduled[] = [];
  private tuneSeed = 1;
  /** When the queued tune (and the rest after it) ends. */
  private tuneEnd = 0;

  constructor(
    private createContext: () => AudioContext = () => new AudioContext(),
    private settings: AudioSettings = loadAudioSettings(),
  ) {}

  get current(): AudioSettings {
    return { ...this.settings };
  }

  /** Call from a user gesture (click, key press). Safe to call again. */
  unlock(): void {
    if (!this.ctx) {
      try {
        this.ctx = this.createContext();
      } catch {
        return; // No Web Audio here: the game stays silent.
      }
      const ctx = this.ctx;
      const master = ctx.createGain();
      master.gain.value = 1;
      master.connect(ctx.destination);
      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = this.settings.music ? MUSIC_VOLUME : 0;
      this.musicBus.connect(master);
      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = SFX_VOLUME;
      this.sfxBus.connect(master);
      const length = Math.floor(ctx.sampleRate * 0.5);
      this.noise = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setSettings(settings: AudioSettings): void {
    const musicWasOn = this.settings.music;
    this.settings = { ...settings };
    if (!this.ctx || !this.musicBus) return;
    const now = this.ctx.currentTime;
    this.musicBus.gain.cancelScheduledValues(now);
    this.musicBus.gain.setTargetAtTime(settings.music ? MUSIC_VOLUME : 0, now, 0.15);
    if (settings.music !== musicWasOn) this.queue = [];
  }

  setSeason(season: Season): void {
    this.season = season;
  }

  /** Schedules music a little ahead of the clock; call a few times a second. */
  pump(): void {
    const ctx = this.ctx;
    if (!ctx || !this.settings.music || !this.season) return;
    const horizon = ctx.currentTime + LOOKAHEAD;
    // After a stall (a hidden tab), drop what was missed and start a fresh tune.
    if (this.queue.length > 0 && this.queue[0].at < ctx.currentTime - STALL) this.queue = [];
    if (this.queue.length === 0) this.queueTune(ctx.currentTime + 0.1);
    while (this.queue.length > 0 && this.queue[0].at < horizon) {
      const next = this.queue.shift()!;
      next.play(Math.max(next.at, ctx.currentTime));
      if (this.queue.length === 0) this.queueTune(this.tuneEnd);
    }
  }

  private queueTune(start: number): void {
    const tune = composeTune(this.season!, this.tuneSeed++);
    const spb = 60 / tune.tempo;
    const at = (beat: number) => start + beat * spb;
    const events: Scheduled[] = [];
    for (const n of tune.melody) {
      events.push({ at: at(n.beat), play: (t) => this.fiddle(midiToHz(n.midi), t, n.beats * spb) });
    }
    for (const n of tune.bass) {
      events.push({ at: at(n.beat), play: (t) => this.pluck(midiToHz(n.midi), t, n.beats * spb, 0.5, this.musicBus!) });
    }
    for (const chord of this.kontra(tune)) {
      events.push({ at: at(chord.beat), play: (t) => chord.midis.forEach((m) => this.pluck(midiToHz(m), t, spb * 0.4, 0.12, this.musicBus!)) });
    }
    events.sort((a, b) => a.at - b.at);
    this.queue.push(...events);
    this.tuneEnd = at((tune.bars + REST_BARS) * tune.beatsPerBar);
  }

  /** The off-beat chords of a Transylvanian string band's "kontra". */
  private kontra(tune: Tune): { beat: number; midis: number[] }[] {
    const { mode } = SEASON_MUSIC[tune.season];
    const third = MODES[mode][2];
    const out: { beat: number; midis: number[] }[] = [];
    for (const b of tune.bass) {
      const root = b.midi + 12;
      for (let beat = 0; beat < tune.beatsPerBar; beat++) {
        out.push({ beat: b.beat + beat + 0.5, midis: [root, root + third, root + 7] });
      }
    }
    return out;
  }

  play(event: SoundEvent): void {
    const ctx = this.ctx;
    if (!ctx || !this.settings.sfx) return;
    const t = ctx.currentTime + 0.01;
    const bus = this.sfxBus!;
    const tone = (midi: number, at: number, dur: number, gain = 0.5) => this.pluck(midiToHz(midi), at, dur, gain, bus);
    const bell = (midi: number, at: number, gain = 0.4) => this.bell(midiToHz(midi), at, gain);
    switch (event) {
      case 'placed':
        this.knock(t, 900, 0.35);
        tone(57, t, 0.12, 0.25);
        break;
      case 'built':
        [0, 0.16, 0.32].forEach((d) => this.knock(t + d, 1400, 0.45));
        [72, 76, 79].forEach((m, i) => tone(m, t + 0.5 + i * 0.09, 0.5, 0.35));
        break;
      case 'familyJoined':
        [67, 71, 74, 79].forEach((m, i) => this.fiddle(midiToHz(m), t + i * 0.13, i === 3 ? 0.5 : 0.14, bus));
        break;
      case 'familyLeft':
        [69, 65, 62].forEach((m, i) => this.fiddle(midiToHz(m), t + i * 0.3, 0.4, bus));
        break;
      case 'season':
        bell(76, t);
        bell(71, t + 0.45, 0.3);
        break;
      case 'market':
        [0, 0.22, 0.44].forEach((d) => bell(84, t + d, 0.25));
        break;
      case 'festival':
        [64, 69, 73, 76, 73, 76, 81].forEach((m, i) => this.fiddle(midiToHz(m), t + i * 0.12, i === 6 ? 0.6 : 0.12, bus));
        [57, 64, 69].forEach((m) => tone(m, t, 0.9, 0.2));
        break;
      case 'festivalCancelled':
        tone(52, t, 0.5, 0.4);
        tone(48, t + 0.35, 0.8, 0.4);
        break;
      case 'decision':
        bell(79, t, 0.25);
        bell(83, t + 0.15, 0.25);
        break;
      case 'refused':
        this.knock(t, 300, 0.5);
        tone(45, t, 0.15, 0.4);
        tone(44, t + 0.12, 0.2, 0.4);
        break;
    }
  }

  /** A plucked string, like a cimbalom or a gardon: sharp attack, fading tail. */
  private pluck(freq: number, at: number, dur: number, gain: number, out: AudioNode): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, at);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq * 6, at);
    filter.frequency.exponentialRampToValueAtTime(freq * 1.5, at + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.linearRampToValueAtTime(gain, at + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(dur, 0.08) + 0.15);
    osc.connect(filter).connect(env).connect(out);
    osc.start(at);
    osc.stop(at + dur + 0.3);
  }

  /** A bowed fiddle line: soft attack, a little vibrato, bright but filtered. */
  private fiddle(freq: number, at: number, dur: number, out: AudioNode = this.musicBus!): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, at);
    const vibrato = ctx.createOscillator();
    vibrato.frequency.setValueAtTime(5.5, at);
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(dur > 0.3 ? 12 : 4, at);
    vibrato.connect(depth).connect(osc.detune);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(freq * 4, 5000), at);
    filter.Q.setValueAtTime(1.5, at);
    const env = ctx.createGain();
    const end = at + Math.max(dur, 0.06);
    env.gain.setValueAtTime(0.0001, at);
    env.gain.linearRampToValueAtTime(0.3, at + 0.04);
    env.gain.setValueAtTime(0.25, end - 0.03);
    env.gain.linearRampToValueAtTime(0.0001, end + 0.06);
    osc.connect(filter).connect(env).connect(out);
    osc.start(at);
    vibrato.start(at);
    osc.stop(end + 0.1);
    vibrato.stop(end + 0.1);
  }

  /** A church or hand bell: a few inharmonic partials ringing out. */
  private bell(freq: number, at: number, gain: number): void {
    const ctx = this.ctx!;
    for (const [ratio, level, decay] of [[1, 1, 1.6], [2.76, 0.4, 0.8], [5.4, 0.2, 0.4]]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * ratio, at);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, at);
      env.gain.linearRampToValueAtTime(gain * level, at + 0.005);
      env.gain.exponentialRampToValueAtTime(0.0001, at + decay);
      osc.connect(env).connect(this.sfxBus!);
      osc.start(at);
      osc.stop(at + decay + 0.05);
    }
  }

  /** A short knock of filtered noise: a hammer on wood, a spade in earth. */
  private knock(at: number, cutoff: number, gain: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(cutoff, at);
    filter.Q.setValueAtTime(2, at);
    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, at);
    env.gain.exponentialRampToValueAtTime(0.0001, at + 0.09);
    src.connect(filter).connect(env).connect(this.sfxBus!);
    src.start(at);
    src.stop(at + 0.1);
  }
}
