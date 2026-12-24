import balance from './balance.json';
import { beautyOf } from './beauty';
import { YEAR_DAYS } from './calendar';
import { judgePrize, neighbourBeauty } from './prize';
import { startSeason } from './seasons';
import { advanceDay } from './tick';
import { deserialize, serialize } from './save';
import { createOpenFullVillage as createFullVillage } from './testing/openMap';
import { wornOn } from './upkeep';

const P = balance.prize;
const autumn = (year: number) => (year - 1) * YEAR_DAYS + 2 * balance.daysPerSeason;

function setup(year = 2) {
  const s = createFullVillage(1, 'T');
  s.day = autumn(year);
  return s;
}

describe('the prettiest village prize', () => {
  it('gives every neighbour its own beauty: bigger and prouder ones more, a little more each year, the same every time', () => {
    const s = setup();
    const base = { ...s.neighbours[0], personality: 'quiet' as const, size: 'small' as const };
    s.neighbours = [base, { ...base, size: 'large' }, { ...base, personality: 'proud' }];
    const [small, large, proud] = [0, 1, 2].map((i) => neighbourBeauty(s, i, 2));
    expect(large).toBeGreaterThan(small);
    expect(proud).toBe(small + P.personality.proud); // the same spot, so the same luck
    expect(neighbourBeauty(s, 0, 12)).toBeGreaterThan(small);
    expect(neighbourBeauty(s, 0, 2)).toBe(small);
    expect(neighbourBeauty(s, 0, 200)).toBeLessThanOrEqual(P.sizeBeauty.small + P.growthCap + P.spread);
  });

  it('goes to your village when it is the prettiest, with Renown and a chronicle line', () => {
    const s = setup();
    s.neighbours = s.neighbours.map((n) => ({ ...n, size: 'small' as const, personality: 'quiet' as const }));
    for (const b of s.buildings) if (b.kind === 'house') b.repairedOn = s.day;
    for (let i = 0; i < 20; i++) s.buildings.push({ ...s.buildings.find((b) => b.kind === 'reformedChurch') ?? s.buildings[0], id: 5000 + i, kind: 'house', done: true, repairedOn: s.day, tower: { progress: 1, builtOn: 0 } });
    const renown = s.renown;
    const line = judgePrize(s)!;
    expect(line).toMatch(/your village/i);
    expect(s.renown).toBe(renown + P.renown);
    expect(s.prize!.standings[0]).toEqual({ name: 'T', score: beautyOf(s), you: true });
    expect(s.log.some((e) => e.chronicle && /prettiest/.test(e.text))).toBe(true);
  });

  it('goes to a neighbour when theirs is lovelier, and says where you came', () => {
    const s = setup();
    for (const b of s.buildings) if (b.kind === 'house') b.repairedOn = s.day - 10_000;
    expect(wornOn(s.buildings.find((b) => b.kind === 'house')!)).toBeLessThan(s.day);
    const renown = s.renown;
    const line = judgePrize(s)!;
    const best = s.prize!.standings[0];
    expect(best.you).toBeUndefined();
    expect(line).toContain(best.name);
    expect(line).toMatch(/your village came (1st|2nd|3rd|\d+th) of \d/i);
    expect(s.renown).toBe(renown);
    expect(s.prize!.standings.map((r) => r.score)).toEqual(s.prize!.standings.map((r) => r.score).sort((a, b) => b - a));
  });

  it('lower-cases the article of an old save’s neighbour in the middle of the sentence (#963)', () => {
    const s = setup();
    for (const b of s.buildings) if (b.kind === 'house') b.repairedOn = s.day - 10_000;
    for (const n of s.neighbours) n.name = 'The Saxon market town';
    expect(judgePrize(s)).toContain('goes to the Saxon market town (');
  });

  it('judges only the neighbours you have found, and nobody when you know none', () => {
    const s = setup();
    s.neighbours.forEach((n, i) => i && delete n.foundOn);
    judgePrize(s);
    expect(s.prize!.standings).toHaveLength(2);
    delete s.neighbours[0].foundOn;
    delete s.prize;
    expect(judgePrize(s)).toBeUndefined();
    expect(s.prize).toBeUndefined();
  });

  it('counts a neighbour first seen on the last day of summer', () => {
    const s = setup(2);
    s.day -= 1;
    s.explored.fill(1);
    s.neighbours.forEach((n, i) => Object.assign(n, { x: 10 + i * 8, y: 10, foundOn: undefined })); // the test village keeps them off the map
    advanceDay(s);
    expect(s.prize?.standings).toHaveLength(s.neighbours.length + 1);
  });

  it('is judged each autumn from the second year, and told on the season card', () => {
    const early = setup(1);
    startSeason(early);
    expect(early.prize).toBeUndefined();
    const s = setup(2);
    startSeason(s);
    expect(s.prize!.year).toBe(2);
    expect(s.summary!.prize).toMatch(/prettiest/);
    const spring = setup(3);
    spring.day = 2 * YEAR_DAYS;
    startSeason(spring);
    expect(spring.prize).toBeUndefined();
    expect(deserialize(serialize(s)).prize).toEqual(s.prize);
  });
});
