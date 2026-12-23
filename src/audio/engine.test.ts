import { AudioEngine, loadAudioSettings, saveAudioSettings, type AudioSettings } from './engine';
import { createRng } from '../sim/rng';
import { composeTune, secondsAt } from './music';

/** Records what the engine asks Web Audio to play. Only the calls the engine uses. */
class FakeParam {
  static targetCalls = 0;
  value = 0;
  setValueAtTime(v: number) { this.value = v; return this; }
  linearRampToValueAtTime(v: number) { this.value = v; return this; }
  exponentialRampToValueAtTime(v: number) { this.value = v; return this; }
  setTargetAtTime(v: number) { FakeParam.targetCalls++; this.value = v; return this; }
  cancelScheduledValues() { return this; }
}
class FakeNode {
  connect(n: unknown) { return n; }
  disconnect() {}
}
class FakeContext {
  currentTime = 0;
  state = 'suspended';
  destination = new FakeNode();
  sampleRate = 8000;
  started: { kind: string; at: number; freq?: number; now?: number; buffer?: unknown; rate?: number }[] = [];
  sources: { onended: unknown }[] = [];
  pans: { pan: FakeParam }[] = [];
  /** When buffers were told to stop. */
  stops: (number | undefined)[] = [];
  buffersMade = 0;
  resume() { this.state = 'running'; return Promise.resolve(); }
  gains: { gain: FakeParam }[] = [];
  createGain() {
    const node = Object.assign(new FakeNode(), { gain: new FakeParam() });
    this.gains.push(node);
    return node;
  }
  createBiquadFilter() {
    return Object.assign(new FakeNode(), { type: 'lowpass', frequency: new FakeParam(), Q: new FakeParam() });
  }
  createOscillator() {
    const osc = Object.assign(new FakeNode(), {
      type: 'sine',
      frequency: new FakeParam(),
      detune: new FakeParam(),
      start: (at = 0) => this.started.push({ kind: 'osc', at, freq: osc.frequency.value, now: this.currentTime }),
      stop: () => {},
    });
    return osc;
  }
  createConvolver() { return Object.assign(new FakeNode(), { buffer: null as unknown }); }
  createStereoPanner() {
    const node = Object.assign(new FakeNode(), { pan: new FakeParam() });
    this.pans.push(node);
    return node;
  }
  createBuffer(_c: number, length: number) {
    this.buffersMade++;
    const data = new Float32Array(length);
    return { length, getChannelData: () => data };
  }
  createBufferSource() {
    const src = Object.assign(new FakeNode(), {
      buffer: null as unknown,
      playbackRate: new FakeParam(),
      start: (at = 0) => this.started.push({ kind: 'noise', at, now: this.currentTime, buffer: src.buffer, rate: src.playbackRate.value }),
      stop: (at?: number) => void this.stops.push(at),
      onended: null as unknown,
    });
    this.sources.push(src);
    return src;
  }
}

function memoryStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

const settingsOf = (over: Partial<AudioSettings> = {}): AudioSettings => ({ on: true, music: 1, sfx: 1, ambience: 1, ...over });

function setup(settings = settingsOf()) {
  const contexts: FakeContext[] = [];
  const engine = new AudioEngine(() => {
    const c = new FakeContext();
    contexts.push(c);
    return c as unknown as AudioContext;
  }, settings);
  return { engine, contexts, ctx: () => contexts[0] };
}

