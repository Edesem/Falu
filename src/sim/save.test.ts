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
    const loaded = deserialize(serialize(s));
    expect(loaded).toEqual(createInitialState(3));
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
