import families from './families.json';
import { JOB_SPECS } from './jobs';

describe('newcomer families', () => {
  const cultures = Object.keys(families.surnames) as (keyof typeof families.surnames)[];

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
});