describe('audio engine', () => {
  it('opens no audio context until the player first interacts', () => {
    const { engine, contexts } = setup();
    engine.play('built');
    expect(contexts).toHaveLength(0);
    engine.unlock();
    expect(contexts).toHaveLength(1);
    expect(contexts[0].state).toBe('running');
  });

  it('plays a sound effect once unlocked', () => {
    const { engine, ctx } = setup();
    engine.unlock();
    engine.play('built');
    expect(ctx().started.length).toBeGreaterThan(0);
  });

  it('every cue makes a sound', () => {
    const cues = ['placed', 'built', 'familyJoined', 'familyLeft', 'season', 'market', 'festival', 'carol', 'festivalCancelled', 'decision', 'event', 'refused'] as const;
    for (const cue of cues) {
      const { engine, ctx } = setup();
      engine.unlock();
      engine.play(cue);
      expect(ctx().started.length, cue).toBeGreaterThan(0);
    }
  });

  it('plays no effects while they are switched off', () => {
    const { engine, ctx } = setup(settingsOf({ music: 0, sfx: 0, ambience: 0 }));
    engine.unlock();
    engine.play('built');
    expect(ctx().started).toHaveLength(0);
  });

  it('schedules the season’s tune ahead of time while music is on', () => {
    const { engine, ctx } = setup(settingsOf({ music: 1, sfx: 0, ambience: 0 }));
    engine.unlock();
    engine.setSeason('summer');
    engine.pump();
    const first = ctx().started.length;
    expect(first).toBeGreaterThan(0);
    for (const s of ctx().started) expect(s.at).toBeLessThan(ctx().currentTime + 2);
    ctx().currentTime += 2;
    engine.pump();
    expect(ctx().started.length).toBeGreaterThan(first);
  });

  it('after a long stall (hidden tab) starts afresh instead of a burst of missed notes', () => {
    const { engine, ctx } = setup(settingsOf({ music: 1, sfx: 0, ambience: 0 }));
    engine.unlock();
    engine.setSeason('winter');
    engine.pump();
    ctx().currentTime = 30;
    const before = ctx().started.length;
    engine.pump();
    const late = ctx().started.slice(before);
    expect(late.length).toBeGreaterThan(0);
    // A fresh tune: only the first beat or so lands right now, not a pile-up of old notes.
    const now = late.filter((s) => s.at <= 30.01);
    expect(now.length).toBe(0);
  });

  it('keeps time when a background tab only lets it run once a second', () => {
    const { engine, ctx } = setup(settingsOf({ music: 1, sfx: 0, ambience: 0 }));
    engine.unlock();
    engine.setSeason('summer');
    for (let s = 0; s <= 10; s++) {
      ctx().currentTime = s;
      engine.pump();
    }
    const late = ctx().started.filter((n) => n.at < n.now! + 0.001 && n.now! > 0);
    expect(late).toEqual([]);
  });

  it('schedules nothing while music is off, and resumes when turned back on', () => {
    const { engine, ctx } = setup(settingsOf({ music: 0, sfx: 0, ambience: 0 }));
    engine.unlock();
    engine.setSeason('spring');
    engine.pump();
    expect(ctx().started).toHaveLength(0);
    engine.setSettings(settingsOf({ music: 1, sfx: 0, ambience: 0 }));
    engine.pump();
    expect(ctx().started.length).toBeGreaterThan(0);
  });
});

