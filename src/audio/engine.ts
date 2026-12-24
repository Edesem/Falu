import type { Season } from '../sim/calendar';
import type { KeyValueStorage } from '../sim/store';
import { effectSamples, QUIET_SOUNDS, type Effect, type TapSound, type WorkSound } from './effects';
import type { SoundEvent } from './events';
import type { Heard } from './hearing';
import { ambienceLevels, nextChirpDelay } from './ambience';
import { BASS, bowedLine, FIDDLE, KONTRA, roomEcho, struckString, type BowedVoice } from './instruments';
import { composeCarol, composeFestivalJingle, composeSting, composeTune, festivalMusicFor, midiToHz, secondsAt, type MelodyNote, type Tune } from './music';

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
/** How long a change of volume takes to settle, in seconds. */
const FADE_SECONDS = 0.35;
/** Silence between one tune and the next, in bars. */
const REST_BARS = 1;

/** Samples a second for the fiddle and cimbalom. */
const BRIGHT_RATE = 32000;
/** The viola and bass have no high notes to lose, so half as many do. So they do for a village musician, whose lines are worked out as they are played. */
const DARK_RATE = 16000;
/** Seconds the viola's bow takes to reach each next string of a chord. */
const STRING_LAG = 0.007;
/** How loud each player is, and where they sit from left (-1) to right (1). */
const BAND = {
  fiddle: { gain: 0.75, pan: -0.2 },
  kontra: { gain: 0.2, pan: 0.35 },
  bass: { gain: 0.5, pan: 0.1 },
  cimbalom: { gain: 0.4, pan: -0.45 },
} as const;
type Player = keyof typeof BAND;
/** How much of the room is heard behind the band. */
const ROOM_LEVEL = 0.45;
/** Bars the fiddle plays as one unbroken line. */
const PHRASE_BARS = 1;
/** Notes due within this many seconds are worked out early, a few at a time. */
const PREPARE_AHEAD = 8;
/** Milliseconds each top-up may spend on that, so the game never stutters for the music. */
const PREPARE_MS = 4;
/** Different takes of each backing note, so repeats never sound stamped out. */
const TAKES = 3;
/** Backing notes kept ready; the oldest go first. */
const MAX_NOTES_KEPT = 160;
/** The fiddle's level among the sound effects. */
const PHRASE_GAIN = 0.35;
/** Seconds a cimbalom note rings. */
const CIMBALOM_RING = 1.4;
/** Different takes of each click and each blow of work, so none sounds stamped out. */
const EFFECT_TAKES = 6;
/** How loud each click is. */
const TAP_GAIN: Record<TapSound, number> = { hotbar: 0.5, close: 0.4, tab: 0.4, pick: 0.3, menu: 0.4 };
/** How loud each kind of work is, heard close by. */
const WORK_GAIN: Record<WorkSound, number> = {
  chop: 0.6, mine: 0.35, build: 0.45, smith: 0.3,
  hoe: 0.35, dig: 0.3, reap: 0.09, gather: 0.1, fish: 0.12, herd: 0.08,
  spin: 0.1, card: 0.1, embroider: 0.2, grind: 0.14, knead: 0.35, milk: 0.08, curd: 0.11, prune: 0.12, boil: 0.09, net: 0.1, carve: 0.12, shake: 0.09, drip: 0.1,
};
/** How far a click's or a blow's pitch and loudness stray from one to the next, as a share. */
const TAP_STRAY = 0.03;
const WORK_STRAY = 0.1;
/** Blows heard at once at most: past this a busy village is a din, and more would only cost work. */
const MAX_BLOWS = 8;
/** Blows heard softer than this may fill only half of those places, so they never crowd out one close by. */
const FAINT_BLOW = 0.3;
/** Gentle work has a few places of its own, so however many are at it they never crowd out an axe or a hammer. */
const MAX_QUIET = 6;
const isQuiet = (sound: WorkSound) => (QUIET_SOUNDS as readonly WorkSound[]).includes(sound);
/** The village musician's level, heard close by. */
const MUSICIAN_GAIN = 0.25;
/** Seconds the village musician's fiddle takes to follow the camera. */
const SEAT_EASE = 0.06;
/** Seconds ahead a musician looks for the next note to come in on; shorter than `LOOKAHEAD`, so the band's tune is settled by then. */
const COME_IN = 0.4;
/**
 * A line of the musician's is worked out in the frame it is needed, so it is kept short: it takes in no new note after the
 * first of these many seconds, and the bow lifts off a held one at the second.
 */
