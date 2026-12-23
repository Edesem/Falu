import { applyCommand } from './commands';
import { advanceDay } from './tick';
import { createInitialState, type GameState } from './state';
import { serialize, deserialize } from './save';
import { TIERS, tierSummary } from './progression';
import { startSeason } from './seasons';
import { GameStore } from './store';

/** A village that meets the requirements of every tier up to `top`. */
function grown(top: number): GameState {
  const s = createInitialState(1);
  s.renown = 0;
  s.progression = { tier: 0, taken: [], toldTier: 0 };
  const house = s.buildings.find((b) => b.kind === 'house')!;
  const fam = s.families[0];
  for (let t = 1; t <= top; t++) {
    const r = TIERS[t].requirements;
    while (s.families.filter((f) => f.leftOnDay === undefined).length < (r.families ?? 0)) s.families.push({ ...fam, id: s.nextId++ });
    while (s.buildings.filter((b) => b.kind === 'house' && b.done).length < (r.houses ?? 0)) s.buildings.push({ ...house, id: s.nextId++ });
    for (const [kind, n] of Object.entries(r.buildings ?? {})) {
      while (s.buildings.filter((b) => b.kind === kind && b.done).length < n) s.buildings.push({ ...house, id: s.nextId++, kind: kind as typeof house.kind });
    }
    s.festival.held = Math.max(s.festival.held ?? 0, r.festivals ?? 0);
  }
  return s;
}

describe('tier-up moment', () => {
  it('queues every tier a single day reaches, so none goes uncelebrated', () => {
    const s = grown(2);
    advanceDay(s);
    expect(s.progression.tier).toBe(2);
    expect(s.progression.promoted).toEqual([1, 2]);
    applyCommand(s, { type: 'dismissPromotion' });
    expect(s.progression.promoted).toEqual([2]);
    applyCommand(s, { type: 'dismissPromotion' });
    expect(s.progression.promoted).toBeUndefined();
  });

  it('is shown once: a dismissed promotion does not come back after save and load', () => {
    const s = grown(1);
    advanceDay(s);
    expect(deserialize(serialize(s)).progression.promoted).toEqual([1]);
    applyCommand(s, { type: 'dismissPromotion' });
    expect(deserialize(serialize(s)).progression.promoted).toBeUndefined();
    advanceDay(s);
    expect(s.progression.promoted).toBeUndefined();
  });

  it('reads a save that held a single promoted tier as a queue of one', () => {
    const s = grown(1);
    advanceDay(s);
    (s.progression as { promoted?: unknown }).promoted = 1;
    expect(deserialize(serialize(s)).progression.promoted).toEqual([1]);
  });

  it('a save from before the summary line tells a tier still waiting for its card', () => {
    const s = grown(1);
    advanceDay(s);
    s.progression.toldTier = undefined;
    expect(deserialize(serialize(s)).progression.toldTier).toBe(0);
  });

  it('tells the season summary about a new tier once', () => {
    const s = grown(1);
    advanceDay(s);
    startSeason(s);
    expect(s.summary?.tier).toMatch(/village \(falu\)/);
    startSeason(s);
    expect(s.summary?.tier).toBeUndefined();
  });

  it('says nothing in the summary when the village only started at its tier', () => {
    const s = grown(0);
    startSeason(s);
    expect(s.summary?.tier).toBeUndefined();
  });

  it('names every tier gained since the last summary, in order', () => {
    const s = grown(3);
    s.villageName = 'Újfalu';
    s.progression.tier = 3;
    startSeason(s);
    expect(s.summary?.tier).toBe('Újfalu has grown into a village (falu), then a large village (nagyfalu), then a market town (mezőváros).');
  });

  it('building the summary line does not mark the tier as told', () => {
    const s = grown(0);
    s.progression.tier = 1;
    tierSummary(s);
    expect(tierSummary(s)).not.toBeNull();
  });

  it('the chronicle calls the village by its own name', () => {
    const s = grown(1);
    s.villageName = 'Újfalu';
    advanceDay(s);
    expect(s.log.some((l) => l.text.startsWith('Újfalu grew from Homestead'))).toBe(true);
  });

  it('drops promoted tiers that do not exist from a loaded save', () => {
    const s = grown(1);
    advanceDay(s);
    s.progression.promoted = [9, 1, -1, 0, 1.5];
    expect(deserialize(serialize(s)).progression.promoted).toEqual([1]);
    s.progression.promoted = [9];
    expect(deserialize(serialize(s)).progression.promoted).toBeUndefined();
  });

  it('a tier set by the dev menu is still told in the next summary', () => {
    const store = new GameStore(grown(0));
    store.setTier(2);
    startSeason(store.state);
    expect(store.state.summary?.tier).toMatch(/large village/);
  });

  it('a tier lowered by the dev menu is told again when the village regains it', () => {
    const store = new GameStore(grown(0));
    store.setTier(2);
    startSeason(store.state);
    store.setTier(0);
    store.setTier(1);
    startSeason(store.state);
    expect(store.state.summary?.tier).toMatch(/village \(falu\)/);
  });

  it('a tier lowered by the dev menu does not pay its Renown a second time', () => {
    const store = new GameStore(grown(1));
    advanceDay(store.state);
    expect(store.state.progression.tier).toBe(1);
    store.setTier(0);
    const before = store.state.renown;
    advanceDay(store.state);
    expect(store.state.progression.tier).toBe(1);
    expect(store.state.renown - before).toBeLessThan(TIERS[1].reward);
  });

  it('a tier set up and down by the dev menu without being earned still pays once earned', () => {
    const store = new GameStore(grown(1));
    store.setTier(1);
    store.setTier(0);
    const before = store.state.renown;
    advanceDay(store.state);
    expect(store.state.renown - before).toBeGreaterThanOrEqual(TIERS[1].reward);
  });

  it('every tier names the look of its village sign', () => {
    for (const t of TIERS) expect(['board', 'carved', 'painted', 'market']).toContain(t.sign);
  });

  it('the dev setTier clears a queued promotion', () => {
    const store = new GameStore();
    store.state.progression.promoted = [1];
    store.setTier(0);
    expect(store.state.progression.promoted).toBeUndefined();
  });
});