describe('the band', () => {
  it('plays every season with bowed and struck strings, never bare oscillators', () => {
    for (const season of ['spring', 'summer', 'autumn', 'winter'] as const) {
      const { engine, ctx } = setup(settingsOf({ sfx: 0, ambience: 0 }));
      engine.unlock();
      engine.setSeason(season);
      engine.pump();
      expect(ctx().started.length, season).toBeGreaterThan(0);
      expect(ctx().started.filter((s) => s.kind === 'osc'), season).toEqual([]);
    }
  });

  it('works notes out before they are due, so the game never waits for them', () => {
    const { engine, ctx } = setup(settingsOf({ sfx: 0, ambience: 0 }));
    engine.unlock();
    engine.setSeason('winter');
    engine.pump();
    const [made, started] = [ctx().buffersMade, ctx().started.length];
    for (let i = 0; i < 60; i++) engine.pump();
    expect(ctx().started.length).toBe(started);
    expect(ctx().buffersMade).toBeGreaterThan(made);
  });

  it('moves on at the end of the verse when the season changes, and otherwise plays the song out', () => {
    /** The first silence of more than two seconds between notes, within a verse and a half of a winter song. */
    const firstRest = (change: (e: AudioEngine) => void) => {
      const { engine, ctx } = setup(settingsOf({ sfx: 0, ambience: 0 }));
      engine.unlock();
      engine.setSeason('winter');
      engine.pump();
      change(engine);
      for (let t = 1; t <= 70; t++) {
        ctx().currentTime = t;
        engine.pump();
      }
      const times = ctx().started.map((n) => n.at).sort((x, y) => x - y);
      return times.find((t, i) => i > 0 && t - times[i - 1] > 2);
    };
    const verse = (12 * 4 * 60) / 63;
    expect(firstRest(() => {})).toBeUndefined();
    expect(firstRest((e) => e.setSeason('spring'))).toBeGreaterThan(verse);
    expect(firstRest((e) => e.setSeason('spring'))).toBeLessThan(verse + 5);
  });

  it.each([
    ['begins', undefined, 'midsummer'],
    ['is over', 'midsummer', undefined],
  ])('fades to the new tune at once when a festival %s', (_, from, to) => {
    const { engine, ctx } = setup(settingsOf({ sfx: 0, ambience: 0 }));
    engine.unlock();
    engine.setSeason('summer');
    engine.setFestival(from);
    engine.pump();
    const old = ctx().started.length;
    for (let t = 1; t <= 10; t++) {
      ctx().currentTime = t / 2;
      engine.pump();
    }
    expect(ctx().stops).toHaveLength(0);
    const playing = ctx().started.length;
    expect(playing).toBeGreaterThan(old);
    engine.setFestival(to);
    // What was sounding stops once the music has faded out.
    expect(ctx().stops).toHaveLength(playing);
    const stop = ctx().stops[0]!;
    expect(stop).toBeGreaterThan(5.2);
    expect(stop).toBeLessThan(6);
    engine.pump();
    ctx().currentTime = stop + 0.5;
    engine.pump();
    const fresh = ctx().started.slice(playing);
    expect(fresh.length).toBeGreaterThan(0);
    for (const n of fresh) expect(n.at).toBeGreaterThanOrEqual(stop);
  });

  it('keeps the music down for the fade, then brings it back', () => {
    const { engine, ctx } = setup(settingsOf({ sfx: 0, ambience: 0 }));
    engine.unlock();
    engine.setSeason('summer');
    engine.pump();
    const targets: [number, number][] = [];
    for (const g of ctx().gains) {
      g.gain.setTargetAtTime = function (v: number, at = 0) {
        targets.push([v, at]);
        return this;
      };
    }
    engine.setFestival('midsummer');
    expect(targets).toHaveLength(2);
    expect(targets[0]).toEqual([0, 0]);
    expect(targets[1][0]).toBeGreaterThan(0);
    expect(targets[1][1]).toBeGreaterThan(0.2);
  });

  it('stops the old phrase when music is switched off, so it cannot overlap the next tune', () => {
    const { engine, ctx } = setup(settingsOf({ sfx: 0, ambience: 0 }));
    engine.unlock();
    engine.setSeason('winter');
    engine.pump();
    const playing = ctx().started.length;
    engine.setSettings(settingsOf({ music: 0, sfx: 0, ambience: 0 }));
    expect(ctx().stops).toHaveLength(playing);
    // After the fade, not on the spot, or the cut would click.
    for (const at of ctx().stops) expect(at).toBeGreaterThan(ctx().currentTime + 0.2);
  });
});

