import { deserialize, serialize } from './save';
import { holdFestival } from './festival';
import { createInitialState } from './state';
import type { GameState } from './state';
import data from './progression.json';
import { addBuilding } from './building';
import { BUILDING_KINDS } from './map';
import { deedProgress, nodeState, tierGoal, tierProgress, tierRequirements, tierSummary, validateProgression, NODES, TIERS, type ProgressionData } from './progression';

const clone = (): ProgressionData => JSON.parse(JSON.stringify(data));

function fresh(): GameState {
  const s = createInitialState(1);
  s.gathered = {};
  s.built = {};
  s.progression = { tier: 0, taken: [] };
  return s;
}

describe('progression data', () => {
  it('passes validation', () => {
    expect(validateProgression(data as ProgressionData, BUILDING_KINDS)).toEqual([]);
  });

  it('catches a typo in a branch, tier, prerequisite, granted building or duplicate id', () => {
    const bad = (edit: (d: ProgressionData) => void) => {
      const d = clone();
      edit(d);
      return validateProgression(d, BUILDING_KINDS);
    };
    expect(bad((d) => (d.nodes[0].branch = 'forrest')).join()).toMatch(/woodcutterHut.*branch/);
    expect(bad((d) => (d.nodes[0].tier = 9)).join()).toMatch(/woodcutterHut.*tier/);
    expect(bad((d) => (d.nodes[0].prerequisites = ['quary'])).join()).toMatch(/woodcutterHut.*prerequisite/);
    expect(bad((d) => (d.nodes[0].grants = [{ kind: 'building', building: 'woodcutterhut' as 'quarry' }])).join()).toMatch(/woodcutterHut.*building/);
    expect(bad((d) => (d.nodes[1].id = 'woodcutterHut')).join()).toMatch(/duplicate/);
    expect(bad((d) => (d.nodes[0].prerequisites = ['woodcutterHut'])).join()).toMatch(/woodcutterHut.*itself/);
    expect(bad((d) => (d.tiers[1].requirements.buildings = { gren: 1 } as never)).join()).toMatch(/village.*building/);
  });

  it('catches a Renown cost that is fractional or negative', () => {
    for (const cost of [1.5, -1]) {
      const d = clone();
      d.nodes[0].renownCost = cost;
      expect(validateProgression(d, BUILDING_KINDS).join()).toMatch(/woodcutterHut.*whole number/);
    }
  });

  it('catches an unknown sign look on a tier', () => {
    const d = clone();
    d.tiers[1].sign = 'carvd' as never;
    expect(validateProgression(d, BUILDING_KINDS).join()).toMatch(/village.*sign/);
  });

  it('catches a node with no deed that is not a placeholder', () => {
    const d = clone();
    d.nodes[0].deed = {};
    expect(validateProgression(d, BUILDING_KINDS).join()).toMatch(/woodcutterHut.*deed/);
  });

  it('keeps every old unlock reachable with the same deed', () => {
    const old = [
      { building: 'woodcutterHut', gathered: { wood: 50 } },
      { building: 'quarry', gathered: { stone: 30 } },
      { building: 'gatherersHut', gathered: { food: 40 } },
      { building: 'street', built: { house: 1 } },
      { building: 'storehouse', built: { house: 1 } },
    ] as { building: string; gathered?: object; built?: object }[];
    for (const rule of old) {
      const grant = NODES.find((n) => n.grants.some((g) => g.kind === 'building' && g.building === rule.building));
      expect(grant, rule.building).toBeDefined();
      expect(grant!.deed.gathered, rule.building).toEqual(rule.gathered);
      expect(grant!.deed.built, rule.building).toEqual(rule.built);
    }
  });

  it('has four tiers starting with the homestead', () => {
    expect(TIERS.map((t) => t.id)).toEqual(['homestead', 'village', 'largeVillage', 'marketTown']);
  });
});

