import { createFullVillage } from './state';
import { GameStore, shouldAutosave } from './store';

describe('GameStore clock', () => {
  it('advances one day every 60 seconds at normal speed', () => {
    const g = new GameStore(createFullVillage());
    g.setSpeed('normal');
    g.elapse(59_999);
    expect(g.state.day).toBe(0);
    g.elapse(1);
    expect(g.state.day).toBe(1);
  });

  it('runs 3× faster on fast', () => {
    const g = new GameStore(createFullVillage());
    g.setSpeed('fast');
    g.elapse(60_000);
    expect(g.state.day).toBe(3);
  });

  it('runs 10× faster on fastest, for waiting', () => {
    const g = new GameStore(createFullVillage());
    g.setSpeed('fastest');
    g.elapse(60_000);
    expect(g.state.day).toBe(10);
  });

  it('does not advance while paused', () => {
    const g = new GameStore(createFullVillage());
    g.setSpeed('paused');
    g.elapse(600_000);
    expect(g.state.day).toBe(0);
  });

  it('starts paused', () => {
    expect(new GameStore(createFullVillage()).speed).toBe('paused');
  });

  it('notifies subscribers when a command changes the state', () => {
    const g = new GameStore(createFullVillage());
    let calls = 0;
    g.subscribe(() => calls++);
    g.dispatch({ type: 'changeJobCount', job: 'fisher', delta: 1 });
    expect(calls).toBe(1);
    expect(g.version).toBe(1);
  });
});

describe('GameStore dayFraction', () => {
  it('reports how far through the current day the clock is', () => {
    const g = new GameStore(createFullVillage());
    g.setSpeed('normal');
    g.elapse(15_000);
    expect(g.dayFraction).toBeCloseTo(0.25);
  });
});

describe('GameStore dispatch', () => {
  it('returns why a command was refused', () => {
    const g = new GameStore(createFullVillage());
    expect(g.dispatch({ type: 'markPlot', x: 0, y: 0 })).toMatch(/street/);
  });
});

describe('GameStore season pause', () => {
  it('auto-pauses when a new season starts and does not run past it', () => {
    const g = new GameStore(createFullVillage());
    g.setSpeed('fast');
    g.elapse(60_000 * 20); // stops at market day (15) first
    g.setSpeed('fast');
    g.elapse(60_000 * 20); // would be 30+ days
    expect(g.state.day).toBe(30);
    expect(g.speed).toBe('paused');
    expect(g.state.summary).toBeDefined();
  });
});

describe('GameStore market pause', () => {
  it('auto-pauses when market day opens', () => {
    const g = new GameStore(createFullVillage());
    g.setSpeed('fast');
    g.elapse(60_000 * 6); // 18 days at fast
    expect(g.state.day).toBe(15);
    expect(g.speed).toBe('paused');
    expect(g.state.market?.open).toBe(true);
  });
});

describe('GameStore new game and load', () => {
  it('starts a new named game, paused', () => {
    const g = new GameStore(createFullVillage());
    g.setSpeed('fast');
    g.elapse(120_000);
    g.newGame('Kisfalu', 7);
    expect(g.state.day).toBe(0);
    expect(g.state.villageName).toBe('Kisfalu');
    expect(g.speed).toBe('paused');
  });

  it('saves to and loads from storage', () => {
    const storage = new Map<string, string>();
    const mem = { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v) };
    const g = new GameStore(createFullVillage());
    g.setSpeed('normal');
    g.elapse(180_000);
    g.save(mem);
    const h = new GameStore(createFullVillage());
    expect(h.load(mem)).toBe(true);
    expect(h.state.day).toBe(3);
  });

  it('load reports false when there is no save', () => {
    const mem = { getItem: () => null, setItem: () => {} };
    expect(new GameStore(createFullVillage()).load(mem)).toBe(false);
  });
});

describe('GameStore gameId', () => {
  it('changes when a new game starts or a save is loaded, so views can rebuild', () => {
    const g = new GameStore(createFullVillage());
    const id = g.gameId;
    g.newGame('A', 1);
    expect(g.gameId).not.toBe(id);
  });
});

describe('autosave', () => {
  it('saves once a day, so a 30-minute season is never lost, and not on every change', () => {
    const g = new GameStore(createFullVillage());
    expect(shouldAutosave(g.state, -1)).toBe(true);
    expect(shouldAutosave(g.state, g.state.day)).toBe(false);
    g.setSpeed('normal');
    g.elapse(60_000);
    expect(shouldAutosave(g.state, 0)).toBe(true);
  });
});