describe('ambient nature sounds', () => {
  it('starts the wind and grass beds as looping noise once pumped, with effects on', () => {
    const { engine, ctx } = setup(settingsOf({ music: 0, sfx: 1, ambience: 1 }));
    engine.unlock();
    engine.setSeason('summer');
    engine.setTime(0.3);
    engine.pump();
    expect(ctx().started.filter((s) => s.kind === 'noise').length).toBeGreaterThanOrEqual(2);
  });

  it('is silent while effects are off, and starts when they are turned on', () => {
    const { engine, ctx } = setup(settingsOf({ music: 0, sfx: 0, ambience: 0 }));
    engine.unlock();
    engine.setSeason('spring');
    engine.setTime(0.1);
    engine.pump();
    expect(ctx().started).toHaveLength(0);
    engine.setSettings(settingsOf({ music: 0, sfx: 1, ambience: 1 }));
    engine.pump();
    expect(ctx().started.length).toBeGreaterThan(0);
  });

  it('chirps birds over a spring morning, but not at night', () => {
    const { engine, ctx } = setup(settingsOf({ music: 0, sfx: 1, ambience: 1 }));
    engine.unlock();
    engine.setSeason('spring');
    engine.setTime(0.1);
    engine.pump();
    const oscillators = () => ctx().started.filter((s) => s.kind === 'osc').length;
    for (let s = 1; s <= 30; s++) {
      ctx().currentTime = s;
      engine.pump();
    }
    expect(oscillators()).toBeGreaterThan(3);
    const before = oscillators();
    engine.setTime(0.95);
    for (let s = 31; s <= 90; s++) {
      ctx().currentTime = s;
      engine.pump();
    }
    expect(oscillators()).toBe(before);
  });

  it('does not pile up gain automation while nothing changes', () => {
    const { engine, ctx } = setup(settingsOf({ music: 0, sfx: 1, ambience: 1 }));
    engine.unlock();
    engine.setSeason('summer');
    engine.setTime(0.3);
    engine.pump();
    const before = FakeParam.targetCalls;
    for (let i = 1; i <= 200; i++) {
      ctx().currentTime = i * 0.2;
      engine.setTime(0.3);
      engine.setSeason('summer');
      engine.pump();
    }
    expect(FakeParam.targetCalls).toBe(before);
  });

  it('stays quiet while the audio context is suspended', () => {
    const { engine, ctx } = setup(settingsOf({ music: 0, sfx: 1, ambience: 1 }));
    engine.unlock();
    ctx().state = 'suspended';
    engine.setSeason('spring');
    engine.setTime(0.1);
    engine.pump();
    expect(ctx().started).toHaveLength(0);
  });

  it('does not start beds until the player has interacted', () => {
    const { engine, contexts } = setup();
    engine.setSeason('spring');
    engine.setTime(0.1);
    engine.pump();
    expect(contexts).toHaveLength(0);
  });
});

describe('audio settings', () => {
  it('default to both on and survive a reload', () => {
    const storage = memoryStorage();
    expect(loadAudioSettings(storage)).toEqual(settingsOf({ music: 1, sfx: 1, ambience: 1 }));
    saveAudioSettings(settingsOf({ music: 0, sfx: 1, ambience: 1 }), storage);
    expect(loadAudioSettings(storage)).toEqual(settingsOf({ music: 0, sfx: 1, ambience: 1 }));
  });

  it('fall back to the defaults when storage cannot be read at all', () => {
    const blocked = { getItem: () => { throw new Error('denied'); }, setItem: () => {} };
    expect(loadAudioSettings(blocked)).toEqual(settingsOf({ music: 1, sfx: 1, ambience: 1 }));
    expect(new AudioEngine(() => { throw new Error('no audio'); }).current).toEqual(settingsOf({ music: 1, sfx: 1, ambience: 1 }));
  });

  it('fall back to the defaults when storage holds rubbish', () => {
    const storage = memoryStorage();
    storage.setItem('falu-audio', '{not json');
    expect(loadAudioSettings(storage)).toEqual(settingsOf({ music: 1, sfx: 1, ambience: 1 }));
  });
});