describe('nodeState', () => {
  it('starts a new game at the homestead with nothing taken', () => {
    expect(createInitialState(1).progression).toEqual({ tier: 0, taken: [], toldTier: 0 });
  });

  it('is hidden until the village reaches the tier', () => {
    const s = fresh();
    expect(nodeState(s, 'spinningHouse')).toBe('hidden');
    s.progression.tier = 1;
    expect(nodeState(s, 'spinningHouse')).toBe('locked');
  });

  it('is locked until the deed is done, then available, then taken', () => {
    const s = fresh();
    expect(nodeState(s, 'woodcutterHut')).toBe('locked');
    s.gathered.wood = 49;
    expect(nodeState(s, 'woodcutterHut')).toBe('locked');
    s.gathered.wood = 50;
    expect(nodeState(s, 'woodcutterHut')).toBe('available');
    s.progression.taken.push('woodcutterHut');
    expect(nodeState(s, 'woodcutterHut')).toBe('taken');
  });

  it('counts built houses for a build deed', () => {
    const s = fresh();
    expect(nodeState(s, 'streets')).toBe('locked');
    s.built.house = 1;
    expect(nodeState(s, 'streets')).toBe('available');
    s.progression.tier = 1; // the fonó asks for three new houses, and sits in the Village tier
    s.built.house = 2;
    expect(nodeState(s, 'spinningHouse')).toBe('locked');
    s.built.house = 3;
    expect(nodeState(s, 'spinningHouse')).toBe('available');
  });

  it('stays locked while a prerequisite is not taken, even when the deed is done', () => {
    const s = fresh();
    s.built.house = 1;
    const storehouse = NODES.find((n) => n.id === 'storehouse')!;
    storehouse.prerequisites = ['streets'];
    try {
      expect(nodeState(s, 'storehouse')).toBe('locked');
      s.progression.taken.push('streets');
      expect(nodeState(s, 'storehouse')).toBe('available');
    } finally {
      storehouse.prerequisites = [];
    }
  });

  it('keeps a node taken once the tier is behind it, and never reverts', () => {
    const s = fresh();
    s.progression.taken.push('woodcutterHut');
    s.gathered.wood = 0;
    expect(nodeState(s, 'woodcutterHut')).toBe('taken');
  });

  it('keeps a placeholder (later) node locked even with its prerequisites taken', () => {
    const s = fresh();
    s.progression.tier = 1;
    s.progression.taken.push('green', 'woodcutterHut');
    expect(nodeState(s, 'well')).toBe('locked');
    expect(nodeState(s, 'sawpit')).toBe('locked');
  });

  it('throws for an unknown node', () => {
    expect(() => nodeState(fresh(), 'nope')).toThrow(/nope/);
  });
});

describe('deedProgress', () => {
  it('reports hand work with the verb and the count', () => {
    const s = fresh();
    s.gathered.wood = 32;
    expect(deedProgress(s, 'woodcutterHut')).toEqual([{ text: 'Chop 50 wood', have: 32, need: 50 }]);
  });

  it('caps build progress at the need and is empty for a placeholder', () => {
    const s = fresh();
    s.built.house = 5;
    expect(deedProgress(s, 'spinningHouse')).toEqual([{ text: 'Build 3 new houses', have: 3, need: 3 }]);
    expect(deedProgress(s, 'well')).toEqual([]);
  });
});

