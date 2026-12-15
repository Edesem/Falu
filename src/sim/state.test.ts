import { REGIONS } from './newGame';
import { clearNewGameCache, createFullVillage, createInitialState, layOutStartingVillage, ageGroupOf } from './state';

describe('initial state', () => {
  const state = createFullVillage();

  it('starts on day 0 (Year 1, Spring)', () => {
    expect(state.day).toBe(0);
  });

  it('starts with the four founding families', () => {
    expect(state.families.map((f) => f.surname)).toEqual(['Szántó', 'Ács', 'Pădurariu', 'Lakatos']);
  });

  it('has 14 people: 9 adults, 3 children, 2 elders', () => {
    const groups = state.villagers.map((v) => ageGroupOf(v));
    expect(groups).toHaveLength(14);
    expect(groups.filter((g) => g === 'adult')).toHaveLength(9);
    expect(groups.filter((g) => g === 'child')).toHaveLength(3);
    expect(groups.filter((g) => g === 'elder')).toHaveLength(2);
  });

  it('starts with the stores from the design', () => {
    expect(state.resources).toMatchObject({ food: 300, wood: 120, reed: 30, clay: 30, coins: 50, cloth: 0 });
  });

  it('gives every villager a family that exists', () => {
    const ids = new Set(state.families.map((f) => f.id));
    expect(state.villagers.every((v) => ids.has(v.familyId))).toBe(true);
  });

  it('gives each new game its own trade lists', () => {
    const other = createFullVillage();
    other.families[0].trade.push('builder');
    expect(createFullVillage().families[0].trade).not.toContain('builder');
  });
});

describe('ageGroupOf', () => {
  it('treats under 15 as child, 15–59 as adult, 60+ as elder', () => {
    expect(ageGroupOf({ age: 14 })).toBe('child');
    expect(ageGroupOf({ age: 15 })).toBe('adult');
    expect(ageGroupOf({ age: 60 })).toBe('elder');
  });
});

describe('village name and location', () => {
  it('uses the name you give it', () => {
    expect(createFullVillage(1, 'Fenyves').villageName).toBe('Fenyves');
  });

  it('is placed in one of the regions', () => {
    const s = createFullVillage(4);
    expect(REGIONS).toContain(s.location);
    expect(createFullVillage(4).location).toBe(s.location);
  });
});

describe('layOutStartingVillage', () => {
  it('throws when a house plot is refused instead of stacking houses on the last plot', () => {
    const s = createInitialState(3);
    s.map.paths = [];
    s.buildings = [];
    s.plots = [];
    s.nodes = [];
    const c = s.map.clearing!;
    // The first plot lies far from the street, so the map refuses it.
    const layout = { street: { y: c.y + 3, fromX: c.x + 1, toX: c.x + 4 }, firstPlotX: c.x + 30, fields: [], woodcutterHut: null };
    expect(() => layOutStartingVillage(s, layout)).toThrow(/Starting layout/);
    expect(s.buildings).toHaveLength(0);
  });
});

describe('new game cache', () => {
  it('gives back the same world as a fresh generation, for every kind and with options', () => {
    const args: Parameters<typeof createInitialState>[] = [[4], [4, 'Alma', 'village'], [5, 'Bükk', 'bare', { mapSize: 'medium', woods: 'thick', culture: 'saxon' }]];
    for (const a of args) {
      clearNewGameCache();
      const fresh = createInitialState(...a);
      const cached = createInitialState(...a);
      expect(cached).toEqual(fresh);
      expect(cached).not.toBe(fresh);
    }
  });

  it('hands out independent copies: changing one game never reaches the next one made from the same seed', () => {
    const a = createInitialState(6);
    const pristine = structuredClone(a);
    a.resources.wood = -999;
    a.villagers[0].name = 'Changed';
    a.nodes.length = 0;
    a.map.paths.push({ id: 99, points: [[1, 1], [2, 2]], width: 1 } as (typeof a.map.paths)[number]);
    a.explored.fill(1);
    expect(createInitialState(6)).toEqual(pristine);
  });

  it('keeps games with different arguments apart', () => {
    expect(createInitialState(7, 'One').villageName).toBe('One');
    expect(createInitialState(7, 'Two').villageName).toBe('Two');
    expect(createInitialState(7, 'One', 'bare', { cozy: true }).settings.cozy).toBe(true);
    expect(createInitialState(7, 'One').settings.cozy).toBe(false);
  });
});