describe('volume settings', () => {
  const store = (value: unknown) => ({ getItem: () => JSON.stringify(value), setItem: () => {} });

  it('carries over the old music and sound switches', () => {
    expect(loadAudioSettings(store({ music: false, sfx: true }))).toEqual(settingsOf({ music: 0 }));
    expect(loadAudioSettings(store({ music: true, sfx: false }))).toEqual(settingsOf({ sfx: 0, ambience: 0 }));
  });

  it('keeps saved volumes in range and ignores nonsense', () => {
    expect(loadAudioSettings(store({ on: false, music: 4, sfx: -1, ambience: 'loud' }))).toEqual({ on: false, music: 1, sfx: 0, ambience: 1 });
  });

  /** The four buses in the order the engine makes them: master, music, effects, ambience. */
  const levels = (ctx: FakeContext) => ctx.gains.slice(0, 4).map((g) => g.gain.value);

  it('scales each bus by its own slider, on a curve that suits the ear', () => {
    const full = setup();
    full.engine.unlock();
    const half = setup(settingsOf({ music: 0.5 }));
    half.engine.unlock();
    const [, music, sfx, ambience] = levels(full.ctx());
    expect(levels(half.ctx())).toEqual([1, music * 0.25, sfx, ambience]);
    half.engine.setSettings(settingsOf({ sfx: 0.5, ambience: 0 }));
    expect(levels(half.ctx())).toEqual([1, music, sfx * 0.25, 0]);
  });

  it('the master switch silences everything and keeps the volumes', () => {
    const { engine, ctx } = setup();
    engine.unlock();
    engine.setSeason('spring');
    engine.setSettings(settingsOf({ on: false }));
    expect(levels(ctx())[0]).toBe(0);
    engine.play('built');
    engine.pump();
    expect(ctx().started).toHaveLength(0);
    expect(engine.current.music).toBe(1);
    engine.setSettings(settingsOf());
    expect(levels(ctx())[0]).toBe(1);
  });

  it('plays nature without effects, and effects without nature', () => {
    const nature = setup(settingsOf({ music: 0, sfx: 0 }));
    nature.engine.unlock();
    nature.engine.setSeason('spring');
    nature.engine.play('built');
    expect(nature.ctx().started).toHaveLength(0);
    nature.engine.pump();
    expect(nature.ctx().started.length).toBeGreaterThan(0);

    const effects = setup(settingsOf({ music: 0, ambience: 0 }));
    effects.engine.unlock();
    effects.engine.setSeason('spring');
    effects.engine.pump();
    expect(effects.ctx().started).toHaveLength(0);
    effects.engine.play('built');
    expect(effects.ctx().started.length).toBeGreaterThan(0);
  });
});

