import { createFullVillage, createInitialState, layOutStartingVillage, ageGroupOf } from './state';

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

  it('is placed at a generated spot between two neighbouring regions', () => {
    const s = createFullVillage(4);
    expect(s.location).toMatch(/^Between \S+ and \S+$/);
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
