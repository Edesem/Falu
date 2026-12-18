import { AudioEngine, loadAudioSettings, saveAudioSettings } from './engine';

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
  started: { kind: string; at: number; freq?: number; now?: number }[] = [];
  resume() { this.state = 'running'; return Promise.resolve(); }
  createGain() { return Object.assign(new FakeNode(), { gain: new FakeParam() }); }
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
  createBuffer(_c: number, length: number) {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  }
  createBufferSource() {
    return Object.assign(new FakeNode(), {
      buffer: null as unknown,
      playbackRate: new FakeParam(),
      start: (at = 0) => this.started.push({ kind: 'noise', at }),
      stop: () => {},
    });
  }
}

function memoryStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

function setup(settings = { music: true, sfx: true }) {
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
    const { engine, ctx } = setup({ music: false, sfx: false });
    engine.unlock();
    engine.play('built');
    expect(ctx().started).toHaveLength(0);
  });

  it('schedules the season’s tune ahead of time while music is on', () => {
    const { engine, ctx } = setup({ music: true, sfx: false });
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
    const { engine, ctx } = setup({ music: true, sfx: false });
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
    const { engine, ctx } = setup({ music: true, sfx: false });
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
    const { engine, ctx } = setup({ music: false, sfx: false });
    engine.unlock();
    engine.setSeason('spring');
    engine.pump();
    expect(ctx().started).toHaveLength(0);
    engine.setSettings({ music: true, sfx: false });
    engine.pump();
    expect(ctx().started.length).toBeGreaterThan(0);
  });
});

describe('ambient nature sounds', () => {
  it('starts the wind and grass beds as looping noise once pumped, with effects on', () => {
    const { engine, ctx } = setup({ music: false, sfx: true });
    engine.unlock();
    engine.setSeason('summer');
    engine.setTime(0.3);
    engine.pump();
    expect(ctx().started.filter((s) => s.kind === 'noise').length).toBeGreaterThanOrEqual(2);
  });

  it('is silent while effects are off, and starts when they are turned on', () => {
    const { engine, ctx } = setup({ music: false, sfx: false });
    engine.unlock();
    engine.setSeason('spring');
    engine.setTime(0.1);
    engine.pump();
    expect(ctx().started).toHaveLength(0);
    engine.setSettings({ music: false, sfx: true });
    engine.pump();
    expect(ctx().started.length).toBeGreaterThan(0);
  });

  it('chirps birds over a spring morning, but not at night', () => {
    const { engine, ctx } = setup({ music: false, sfx: true });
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
    const { engine, ctx } = setup({ music: false, sfx: true });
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
    const { engine, ctx } = setup({ music: false, sfx: true });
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
    expect(loadAudioSettings(storage)).toEqual({ music: true, sfx: true });
    saveAudioSettings({ music: false, sfx: true }, storage);
    expect(loadAudioSettings(storage)).toEqual({ music: false, sfx: true });
  });

  it('fall back to the defaults when storage cannot be read at all', () => {
    const blocked = { getItem: () => { throw new Error('denied'); }, setItem: () => {} };
    expect(loadAudioSettings(blocked)).toEqual({ music: true, sfx: true });
    expect(new AudioEngine(() => { throw new Error('no audio'); }).current).toEqual({ music: true, sfx: true });
  });

  it('fall back to the defaults when storage holds rubbish', () => {
    const storage = memoryStorage();
    storage.setItem('falu-audio', '{not json');
    expect(loadAudioSettings(storage)).toEqual({ music: true, sfx: true });
  });
});