describe('clicks and work', () => {
  const ready = (settings?: AudioSettings) => {
    const { engine, ctx } = setup(settings);
    engine.unlock();
    return { engine, ctx: ctx() };
  };
  const end = (ctx: FakeContext) => ctx.sources.splice(0).forEach((s) => (s.onended as () => void)());

  it('makes no sound before the audio is awake, nor with the effects off', () => {
    const { engine, contexts } = setup();
    engine.tap('menu');
    engine.work('chop', { gain: 1, pan: 0 });
    expect(contexts).toHaveLength(0);
    const quiet = ready(settingsOf({ sfx: 0 }));
    quiet.engine.tap('menu');
    quiet.engine.work('chop', { gain: 1, pan: 0 });
    expect(quiet.ctx.started).toHaveLength(0);
  });

  it('never plays the same take twice running, and varies its pitch', () => {
    const { engine, ctx } = ready();
    for (let i = 0; i < 40; i++) {
      engine.work('chop', { gain: 1, pan: 0 });
      end(ctx);
    }
    expect(ctx.started).toHaveLength(40);
    for (let i = 1; i < 40; i++) expect(ctx.started[i].buffer).not.toBe(ctx.started[i - 1].buffer);
    expect(new Set(ctx.started.map((s) => s.buffer)).size).toBeGreaterThan(3);
    expect(new Set(ctx.started.map((s) => s.rate)).size).toBeGreaterThan(20);
  });

  it('plays work softer and to the side as it is heard', () => {
    const { engine, ctx } = ready();
    const level = (gain: number) => {
      const before = ctx.gains.length;
      engine.work('mine', { gain, pan: 0.4 });
      return ctx.gains[before].gain.value;
    };
    const loud = level(1);
    expect(level(0.2)).toBeLessThan(loud * 0.5);
    expect(ctx.pans.at(-1)!.pan.value).toBeCloseTo(0.4);
  });

  it('keeps a busy village from piling up, but always answers a click', () => {
    const { engine, ctx } = ready();
    for (let i = 0; i < 50; i++) engine.work('build', { gain: 1, pan: 0 });
    const busy = ctx.started.length;
    expect(busy).toBeGreaterThan(3);
    expect(busy).toBeLessThan(13);
    engine.tap('pick');
    expect(ctx.started).toHaveLength(busy + 1);
    end(ctx);
    engine.work('build', { gain: 1, pan: 0 });
    expect(ctx.started).toHaveLength(busy + 2);
  });

  it('drops blows struck while the browser holds the audio, rather than playing them all at once after', () => {
    const { engine, ctx } = ready();
    ctx.state = 'suspended';
    engine.work('chop', { gain: 1, pan: 0 });
    expect(ctx.started).toHaveLength(0);
  });

  it('keeps room for a blow close by among many faint ones', () => {
    const { engine, ctx } = ready();
    for (let i = 0; i < 50; i++) engine.work('chop', { gain: 0.05, pan: 0 });
    const faint = ctx.started.length;
    engine.work('chop', { gain: 1, pan: 0 });
    expect(ctx.started).toHaveLength(faint + 1);
  });

  it('quiet work never takes the place of an axe or a hammer', () => {
    const { engine, ctx } = ready();
    for (let i = 0; i < 50; i++) for (const w of ['hoe', 'spin', 'grind'] as const) engine.work(w, { gain: 1, pan: 0 });
    const quiet = ctx.started.length;
    expect(quiet).toBeGreaterThan(1);
    expect(quiet).toBeLessThan(9);
    for (let i = 0; i < 50; i++) engine.work('chop', { gain: 1, pan: 0 });
    expect(ctx.started.length - quiet).toBe(8);
    end(ctx);
    engine.work('hoe', { gain: 1, pan: 0 });
    expect(ctx.started).toHaveLength(quiet + 9);
  });
});

