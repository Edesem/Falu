import { applyCommand } from './commands';
import { deserialize, serialize } from './save';
import start from './start.json';
import { createInitialState, type GameState } from './state';
import { advanceDay } from './tick';

describe('save and load', () => {
  it('round-trips the whole game state through JSON', () => {
    const s = createInitialState(5);
    applyCommand(s, { type: 'markPlot', x: 26, y: 12 });
    for (let i = 0; i < 20; i++) advanceDay(s);
    const loaded = deserialize(serialize(s));
    expect(loaded).toEqual(s);
  });

  it('a loaded game carries on exactly like the original', () => {
    const a = createInitialState(9);
    for (let i = 0; i < 40; i++) advanceDay(a);
    const b = deserialize(serialize(a));
    for (let i = 0; i < 40; i++) {
      advanceDay(a);
      advanceDay(b);
    }
    expect(b).toEqual(a);
  });

  it('a save made before marriages existed loads with its couples married', () => {
    const s = createInitialState(3);
    for (const v of s.villagers) delete v.spouseId;
    const loaded = deserialize(JSON.stringify({ format: 'falu-save', version: 1, state: s }));
    expect(loaded).toEqual(createInitialState(3));
  });

  it('a current save where every marriage has ended stays that way on load', () => {
    const s = createInitialState(3);
    for (const v of s.villagers) delete v.spouseId;
    const loaded = deserialize(serialize(s));
    expect(loaded.villagers.some((v) => v.spouseId !== undefined)).toBe(false);
  });

  it('an old save only marries a woman to a man', () => {
    const s = createInitialState(3);
    for (const v of s.villagers) delete v.spouseId;
    const szanto = s.families.find((f) => f.surname === 'Szántó')!;
    s.villagers = s.villagers.filter((v) => v.familyId !== szanto.id || !['István', 'Márton'].includes(v.name));
    // Szántó is now Erzsébet and Anna, two women: nobody to marry.
    const loaded = deserialize(JSON.stringify({ format: 'falu-save', version: 1, state: s }));
    const erzsebet = loaded.villagers.find((v) => v.name === 'Erzsébet')!;
    expect(erzsebet.spouseId).toBeUndefined();
  });

  it('a save made before villages had names loads with the default name and a location', () => {
    const s = createInitialState(3) as Partial<GameState>;
    delete s.villageName;
    delete s.location;
    const loaded = deserialize(JSON.stringify({ format: 'falu-save', version: 1, state: s }));
    expect(loaded.villageName).toBe(start.defaultVillageName);
    expect(loaded.location).toMatch(/^Between .+ and .+$/);
  });

  it('rejects data that is not a Falu save', () => {
    expect(() => deserialize('{"hello":1}')).toThrow(/save/);
    expect(() => deserialize('not json')).toThrow();
  });
});

describe('old departures', () => {
  it('a version 1 save does not retell departures from long ago', () => {
    const s = createInitialState(3);
    const f = s.families[0];
    f.leftOnDay = 0;
    s.day = 400;
    const loaded = deserialize(JSON.stringify({ format: 'falu-save', version: 1, state: s }));
    expect(loaded.families[0].departureTold).toBe(true);
  });
});

describe('departures this season', () => {
  it('a version 1 save still tells a departure from earlier this season', () => {
    const s = createInitialState(3);
    s.day = 110;
    s.families[0].leftOnDay = 100;
    const loaded = deserialize(JSON.stringify({ format: 'falu-save', version: 1, state: s }));
    expect(loaded.families[0].departureTold).toBeUndefined();
  });
});