describe('fancier decorations', () => {
  const village = () => {
    const s = fresh();
    s.progression.tier = TIERS.length - 1;
    s.buildings = s.buildings.filter((b) => b.kind !== 'house');
    s.built = { green: 1 };
    return s;
  };
  const house = (s: GameState, n: number) => {
    for (let i = 0; i < n; i++) addBuilding(s, 'house', { x: 10 + i * 6, y: 40, rot: 0 }, { done: true });
  };

  it('bench, flower bed and fence still ask only for a green', () => {
    for (const id of ['bench', 'flowerBed', 'fence']) expect(nodeState(village(), id)).toBe('available');
  });

  it('the wayside cross asks for five houses or a church', () => {
    const s = village();
    house(s, 4);
    expect(nodeState(s, 'waysideCross')).toBe('locked');
    expect(deedProgress(s, 'waysideCross')).toEqual([{ text: 'Have 5 houses or a church', have: 4, need: 5 }]);
    house(s, 1);
    expect(nodeState(s, 'waysideCross')).toBe('available');
    const t = village();
    addBuilding(t, 'reformedChurch', { x: 40, y: 40, rot: 0 }, { done: true });
    expect(nodeState(t, 'waysideCross')).toBe('available');
    expect(deedProgress(t, 'waysideCross')).toEqual([{ text: 'Have 5 houses or a church', have: 1, need: 1 }]);
  });

  it('a church or house still going up does not count', () => {
    const s = village();
    house(s, 4);
    addBuilding(s, 'house', { x: 50, y: 40, rot: 0 }, { done: false });
    addBuilding(s, 'reformedChurch', { x: 40, y: 60, rot: 0 }, { done: false });
    expect(nodeState(s, 'waysideCross')).toBe('locked');
  });

  it('the notice board asks for a storehouse', () => {
    const s = village();
    expect(nodeState(s, 'noticeBoard')).toBe('locked');
    s.built.storehouse = 1;
    expect(nodeState(s, 'noticeBoard')).toBe('available');
  });

  it('the maypole asks for a festival held', () => {
    const s = village();
    expect(deedProgress(s, 'maypole')).toEqual([{ text: 'Hold a festival', have: 0, need: 1 }]);
    s.festival.held = 3;
    expect(deedProgress(s, 'maypole')).toEqual([{ text: 'Hold a festival', have: 1, need: 1 }]);
    expect(nodeState(s, 'maypole')).toBe('available');
  });
});

describe('tierProgress', () => {
  it('lists the next tier’s requirements with how far the village has got', () => {
    const s = fresh();
    const p = tierProgress(s);
    expect(p.current.id).toBe('homestead');
    expect(p.next?.id).toBe('village');
    expect(p.requirements.map((r) => [r.text, r.have, r.need])).toEqual([
      ['2 families', 1, 2],
      ['3 houses', 1, 3],
      ['A village green', 0, 1],
    ]);
    expect(p.met).toBe(false);
  });

  it('is met when every requirement holds together', () => {
    const s = createInitialState(1);
    s.progression = { tier: 0, taken: [] };
    s.families.push({ ...s.families[0], id: 9999 });
    const house = s.buildings.find((b) => b.kind === 'house')!;
    for (let i = 0; i < 2; i++) s.buildings.push({ ...house, id: 8000 + i });
    s.buildings.push({ ...house, id: 8100, kind: 'green' });
    expect(tierProgress(s).met).toBe(true);
  });

  it('counts only finished buildings', () => {
    const s = createInitialState(1);
    s.progression = { tier: 0, taken: [] };
    const house = s.buildings.find((b) => b.kind === 'house')!;
    s.buildings.push({ ...house, id: 8100, kind: 'green', done: false });
    expect(tierProgress(s).requirements.find((r) => r.text === 'A village green')!.have).toBe(0);
  });

  it('counts festivals held from the festival record', () => {
    const s = fresh();
    s.progression.tier = 1;
    s.festival.held = 1;
    expect(tierProgress(s).requirements.find((r) => /festival/.test(r.text))!.have).toBe(1);
  });

  it('has no next tier at the top', () => {
    const s = fresh();
    s.progression.tier = TIERS.length - 1;
    const p = tierProgress(s);
    expect(p.next).toBeUndefined();
    expect(p.requirements).toEqual([]);
    expect(p.met).toBe(false);
  });
});