describe('the village musician', () => {
  const heard = { gain: 1, pan: 0.3 };
  // When a musician sits out is up to chance: the same chance every time here.
  beforeEach(() => void vi.spyOn(Math, 'random').mockImplementation(createRng(5)));
  afterEach(() => void vi.restoreAllMocks());

  /** Lets time pass with a musician in hearing (or not), and says when each line of theirs began and ended. */
  const listen = (engine: AudioEngine, ctx: FakeContext, seconds: number, playing = true) => {
    const lines: { at: number; end: number }[] = [];
    for (let t = 0; t < seconds; t += 0.1) {
      ctx.currentTime += 0.1;
      engine.pump();
      const before = ctx.started.length;
      engine.musician(playing ? heard : null);
      for (const s of ctx.started.slice(before)) lines.push({ at: s.at, end: s.at + (s.buffer as { length: number }).length / 16000 });
    }
    return lines;
  };
  const awake = (settings: AudioSettings, festival?: string) => {
    const { engine, ctx } = setup(settings);
    engine.unlock();
    engine.setSeason('summer');
    engine.setFestival(festival);
    engine.pump();
    return { engine, ctx: ctx() };
  };
  const alone = settingsOf({ music: 0, ambience: 0 });

  it.each([undefined, 'midsummer'])('plays the band’s own tune along with it, beat for beat (festival: %s)', (festival) => {
    const { engine, ctx } = awake(settingsOf({ ambience: 0 }), festival);
    const tune = composeTune('summer', 1, festival);
    const beats = tune.melody.map((n) => 0.1 + secondsAt(tune, n.beat));
    const lines = listen(engine, ctx, 20);
    expect(lines.length).toBeGreaterThan(3);
    for (const l of lines) expect(Math.min(...beats.map((b) => Math.abs(b - l.at)))).toBeLessThan(0.03);
  });

  it('plays the season’s tune alone, a line at a time and with rests, when the music is turned off', () => {
    const { engine, ctx } = awake(alone);
    const lines = listen(engine, ctx, 60);
    for (let i = 1; i < lines.length; i++) expect(lines[i].at).toBeGreaterThanOrEqual(lines[i - 1].end - 0.2);
    const rests = lines.slice(1).filter((l, i) => l.at > lines[i].end + 0.5).length;
    expect(lines.length).toBeGreaterThan(10);
    expect(rests).toBeGreaterThan(2);
  });

  it('works out only a short line at a time, even of the slow winter songs, so the picture never waits for it', () => {
    const { engine, ctx } = awake(alone);
    engine.setSeason('winter');
    const lines = listen(engine, ctx, 60);
    expect(lines.length).toBeGreaterThan(20);
    for (const l of lines) expect(l.end - l.at).toBeLessThan(1.4);
  });

  it('grows softer and moves aside as the camera leaves, and stops at once when no one is heard', () => {
    const { engine, ctx } = awake(alone);
    const before = ctx.gains.length;
    engine.musician(heard);
    const [seat] = ctx.gains.slice(before), pan = ctx.pans.at(-1)!.pan;
    const loud = seat.gain.value;
    expect(loud).toBeGreaterThan(0);
    expect(pan.value).toBeCloseTo(0.3);
    engine.musician({ gain: 0.2, pan: -0.5 });
    expect(seat.gain.value).toBeCloseTo(loud * 0.2);
    expect(pan.value).toBeCloseTo(-0.5);
    engine.musician(null);
    expect(seat.gain.value).toBe(0);
    expect(listen(engine, ctx, 10, false)).toHaveLength(0);
  });

  it('breaks off when the band strikes up again, the line sounding and the one to come', () => {
    const { engine, ctx } = awake(alone);
    // Until the next line is set while the last still sounds.
    let lines: { at: number; end: number }[] = [];
    while (lines.length < 2 || lines.at(-1)!.at > lines.at(-2)!.end) lines = [...lines, ...listen(engine, ctx, 0.05)];
    expect(ctx.currentTime).toBeLessThan(lines.at(-2)!.end);
    expect(ctx.stops).toHaveLength(0);
    engine.setSettings(settingsOf({ ambience: 0 }));
    expect(ctx.stops.length).toBe(lines.length);
  });

  it('is silent with the effects off, or while the browser holds the audio', () => {
    const off = awake(settingsOf({ sfx: 0, music: 0, ambience: 0 }));
    expect(listen(off.engine, off.ctx, 10)).toHaveLength(0);
    const held = awake(alone);
    held.ctx.state = 'suspended';
    held.engine.musician(heard);
    expect(held.ctx.started).toHaveLength(0);
  });

  it('waits for the band’s next tune in the rest between two', () => {
    const { engine, ctx } = awake(settingsOf({ ambience: 0 }));
    const tune = composeTune('summer', 1);
    const over = 0.1 + secondsAt(tune, tune.bars * tune.beatsPerBar);
    listen(engine, ctx, over - 3, false);
    const next = 0.1 + secondsAt(tune, (tune.bars + 1) * tune.beatsPerBar);
    const lines = listen(engine, ctx, 8);
    for (const l of lines) expect((l.at < over - 0.05 && l.end < over + 0.3) || l.at >= next - 0.03).toBe(true);
    expect(lines.some((l) => l.at >= next - 0.03)).toBe(true);
  });
});
