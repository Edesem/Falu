import { AudioEngine, loadAudioSettings, saveAudioSettings, type AudioSettings } from './engine';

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
    return { getChannelData: () => data };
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

  it('moves on at the end of the verse when the season or festival changes, and otherwise plays the song out', () => {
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
    for (const change of [(e: AudioEngine) => e.setSeason('spring'), (e: AudioEngine) => e.setFestival('stMartin')]) {
      expect(firstRest(change)).toBeGreaterThan(verse);
      expect(firstRest(change)).toBeLessThan(verse + 5);
    }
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
});
