import { generateCandidate, welcomeFamily } from './festival';
import { HUNGARIAN_STYLES, localStyle, neighbourStyle, styleOf } from './regionalStyles';
import { deserialize, serialize } from './save';
import { createFullVillage, createInitialState, type GameState, type Neighbour } from './state';
import { REGIONS } from './newGame';

const village = (location: string, seed = 1): GameState => {
  const s = createFullVillage(seed);
  s.location = location;
  return s;
};
const neighbour = (name: string): Neighbour => ({ name, culture: 'hungarian', specialty: 'food', personality: 'quiet', size: 'small', x: 0, y: 0, radius: 6, foundOn: 0 });

/** Candidates drawn one after another until `n` of them are Hungarian. */
function hungarians(s: GameState, n = 3) {
  const found = [];
  for (let i = 0; i < 200 && found.length < n; i++) {
    const c = generateCandidate(s)!;
    if (c.culture === 'hungarian') found.push(c);
  }
  return found;
}

describe('the style of the land', () => {
  it('follows where the village is settled', () => {
    for (let seed = 1; seed < 20; seed++) {
      expect(localStyle(village('Kalotaszeg', seed))).toBe('kalotaszeg');
      expect(localStyle(village('Székelyföld', seed))).toBe('szekely');
      expect(localStyle(village('Maros-Küküllő', seed))).toBe('marosKukullo');
      expect(['mezoseg', 'szek']).toContain(localStyle(village('Mezőség', seed)));
    }
    expect(new Set(Array.from({ length: 30 }, (_, seed) => localStyle(village('Mezőség', seed))))).toEqual(new Set(['mezoseg', 'szek']));
  });

  it('is known for every place a village can lie', () => {
    for (const location of REGIONS) expect(HUNGARIAN_STYLES).toContain(localStyle(village(location)));
  });

  it('follows the first land an old "Between A and B" label names', () => {
    for (let seed = 1; seed < 10; seed++) expect(localStyle(village('Between Székelyföld and Mezőség', seed))).toBe('szekely');
    expect(localStyle(village('Between Kalotaszeg and Szilágyság'))).toBe('kalotaszeg');
  });

  it('is what the families of an older save and the founders wear', () => {
    const s = deserialize(serialize(createInitialState(3, 'Falu', 'village')));
    for (const f of s.families) expect(styleOf(s, f)).toBe(f.culture === 'hungarian' ? localStyle(s) : undefined);
  });
});

describe('newcomers', () => {
  it('bring the style of the neighbouring village they come from', () => {
    const s = village('Székelyföld');
    s.neighbours = ['Nyírfalva', 'Almásháza', 'Bükkmező', 'Hárspatak', 'Csereháza', 'Somostelke'].map(neighbour);
    const drawn = hungarians(s, 4);
    for (const c of drawn) {
      const home = s.neighbours.find((n) => n.name === c.from)!;
      expect(c.style).toBe(neighbourStyle(s, home));
      expect(styleOf(s, welcomeFamily(s, c))).toBe(c.style);
    }
  });

  it('come with the local style when no Hungarian neighbour is known', () => {
    const s = village('Kalotaszeg');
    s.neighbours = [{ ...neighbour('Nyírfalva'), foundOn: undefined }];
    for (const c of hungarians(s)) expect(c).toMatchObject({ style: 'kalotaszeg', from: undefined });
  });

  it('of other peoples have no Hungarian style', () => {
    const s = village('Kalotaszeg');
    for (let i = 0; i < 30; i++) {
      const c = generateCandidate(s)!;
      if (c.culture !== 'hungarian') expect(c.style).toBeUndefined();
    }
  });

  it('from Székely neighbours are sometimes of Maros-Küküllő', () => {
    const s = village('Székelyföld');
    const names = Array.from({ length: 60 }, (_, i) => `Falva ${i}`);
    const styles = new Set(names.map((n) => neighbourStyle(s, neighbour(n))));
    expect(styles).toEqual(new Set(['szekely', 'marosKukullo']));
  });
});
