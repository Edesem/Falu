import type { Season } from '../sim/calendar';
import type { KeyValueStorage } from '../sim/store';
import type { SoundEvent } from './events';
import { ambienceLevels, nextChirpDelay } from './ambience';
import { composeCarol, composeFestivalJingle, composeSting, composeTune, festivalMusicFor, MODES, midiToHz, SEASON_MUSIC, type Tune } from './music';

/** What the player has chosen: a master switch, and a volume from 0 (silent) to 1 (full) for each kind of sound. */
export interface AudioSettings {
  on: boolean;
  music: number;
  sfx: number;
  /** Wind, grass and birdsong. */
  ambience: number;
}

export type AudioChannel = 'music' | 'sfx' | 'ambience';

const SETTINGS_KEY = 'falu-audio';
const DEFAULTS: AudioSettings = { on: true, music: 1, sfx: 1, ambience: 1 };

/** A saved volume, kept within 0..1. Earlier versions saved on/off switches, read as full or silent. */
function volumeFrom(saved: unknown, fallback: number): number {
  if (typeof saved === 'boolean') return saved ? 1 : 0;
  return typeof saved === 'number' && Number.isFinite(saved) ? Math.min(1, Math.max(0, saved)) : fallback;
}

export function loadAudioSettings(storage?: KeyValueStorage): AudioSettings {
  try {
    const saved = JSON.parse((storage ?? localStorage).getItem(SETTINGS_KEY) ?? 'null');
    if (saved && typeof saved === 'object') {
      return {
        on: saved.on !== false,
        music: volumeFrom(saved.music, DEFAULTS.music),
        sfx: volumeFrom(saved.sfx, DEFAULTS.sfx),
        // Nature used to share the effects switch.
        ambience: volumeFrom(saved.ambience ?? saved.sfx, DEFAULTS.ambience),
      };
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
const AMBIENT_VOLUME = 0.35;
const BUS_VOLUME: Record<AudioChannel, number> = { music: MUSIC_VOLUME, sfx: SFX_VOLUME, ambience: AMBIENT_VOLUME };
/** Seconds of noise in the looping wind and grass beds. */
const BED_SECONDS = 6;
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
  private masterBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private bedNoise: AudioBuffer | null = null;
  private ambientBus: GainNode | null = null;
  private windGain: GainNode | null = null;
  private grassGain: GainNode | null = null;
  private bedsStarted = false;
  /** The last wind and grass targets set, so an unchanged level adds no automation. */
  private lastTargets = { wind: -1, grass: -1 };
  private nextChirp = 0;
  private dayFraction = 0.3;
  private season: Season | null = null;
  /** The festival being held today, whose dance replaces the season's tune. */
  private festival: string | undefined;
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
      this.masterBus = master;
      master.gain.value = this.settings.on ? 1 : 0;
      master.connect(ctx.destination);
      const bus = (channel: AudioChannel) => {
        const gain = ctx.createGain();
        gain.gain.value = this.busLevel(channel);
        gain.connect(master);
        return gain;
      };
      this.musicBus = bus('music');
      this.sfxBus = bus('sfx');
      this.ambientBus = bus('ambience');
      const length = Math.floor(ctx.sampleRate * 0.5);
      this.noise = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /** Whether this kind of sound can be heard at all; nothing is made for one that cannot. */
  private audible(channel: AudioChannel): boolean {
    return this.settings.on && this.settings[channel] > 0;
  }

  /** The gain of a bus. Squared, because loudness is heard on a curve: half a slider then sounds about half. */
  private busLevel(channel: AudioChannel): number {
    return BUS_VOLUME[channel] * this.settings[channel] ** 2;
  }

  setSettings(settings: AudioSettings): void {
    const musicWasHeard = this.audible('music');
    this.settings = { ...settings };
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const ease = (bus: GainNode | null, level: number) => {
      bus!.gain.cancelScheduledValues(now);
      bus!.gain.setTargetAtTime(level, now, 0.08);
    };
    ease(this.masterBus, settings.on ? 1 : 0);
    ease(this.musicBus, this.busLevel('music'));
    ease(this.sfxBus, this.busLevel('sfx'));
    ease(this.ambientBus, this.busLevel('ambience'));
    // Music coming back starts a fresh tune rather than the middle of an old one.
    if (this.audible('music') !== musicWasHeard) this.queue = [];
  }

  setSeason(season: Season): void {
    this.season = season;
    this.applyAmbience();
  }

  /** Plays a festival's own dance from the next tune on (`undefined` on an ordinary day). */
  setFestival(festival: string | undefined): void {
    this.festival = festivalMusicFor(festival) ? festival : undefined;
  }

  /** The time of day (0..1), which shapes the birdsong. */
  setTime(dayFraction: number): void {
    this.dayFraction = dayFraction;
    this.applyAmbience();
  }

  /** Eases the wind and grass beds to the level the season and hour call for. */
  private applyAmbience(): void {
    if (!this.ctx || !this.windGain || !this.grassGain || !this.season) return;
    const levels = ambienceLevels(this.season, this.dayFraction);
    const now = this.ctx.currentTime;
    const wind = levels.wind * 0.5;
    const grass = levels.grass * 0.16;
    if (Math.abs(wind - this.lastTargets.wind) > 0.002) this.windGain.gain.setTargetAtTime(wind, now, 2);
    if (Math.abs(grass - this.lastTargets.grass) > 0.001) this.grassGain.gain.setTargetAtTime(grass, now, 2);
    this.lastTargets = { wind, grass };
  }

  /** Starts the looping beds the first time they are wanted (nature audible, season known). */
  private startBeds(): void {
    const ctx = this.ctx!;
    const bedLength = Math.floor(ctx.sampleRate * BED_SECONDS);
    this.bedNoise = ctx.createBuffer(1, bedLength, ctx.sampleRate);
    const bed = this.bedNoise.getChannelData(0);
    for (let i = 0; i < bedLength; i++) bed[i] = Math.random() * 2 - 1;
    const loop = (): AudioBufferSourceNode => {
      const src = ctx.createBufferSource();
      src.buffer = this.bedNoise;
      src.loop = true;
      return src;
    };
    // Wind: low rumble of noise, with a slow swell like gusts.
    const wind = loop();
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.setValueAtTime(420, ctx.currentTime);
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    const gust = ctx.createOscillator();
    gust.frequency.setValueAtTime(0.11, ctx.currentTime);
    const gustDepth = ctx.createGain();
    gustDepth.gain.setValueAtTime(220, ctx.currentTime);
    gust.connect(gustDepth).connect(windFilter.frequency);
    wind.connect(windFilter).connect(this.windGain).connect(this.ambientBus!);
    // Grass and leaves: airy high hiss that sways in and out.
    const grass = loop();
    const grassFilter = ctx.createBiquadFilter();
    grassFilter.type = 'bandpass';
    grassFilter.frequency.setValueAtTime(3200, ctx.currentTime);
    grassFilter.Q.setValueAtTime(0.6, ctx.currentTime);
    this.grassGain = ctx.createGain();
    this.grassGain.gain.value = 0;
    const sway = ctx.createOscillator();
    sway.frequency.setValueAtTime(0.27, ctx.currentTime);
    const swayDepth = ctx.createGain();
    swayDepth.gain.setValueAtTime(900, ctx.currentTime);
    sway.connect(swayDepth).connect(grassFilter.frequency);
    grass.connect(grassFilter).connect(this.grassGain).connect(this.ambientBus!);
    // Start at different points in the loop so the two never line up.
    wind.start(ctx.currentTime, 0);
    grass.start(ctx.currentTime, BED_SECONDS / 2);
    gust.start(ctx.currentTime);
    sway.start(ctx.currentTime);
    this.bedsStarted = true;
  }

  /** Beds, plus a scattering of bird chirps. Called from `pump`. */
  private pumpAmbience(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.audible('ambience') || !this.season) return;
    if (!this.bedsStarted) this.startBeds();
    this.applyAmbience();
    const { birds } = ambienceLevels(this.season, this.dayFraction);
    if (ctx.currentTime < this.nextChirp) return;
    if (birds <= 0) {
      this.nextChirp = ctx.currentTime + 2;
      return;
    }
    this.chirp(ctx.currentTime + 0.02, birds);
    this.nextChirp = ctx.currentTime + nextChirpDelay(birds, Math.random());
  }

  /** A little run of two to five quick high notes, each sliding up or down. */
  private chirp(at: number, level: number): void {
    const ctx = this.ctx!;
    const base = 2200 + Math.random() * 2200;
    const notes = 2 + Math.floor(Math.random() * 4);
    const step = Math.random() < 0.5 ? 0.9 : 1.1;
    for (let i = 0; i < notes; i++) {
      const t = at + i * 0.09;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const from = base * step ** i;
      osc.frequency.setValueAtTime(from, t);
      osc.frequency.exponentialRampToValueAtTime(from * (Math.random() < 0.5 ? 1.25 : 0.8), t + 0.07);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.18 * level, t + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      osc.connect(env).connect(this.ambientBus!);
      osc.start(t);
      osc.stop(t + 0.1);
    }
  }

  /** Schedules music a little ahead of the clock; call a few times a second. */
  pump(): void {
    this.pumpAmbience();
    const ctx = this.ctx;
    if (!ctx || !this.audible('music') || !this.season) return;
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
    const tune = composeTune(this.season!, this.tuneSeed++, this.festival);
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
    const { mode } = festivalMusicFor(tune.festival) ?? SEASON_MUSIC[tune.season];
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

  /** Plays a sound for a moment in the village; `tier` is the village tier reached, for the tier-up sting. */
  play(event: SoundEvent, tier = 1, festivalId?: string): void {
    const ctx = this.ctx;
    if (!ctx || !this.audible('sfx')) return;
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
      case 'festival': {
        const jingle = festivalId ? composeFestivalJingle(festivalId) : undefined;
        if (jingle) {
          for (const n of jingle) this.fiddle(midiToHz(n.midi), t + n.beat * 0.24, n.beats * 0.24, bus);
          [57, 64, 69].forEach((m) => tone(m, t, 1.4, 0.2));
          break;
        }
        [64, 69, 73, 76, 73, 76, 81].forEach((m, i) => this.fiddle(midiToHz(m), t + i * 0.12, i === 6 ? 0.6 : 0.12, bus));
        [57, 64, 69].forEach((m) => tone(m, t, 0.9, 0.2));
        break;
      }
      case 'carol':
        for (const n of composeCarol()) this.fiddle(midiToHz(n.midi), t + n.beat * 0.28, n.beats * 0.28, bus);
        [55, 62, 67].forEach((m) => tone(m, t, 1.2, 0.2));
        [0, 0.6].forEach((d) => bell(91, t + 0.3 + d, 0.15));
        break;
      case 'festivalCancelled':
        tone(52, t, 0.5, 0.4);
        tone(48, t + 0.35, 0.8, 0.4);
        break;
      case 'event':
        bell(74, t, 0.3);
        bell(81, t + 0.2, 0.3);
        bell(86, t + 0.4, 0.3);
        break;
      case 'decision':
        bell(79, t, 0.25);
        bell(83, t + 0.15, 0.25);
        break;
      case 'tierUp': {
        const spb = 0.3;
        for (const n of composeSting(tier)) this.fiddle(midiToHz(n.midi), t + n.beat * spb, n.beats * spb, bus);
        [52, 59, 64].forEach((m) => tone(m, t, 1.6, 0.2));
        [0, 0.3].forEach((d) => bell(88, t + 0.5 + d, 0.2));
        break;
      }
      case 'renown':
        bell(88, t, 0.18);
        bell(93, t + 0.1, 0.18);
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
