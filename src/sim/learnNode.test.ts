import { applyCommand } from './commands';
import { advanceDay, dailyDelta } from './tick';
import { createInitialState, type GameState } from './state';
import { GameStore } from './store';
import { spoilFood } from './winter';
import { NODES, TIERS } from './progression';
import { isUnlocked } from './unlocks';

function fresh(): GameState {
  const s = createInitialState(1);
  s.gathered = {};
  s.built = {};
  s.renown = 0;
  s.progression = { tier: 0, taken: [] };
  return s;
}
const learn = (s: GameState, id: string) => applyCommand(s, { type: 'learnNode', id });

describe('learnNode', () => {
  it('refuses an unknown node, a hidden one and a placeholder', () => {
    const s = fresh();
    expect(learn(s, 'nope')).toMatch(/Nothing/);
    const hidden = NODES.find((n) => n.tier > 0)!;
    expect(learn(s, hidden.id)).toMatch(/not ready/);
    expect(learn(s, 'kitchenGarden')).toMatch(/not possible/);
  });

  it('refuses until the deed is done, then until there is Renown', () => {
    const s = fresh();
    expect(learn(s, 'woodcutterHut')).toMatch(/50.*first/i);
    s.gathered = { wood: 50 };
    expect(learn(s, 'woodcutterHut')).toBe('Needs 2 Renown');
    s.renown = 2;
    expect(learn(s, 'woodcutterHut')).toBeNull();
  });

  it('refuses a node whose prerequisite is not taken', () => {
    const s = fresh();
    s.progression.tier = TIERS.length - 1;
    s.gathered = { wood: 999 };
    s.renown = 99;
    const n = NODES.find((x) => x.id === 'woodcutterHut')!;
    n.prerequisites = ['quarry']; // no shipped node has one yet
    try {
      expect(learn(s, 'woodcutterHut')).toBe('Learn Stone quarry first');
    } finally {
      n.prerequisites = [];
    }
  });

  it('spends Renown, records the node, unlocks its building and writes the chronicle', () => {
    const s = fresh();
    s.gathered = { wood: 50 };
    s.renown = 5;
    expect(learn(s, 'woodcutterHut')).toBeNull();
    expect(s.renown).toBe(3);
    expect(s.progression.taken).toContain('woodcutterHut');
    expect(isUnlocked(s, 'woodcutterHut')).toBe(true);
    expect(s.log.some((l) => l.chronicle && /Woodcutter/.test(l.text))).toBe(true);
    expect(learn(s, 'woodcutterHut')).toMatch(/already/);
  });

  it('takes a free node with no Renown', () => {
    const s = fresh();
    s.built = { house: 1 };
    expect(learn(s, 'streets')).toBeNull();
    expect(isUnlocked(s, 'street')).toBe(true);
  });
});

describe('tier promotion', () => {
  it('does nothing while requirements are unmet', () => {
    const s = fresh();
    advanceDay(s);
    expect(s.progression.tier).toBe(0);
  });

  it('promotes, grants Renown, chronicles and leaves a notice when requirements are met', () => {
    const s = fresh();
    const before = s.renown;
    // Meet the village tier by dev means: houses, families, green.
    s.families.push({ ...s.families[0], id: 99 });
    const req = TIERS[1].requirements;
    while (s.buildings.filter((b) => b.kind === 'house' && b.done).length < (req.houses ?? 0))
      s.buildings.push({ ...s.buildings.find((b) => b.kind === 'house')!, id: s.nextId++ });
    s.buildings.push({ ...s.buildings.find((b) => b.kind === 'house')!, id: s.nextId++, kind: 'green' });
    advanceDay(s);
    expect(s.progression.tier).toBe(1);
    {
      expect(s.renown).toBeGreaterThanOrEqual(before + TIERS[1].reward);
      expect(s.progression.promoted).toEqual([1]);
      expect(s.log.some((l) => l.chronicle && /Village/.test(l.text))).toBe(true);
      applyCommand(s, { type: 'dismissPromotion' });
      expect(s.progression.promoted).toBeUndefined();
    }
  });
});

describe('rule modifiers', () => {
  it('a taken spoilage node reduces spoilage in spoilFood and dailyDelta', () => {
    const a = fresh();
    const b = fresh();
    b.progression.taken = ['dryingRack'];
    a.resources.food = b.resources.food = 100;
    const lossA = spoilFood(a);
    const lossB = spoilFood(b);
    expect(lossB).toBeLessThan(lossA);
    const fresh1 = fresh();
    const fresh2 = fresh();
    fresh2.progression.taken = ['dryingRack'];
    fresh1.resources.food = fresh2.resources.food = 500;
    expect(dailyDelta(fresh2).food).toBeGreaterThan(dailyDelta(fresh1).food);
  });
});

describe('ruleModifier', () => {
  it('ignores a taken id that is no longer in the data', () => {
    const s = fresh();
    s.progression.taken = ['removedNode'];
    expect(() => spoilFood(s)).not.toThrow();
  });
});

describe('dev tools', () => {
  it('learnAll takes every takeable node up to a tier and setTier sets it', () => {
    const store = new GameStore(createInitialState(1));
    store.learnAll(0);
    expect(store.state.progression.taken).toContain('woodcutterHut');
    expect(store.state.progression.taken).not.toContain('kitchenGarden');
    store.setTier(1);
    expect(store.state.progression.tier).toBe(1);
  });

  it('learnAll takes nothing above the tier the village is at', () => {
    const store = new GameStore(createInitialState(1));
    store.learnAll(TIERS.length - 1);
    const above = NODES.filter((n) => n.tier > 0).map((n) => n.id);
    expect(store.state.progression.taken.filter((id) => above.includes(id))).toEqual([]);
  });
});