const LINE_SECONDS = 0.6;
const LONGEST_LINE = 1.2;
/** How often a musician sits out a bar after playing one: with the band, and alone. */
const SIT_OUT = { withBand: 0.25, alone: 0.5 };
/** How far a player may be off the beat, in seconds. */
const LOOSENESS = 0.012;

interface Scheduled {
  at: number;
  /** Works the sound out ahead of time; does nothing once it is ready. */
  prepare: () => void;
  play: (at: number) => void;
}

/** A tune and the time it is played at. */
interface Playing {
  tune: Tune;
  start: number;
  /** No note is played from here on. */
  end: number;
}

/**
 * Makes every sound in the game in code, with no recordings: the band's strings
 * are worked out in `instruments.ts`, the rest is Web Audio oscillators and noise. Browsers only allow sound after the player has interacted
 * with the page, so nothing is created until `unlock()`.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  /** Where each player in the band is plugged in. */
  private band: Record<Player, AudioNode> | null = null;
  private notesKept = new Map<string, AudioBuffer>();
  /** Band notes playing or about to, so they can be cut short. */
  private sounding = new Set<AudioBufferSourceNode>();
  /** The takes of each click and blow made so far, and the one played last. */
  private effectTakes = new Map<Effect, { made: (AudioBuffer | undefined)[]; last: number }>();
  /** Blows of work sounding now, and sounds of gentle work. */
  private blows = { loud: 0, quiet: 0 };
  /** The tune the band is on and, for a moment, the one before it. */
  private playing: Playing[] = [];
  /** The tune a village musician keeps to when there is no music, and what it was chosen for. */
  private ownTune: (Playing & { key: string }) | null = null;
  /** Where the village musician is heard from, their lines sounding or about to, and when they may play another. */
  private musicianSeat: { gain: GainNode; pan: StereoPannerNode; level: number; side: number } | null = null;
  private solos = new Set<{ src: AudioBufferSourceNode; gain: GainNode }>();
  private soloUntil = 0;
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
  /** When each verse of the queued tune ends. */
  private verseEnds: number[] = [];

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
      this.seatBand(this.musicBus, master);
      const length = Math.floor(ctx.sampleRate * 0.5);
      this.noise = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /** Seats the players from left to right, in a small wooden room. */
  private seatBand(musicBus: GainNode, master: GainNode): void {
    const ctx = this.ctx!;
    const seat = (player: Player) => {
      const gain = ctx.createGain();
      gain.gain.value = BAND[player].gain;
      const pan = ctx.createStereoPanner();
      pan.pan.value = BAND[player].pan;
      gain.connect(pan).connect(musicBus);
      return gain;
    };
    this.band = { fiddle: seat('fiddle'), kontra: seat('kontra'), bass: seat('bass'), cimbalom: seat('cimbalom') };
    const echo = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * 0.9), ctx.sampleRate);
    roomEcho(ctx.sampleRate).forEach((ear, i) => echo.getChannelData(i).set(ear));
    const room = ctx.createConvolver();
    room.buffer = echo;
    const wet = ctx.createGain();
    wet.gain.value = ROOM_LEVEL;
    musicBus.connect(room).connect(wet).connect(master);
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
    if (this.audible('music') !== musicWasHeard) this.dropTune();
  }

  setSeason(season: Season): void {
    if (season !== this.season) {
      this.season = season;
      this.finishVerse();
    }
    this.applyAmbience();
  }

  /** Fades over to a festival's own dance, or back to the season's tune (`undefined` on an ordinary day). A festival lasts a day, too short to wait for a verse to end. */
  setFestival(festival: string | undefined): void {
    const next = festivalMusicFor(festival) ? festival : undefined;
    if (next === this.festival) return;
    this.festival = next;
    this.changeTune();
  }

  /** Fades out the tune in hand and starts a fresh one once the music is down. */
  private changeTune(): void {
    if (!this.ctx || this.queue.length === 0) return;
    const now = this.ctx.currentTime;
    const gain = this.musicBus!.gain;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(0, now, FADE_SECONDS / 5);
    gain.setTargetAtTime(this.busLevel('music'), now + FADE_SECONDS, 0.08);
    this.dropTune();
    this.queueTune(now + FADE_SECONDS);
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
    if (this.queue.length > 0 && this.queue[0].at < ctx.currentTime - STALL) this.dropTune();
    if (this.queue.length === 0) this.queueTune(ctx.currentTime + 0.1);
    while (this.queue.length > 0 && this.queue[0].at < horizon) {
      const next = this.queue.shift()!;
      next.play(Math.max(next.at, ctx.currentTime));
      if (this.queue.length === 0) this.queueTune(this.tuneEnd);
    }
    const began = performance.now();
    for (const next of this.queue) {
      if (next.at > ctx.currentTime + PREPARE_AHEAD || performance.now() - began > PREPARE_MS) break;
      next.prepare();
    }
  }

  /** Forgets the tune in hand and stops what is already playing of it, once the music has faded (cut dead, it would click). */
  private dropTune(): void {
    this.queue = [];
    for (const src of this.sounding) src.stop(this.ctx!.currentTime + FADE_SECONDS);
    this.sounding.clear();
    this.playing = [];
    this.stopSolo();
  }

  /** Leaves out the verses still to come, so the next tune (of a new season, say) follows this one. */
  private finishVerse(): void {
    if (!this.ctx || this.queue.length === 0) return;
    // Anything within the look-ahead may already be playing.
    const end = this.verseEnds.find((t) => t >= this.ctx!.currentTime + LOOKAHEAD);
    if (end === undefined) return;
    const rest = this.tuneEnd - this.verseEnds[this.verseEnds.length - 1];
    this.verseEnds = [end];
    this.tuneEnd = end + rest;
    this.playing[this.playing.length - 1].end = end;
    this.queue = this.queue.filter((n) => n.at < end);
    if (this.queue.length === 0) this.queueTune(this.tuneEnd);
  }

  private queueTune(start: number): void {
    const seed = this.tuneSeed++;
    const tune = composeTune(this.season!, seed, this.festival);
    const at = (beat: number) => start + secondsAt(tune, beat);
    const seconds = (n: { beat: number; beats: number }) => secondsAt(tune, n.beat + n.beats) - secondsAt(tune, n.beat);
    const events: Scheduled[] = [];
    const add = (when: number, player: Player, make: () => AudioBuffer, level = 1) => {
      let ready: AudioBuffer | undefined;
      const prepare = () => (ready ??= make());
      events.push({ at: when, prepare, play: (t) => this.playSamples(prepare(), t, this.band![player], level) });
    };

    const phraseBeats = PHRASE_BARS * tune.beatsPerBar;
    for (let from = 0; from < tune.bars * tune.beatsPerBar; from += phraseBeats) {
      const notes = tune.melody.filter((n) => n.beat >= from && n.beat < from + phraseBeats);
      const origin = secondsAt(tune, from);
      add(at(from), 'fiddle', () => this.fiddleLine(notes, (beat) => secondsAt(tune, beat) - origin, seed * 100 + from));
    }

    let count = 0;
    /** One backing note, a hair off the beat, from one of its few takes. */
    const backing = (player: Player, when: number, midi: number, dur: number, level: number, rate: number, make: (seed: number) => Float32Array) => {
      const take = count++ % TAKES;
      const key = `${player}/${midi}/${dur.toFixed(2)}/${take}`;
      add(when, player, () => this.keep(key, () => this.bufferOf(make(take + 1), rate)), level);
    };
    const loosely = (beat: number) => at(beat) + Math.random() * LOOSENESS;
    const bowed = (midi: number, dur: number, voice: BowedVoice) => (take: number) => bowedLine([{ freq: midiToHz(midi), at: 0, dur }], voice, DARK_RATE, take);
    for (const c of tune.chords) {
      const when = loosely(c.beat);
      const dur = seconds(c);
      c.midis.forEach((midi, string) => backing('kontra', when + string * STRING_LAG, midi, dur, c.accent ? 1 : 0.65, DARK_RATE, bowed(midi, dur, KONTRA)));
    }
    for (const n of tune.bass) backing('bass', loosely(n.beat), n.midi, seconds(n), 1, DARK_RATE, bowed(n.midi, seconds(n), BASS));
    for (const n of tune.cimbalom) {
      backing('cimbalom', loosely(n.beat), n.midi, CIMBALOM_RING, n.beat % 1 === 0 ? 1 : 0.7, BRIGHT_RATE, (take) => struckString(midiToHz(n.midi), CIMBALOM_RING, BRIGHT_RATE, take));
    }

    events.sort((a, b) => a.at - b.at);
    this.queue.push(...events);
    this.verseEnds = Array.from({ length: tune.bars / tune.verseBars }, (_, i) => at((i + 1) * tune.verseBars * tune.beatsPerBar));
    this.tuneEnd = at((tune.bars + REST_BARS) * tune.beatsPerBar);
    this.playing = [...this.playing.slice(-1), { tune, start, end: at(tune.bars * tune.beatsPerBar) }];
  }

  /** A run of notes on the fiddle; `secondsOf` gives the time of a beat from the start of the run. */
  private fiddleLine(notes: MelodyNote[], secondsOf: (beat: number) => number, seed: number, rate = BRIGHT_RATE): AudioBuffer {
    return this.bufferOf(bowedLine(notes.map((n) => ({
      freq: midiToHz(n.midi),
      at: secondsOf(n.beat),
      dur: secondsOf(n.beat + n.beats) - secondsOf(n.beat),
      grace: n.grace === undefined ? undefined : midiToHz(n.grace),
      slur: n.slur,
    })), FIDDLE, rate, seed), rate);
  }

  private bufferOf(samples: Float32Array, rate: number): AudioBuffer {
    const buffer = this.ctx!.createBuffer(1, samples.length, rate);
    buffer.getChannelData(0).set(samples);
    return buffer;
  }

  /** A backing note, worked out once and then kept for the next time it is played. */
  private keep(key: string, make: () => AudioBuffer): AudioBuffer {
    const kept = this.notesKept.get(key) ?? make();
    // Put it back as the newest, so the oldest is always first.
    this.notesKept.delete(key);
    this.notesKept.set(key, kept);
    if (this.notesKept.size > MAX_NOTES_KEPT) this.notesKept.delete(this.notesKept.keys().next().value!);
    return kept;
  }

  /** Plays a band buffer into a player's seat and remembers it while it sounds. */
  private playSamples(buffer: AudioBuffer, at: number, out: AudioNode, level = 1): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = level;
    src.connect(gain).connect(out);
    this.sounding.add(src);
    src.onended = () => {
      this.sounding.delete(src);
      gain.disconnect();
    };
    src.start(at);
  }

  /** Plays a sound for a moment in the village; `tier` is the village tier reached, for the tier-up sting. */
  play(event: SoundEvent, tier = 1, festivalId?: string): void {
    const ctx = this.ctx;
    if (!ctx || !this.audible('sfx')) return;
    const t = ctx.currentTime + 0.01;
    const bus = this.sfxBus!;
    const tone = (midi: number, at: number, dur: number, gain = 0.5) => this.pluck(midiToHz(midi), at, dur, gain, bus);
    /** A phrase on the fiddle, `spb` seconds to the beat. */
    const air = (notes: MelodyNote[], spb: number) => this.phrase(notes, spb, t);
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
        air([67, 71, 74, 79].map((midi, i) => ({ midi, beat: i, beats: i === 3 ? 4 : 1 })), 0.13);
        break;
      case 'familyLeft':
        air([69, 65, 62].map((midi, i) => ({ midi, beat: i, beats: i === 2 ? 1.4 : 1 })), 0.3);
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
          air(jingle, 0.24);
          [57, 64, 69].forEach((m) => tone(m, t, 1.4, 0.2));
          break;
        }
        air([64, 69, 73, 76, 73, 76, 81].map((midi, i) => ({ midi, beat: i, beats: i === 6 ? 5 : 1 })), 0.12);
        [57, 64, 69].forEach((m) => tone(m, t, 0.9, 0.2));
        break;
      }
      case 'carol':
        air(composeCarol(), 0.28);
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
        air(composeSting(tier), 0.3);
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

  /** Answers a click in the interface. */
  tap(sound: TapSound): void {
    if (!this.ctx || !this.audible('sfx')) return;
    this.playEffect(sound, TAP_GAIN[sound], TAP_STRAY, this.sfxBus!);
  }

  /** One moment of someone's work, as loud and as far to the side as it is `heard` from the camera. */
  work(sound: WorkSound, heard: Heard): void {
    // While the browser holds the audio (a phone call), blows would pile up and all sound at once after.
    if (this.ctx?.state !== 'running' || !this.audible('sfx')) return;
    const kind = isQuiet(sound) ? 'quiet' : 'loud';
    const places = kind === 'quiet' ? MAX_QUIET : MAX_BLOWS;
    if (this.blows[kind] >= (heard.gain < FAINT_BLOW ? places / 2 : places)) return;
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = heard.pan;
    pan.connect(this.sfxBus!);
    this.blows[kind]++;
    this.playEffect(sound, WORK_GAIN[sound] * heard.gain, WORK_STRAY, pan, () => {
      this.blows[kind]--;
      pan.disconnect();
    });
  }

  /**
   * How the village musician is `heard` from the camera (the loudest, when there are several), or null while none is.
   * Call every frame: the fiddle follows the camera, and falls silent with a pause. They play the tune the band is
   * playing, on the same beats, so the two never clash; with the music off they play the season's tune (or the
   * festival's) by themselves. A short line at a time, sitting out a bar now and then.
   */
  musician(heard: Heard | null): void {
    if (!this.ctx || (!heard && !this.musicianSeat)) return;
    this.seatMusician(heard);
    if (heard && this.ctx.state === 'running' && this.audible('sfx') && this.season) this.playNextLine();
  }

  private playNextLine(): void {
    const now = this.ctx!.currentTime;
    if (this.soloUntil > now + COME_IN) return;
    const withBand = this.audible('music');
    const from = Math.max(now, this.soloUntil - LOOSENESS);
    for (const { tune, start, end } of withBand ? this.playing : [this.musiciansTune(now)]) {
      const at = (beat: number) => start + secondsAt(tune, beat);
      const first = tune.melody.find((n) => at(n.beat) >= from);
      if (!first || at(first.beat) >= end) continue;
      const comeIn = at(first.beat);
      if (comeIn > now + COME_IN) return;
      const barEnd = (Math.floor(first.beat / tune.beatsPerBar) + 1) * tune.beatsPerBar;
      const bar = tune.melody.filter((n) => n.beat >= first.beat && n.beat < barEnd);
      const next = bar.find((n) => at(n.beat) - comeIn > LINE_SECONDS);
      // The first note cannot be slurred to one that was not played.
      const line = (next ? bar.slice(0, bar.indexOf(next)) : bar).map((n, i) => (i === 0 ? { ...n, slur: false } : n));
      const secondsOf = (beat: number) => Math.min(at(beat) - comeIn, LONGEST_LINE);
      this.playSolo(this.fiddleLine(line, secondsOf, 1 + Math.floor(Math.random() * 1000), DARK_RATE), comeIn + Math.random() * LOOSENESS);
      const sitsOut = !next && Math.random() < (withBand ? SIT_OUT.withBand : SIT_OUT.alone);
      this.soloUntil = at(next ? next.beat : barEnd + (sitsOut ? tune.beatsPerBar : 0));
      return;
    }
  }

  /** Moves the village musician to where they are heard from now. */
  private seatMusician(heard: Heard | null): void {
    const ctx = this.ctx!;
    const level = MUSICIAN_GAIN * (heard?.gain ?? 0);
    if (!this.musicianSeat) {
      const gain = ctx.createGain();
      const pan = ctx.createStereoPanner();
      gain.gain.value = level;
      pan.pan.value = heard!.pan;
      gain.connect(pan).connect(this.sfxBus!);
      this.musicianSeat = { gain, pan, level, side: heard!.pan };
      return;
    }
    const seat = this.musicianSeat;
    // An unchanged place adds no automation.
    if (level !== seat.level) seat.gain.gain.setTargetAtTime((seat.level = level), ctx.currentTime, SEAT_EASE);
    if (heard && heard.pan !== seat.side) seat.pan.pan.setTargetAtTime((seat.side = heard.pan), ctx.currentTime, SEAT_EASE);
  }

  /** The tune musicians keep to without the band: a new one when the last is done, or the season or festival changes. */
  private musiciansTune(now: number): Playing {
    const key = `${this.season}/${this.festival ?? ''}`;
    if (this.ownTune?.key !== key || now + COME_IN > this.ownTune.end) {
      const tune = composeTune(this.season!, this.tuneSeed++, this.festival);
      const start = Math.max(now, this.soloUntil);
      this.ownTune = { key, tune, start, end: start + secondsAt(tune, tune.bars * tune.beatsPerBar) };
    }
    return this.ownTune;
  }

  private playSolo(line: AudioBuffer, at: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = line;
    const gain = ctx.createGain();
    src.connect(gain).connect(this.musicianSeat!.gain);
    const solo = { src, gain };
    this.solos.add(solo);
    src.onended = () => {
      this.solos.delete(solo);
      gain.disconnect();
    };
    src.start(at);
  }

  /** The musician breaks off, as when the band strikes up a tune of its own. */
  private stopSolo(): void {
    const now = this.ctx!.currentTime;
    for (const { src, gain } of this.solos) {
      gain.gain.setTargetAtTime(0, now, FADE_SECONDS / 5);
      src.stop(now + FADE_SECONDS);
    }
    this.solos.clear();
    this.ownTune = null;
    this.soloUntil = now;
  }

  private playEffect(effect: Effect, level: number, stray: number, out: AudioNode, ended?: () => void): void {
    const ctx = this.ctx!;
    const strayed = () => 1 + (Math.random() * 2 - 1) * stray;
    const src = ctx.createBufferSource();
    src.buffer = this.nextTake(effect);
    src.playbackRate.value = strayed();
    const gain = ctx.createGain();
    gain.gain.value = level * strayed();
    src.connect(gain).connect(out);
    src.onended = () => {
      gain.disconnect();
      ended?.();
    };
    src.start(ctx.currentTime);
  }

  /** A take of an effect picked at random, but never the one just heard. Each is worked out the first time it is picked. */
  private nextTake(effect: Effect): AudioBuffer {
    const takes = this.effectTakes.get(effect) ?? { made: [], last: -1 };
    this.effectTakes.set(effect, takes);
    const step = 1 + Math.floor(Math.random() * (EFFECT_TAKES - 1));
    takes.last = takes.last < 0 ? Math.floor(Math.random() * EFFECT_TAKES) : (takes.last + step) % EFFECT_TAKES;
    return (takes.made[takes.last] ??= this.bufferOf(effectSamples(effect, BRIGHT_RATE, takes.last + 1), BRIGHT_RATE));
  }

  /** A soft plucked tone for the sound effects: sharp attack, fading tail. */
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

  /** A short fiddle phrase for a moment in the village, heard with the sound effects. */
  private phrase(notes: MelodyNote[], spb: number, at: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.fiddleLine(notes, (beat) => beat * spb, 1 + Math.floor(Math.random() * 1000));
    const gain = ctx.createGain();
    gain.gain.value = PHRASE_GAIN;
    src.connect(gain).connect(this.sfxBus!);
    src.start(at);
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
