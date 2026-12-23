import balance from './balance.json';
import { createInitialState, type GameState } from './state';
import { NODES, TIERS, learnNode, nodeGranting, takePresent, settleTier } from './progression';
import { isUnlocked, lockProblem } from './unlocks';
import { placeBuilding } from './building';
import { deserialize, serialize } from './save';
import { LEGACY_GATED } from './legacy';
import fixture from './fixtures/save-v8-unlocks.json';
import { activeFamilies } from './state';
import type { BuildingKind } from './map';

/** Every building that can be reached through the tree. */
const GATED = NODES.filter((n) => !n.later).flatMap((n) => n.grants.filter((g) => g.kind === 'building').map((g) => (g as { building: BuildingKind | 'street' }).building));

function fresh(): GameState {
  const s = createInitialState(1);
  s.gathered = {};
  s.built = {};
  s.renown = 0;
  s.progression = { tier: 0, taken: [] };
  return s;
}

describe('the tree gates the buildings', () => {
  it('no longer keeps an unlock list in the balance data', () => {
    expect('unlocks' in balance).toBe(false);
  });

  it('reaches every building that used to be locked, and the new nodes, through nodes', () => {
    for (const b of ['woodcutterHut', 'quarry', 'gatherersHut', 'street', 'storehouse', 'reedBed', 'clayPit', 'green', 'spinningHouse'] as const) {
      expect(GATED, b).toContain(b);
      expect(nodeGranting(b), b).toBeDefined();
    }
    expect(nodeGranting('house')).toBeUndefined();
    expect(isUnlocked(fresh(), 'house')).toBe(true);
    expect(isUnlocked(fresh(), 'field')).toBe(true);
  });

  it('opens a building once its node is taken, not when the deed is done', () => {
    const s = fresh();
    s.gathered = { wood: 50 };
    s.renown = 5;
    expect(isUnlocked(s, 'woodcutterHut')).toBe(false);
    expect(lockProblem(s, 'woodcutterHut')).toMatch(/Know-how/);
    expect(learnNode(s, 'woodcutterHut')).toBeNull();
    expect(isUnlocked(s, 'woodcutterHut')).toBe(true);
    expect(lockProblem(s, 'woodcutterHut')).toBeNull();
  });

  it('tells what the deed is while it is still to do', () => {
    const s = fresh();
    expect(placeBuilding(s, 'quarry', 5, 5, 0)).toBe('The stone quarry is locked: gather 30 stone by hand to learn it');
    expect(lockProblem(s, 'street')).toMatch(/Paths are locked/);
  });

  it('takes the nodes of the buildings that already stand, free', () => {
    const s = fresh();
    s.buildings.push({ id: 900, kind: 'spinningHouse', x: 1, y: 1, rot: 0, w: 1, h: 1, progress: 1, required: 1, done: true });
    takePresent(s);
    expect(s.progression.taken).toContain('spinningHouse');
    expect(s.renown).toBe(0);
    settleTier(s);
    expect(s.progression.tier).toBe(0); // one family and one house do not make a village
  });
});

describe('a save with a tree but no unlock list (#493)', () => {
  it('takes the nodes of the buildings that stand, so none of them is locked', () => {
    const s = fresh();
    s.buildings.push({ id: 900, kind: 'clayPit', x: 1, y: 1, rot: 0, w: 1, h: 1, progress: 1, required: 1, done: true });
    const loaded = deserialize(serialize(s));
    expect(isUnlocked(loaded, 'clayPit')).toBe(true);
    expect(isUnlocked(loaded, 'green')).toBe(false); // nothing else is given away
    expect(loaded.renown).toBe(s.renown);
  });
});

describe('the buildings an old save could have locked (#494)', () => {
  it('each still has a node that grants it', () => {
    for (const b of LEGACY_GATED) expect(nodeGranting(b), b).toBeDefined();
  });
});

describe('migrating an old save into the tree', () => {
  const load = () => deserialize(JSON.stringify(fixture));

  it('has no unlock list afterwards', () => {
    expect('unlocked' in load()).toBe(false);
  });

  it('keeps the buildable set the save had: the unlocked ones, and every kind that was never locked', () => {
    const s = load();
    const had = new Set<string>([...(fixture.state.unlocked as string[]), ...GATED.filter((b) => !LEGACY_GATED.includes(b as never))]);
    for (const b of new Set(GATED)) expect(isUnlocked(s, b), b).toBe(had.has(b));
    // The fixture has chopped wood but has not learned the quarry.
    expect(isUnlocked(s, 'woodcutterHut')).toBe(true);
    expect(isUnlocked(s, 'quarry')).toBe(false);
  });

  it('grants the tier the village already meets, without a Renown reward', () => {
    const s = load();
    expect(activeFamilies(s).length).toBeGreaterThanOrEqual(2);
    expect(TIERS[s.progression.tier].id).toBe('village');
    expect(s.renown).toBe(fixture.state.renown ?? balance.renown.legacyGrant);
  });

  it('round-trips through a new save', () => {
    const s = load();
    const back = deserialize(serialize(s));
    expect(back.progression).toEqual(s.progression);
  });
});
