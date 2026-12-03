import { createInitialState } from './state';
import { fullName, familyName } from './names';

describe('names', () => {
  const s = createInitialState();
  const byName = (n: string) => s.villagers.find((v) => v.name === n)!;

  it('Hungarian names put the surname first', () => {
    expect(fullName(s, byName('János'))).toBe('Ács János');
  });

  it('other cultures put the surname last', () => {
    expect(fullName(s, byName('Ion'))).toBe('Ion Pădurariu');
    expect(fullName(s, byName('Gyula'))).toBe('Gyula Lakatos');
  });

  it('refers to families as "the X family"', () => {
    expect(familyName(s.families[0])).toBe('the Szántó family');
  });
});