describe('progression in saves and festivals', () => {
  it('round-trips through a save, and an older save gets the homestead', () => {
    const s = createInitialState(1);
    s.progression = { tier: 1, taken: ['green'] };
    expect(deserialize(serialize(s)).progression).toEqual({ tier: 1, taken: ['green'], toldTier: 1 });
    const old = JSON.parse(serialize(s));
    delete old.state.progression;
    old.state.unlocked = []; // a save from before the tree
    const loaded = deserialize(JSON.stringify(old)).progression;
    expect(loaded.tier).toBe(0);
    expect(loaded.taken).toContain('green'); // never locked before, so open now
    expect(loaded.taken).not.toContain('quarry'); // was locked and not yet learned
  });

  it('counts the festivals an older save already held, and only active families', () => {
    const s = createInitialState(1);
    s.festival.last = { day: 5, score: 3 };
    delete s.festival.held;
    expect(deserialize(serialize(s)).festival.held).toBe(1);
    s.progression = { tier: 0, taken: [] };
    s.families.push({ ...s.families[0], id: 9999, leftOnDay: 3 });
    expect(tierProgress(s).requirements[0]).toMatchObject({ have: 1, need: 2 });
  });

  it('counts a held harvest festival, and not a missed one', () => {
    const s = createInitialState(1);
    s.festival.feast = 0;
    holdFestival(s);
    expect(s.festival.held ?? 0).toBe(0);
    const house = s.buildings.find((b) => b.kind === 'house')!;
    s.buildings.push({ ...house, id: 8100, kind: 'green', done: true });
    s.villagers[0].job = 'musician';
    s.resources.food = 100;
    s.festival.feast = 10;
    holdFestival(s);
    expect(s.festival.held).toBe(1);
  });
});

describe('tierRequirements and tierGoal', () => {
  it('lists the requirements of any tier, not only the next', () => {
    const s = fresh();
    const far = tierRequirements(s, 3);
    expect(far.map((r) => r.text)).toContain('10 families');
    expect(far.every((r) => r.need > 0)).toBe(true);
  });

  it('has no goal while the next tier is far, and one once enough is met', () => {
    const s = fresh();
    s.families = s.families.slice(0, 1);
    s.buildings = s.buildings.filter((b) => b.kind !== 'house' && b.kind !== 'green');
    expect(tierGoal(s)).toBeNull();
    const need = TIERS[1].requirements;
    const have = s.buildings;
    for (let i = 0; i < (need.houses ?? 0); i++) have.push({ id: 900 + i, kind: 'house', done: true } as never);
    have.push({ id: 990, kind: 'green', done: true } as never);
    const goal = tierGoal(s);
    expect(goal).not.toBeNull();
    expect(goal!.text).toMatch(/village/);
    expect(goal!.need).toBeGreaterThan(0);
  });

  it('weighs each requirement equally, whatever its size', () => {
    const s = fresh();
    s.families = s.families.slice(0, 1);
    s.buildings = s.buildings.filter((b) => b.kind !== 'house' && b.kind !== 'green');
    // Village needs 2 families, 3 houses and a green: 1/2 families, 3/3 houses, 0 green is 1.5 of 3 = 0.5 < 0.6 ...
    for (let i = 0; i < 3; i++) s.buildings.push({ id: 900 + i, kind: 'house', done: true } as never);
    expect(tierGoal(s)).toBeNull();
    // ... and a green makes 2.5 of 3.
    s.buildings.push({ id: 990, kind: 'green', done: true } as never);
    expect(tierGoal(s)).not.toBeNull();
  });

  it('has no goal when every requirement of the next tier is met', () => {
    const s = fresh();
    for (let i = 0; i < 3; i++) s.buildings.push({ id: 900 + i, kind: 'house', done: true } as never);
    s.buildings.push({ id: 990, kind: 'green', done: true } as never);
    while (s.families.length < TIERS[1].requirements.families!) s.families.push({ ...s.families[0], id: 700 + s.families.length });
    expect(tierProgress(s).met).toBe(true);
    expect(tierGoal(s)).toBeNull();
  });

  it('rejects a bad tierCloseFraction', () => {
    const d = clone();
    d.tierCloseFraction = 1.5;
    expect(validateProgression(d, BUILDING_KINDS).join()).toMatch(/tierCloseFraction/);
  });

  it('has no goal at the top tier or once the requirements are all met', () => {
    const s = fresh();
    s.progression.tier = TIERS.length - 1;
    expect(tierGoal(s)).toBeNull();
  });
});

describe('the season summary line about a new tier', () => {
  it('calls the village by its own name', () => {
    const s = fresh();
    s.villageName = 'Kisfalu';
    s.progression = { tier: 1, taken: [], toldTier: 0 };
    expect(tierSummary(s)).toBe('Kisfalu is now a village (falu).');
  });
});
