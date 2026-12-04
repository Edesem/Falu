import families from './families.json';
import { JOB_SPECS } from './jobs';
import start from './start.json';

describe('newcomer families', () => {
  const cultures = Object.keys(families.surnames) as (keyof typeof families.surnames)[];

  // A festival offers up to three families at once, and founders take a surname from their culture's list.
  it('every culture has at least four surnames to offer', () => {
    for (const c of cultures) expect(families.surnames[c].length, c).toBeGreaterThanOrEqual(4);
  });

  it('every trade is a real job', () => {
    for (const c of cultures) for (const f of families.surnames[c]) for (const t of f.trade) expect(JOB_SPECS[t as keyof typeof JOB_SPECS], `${f.surname}: ${t}`).toBeDefined();
  });

  it('no surname is listed twice', () => {
    const all = cultures.flatMap((c) => families.surnames[c].map((f) => f.surname));
    expect(new Set(all).size).toBe(all.length);
  });

  it('newcomer surnames do not collide with a founder from another culture', () => {
    for (const f of start.families) {
      const owners = cultures.filter((c) => families.surnames[c].some((x) => x.surname === f.surname));
      expect(owners.every((c) => c === f.culture), f.surname).toBe(true);
    }
  });
});
