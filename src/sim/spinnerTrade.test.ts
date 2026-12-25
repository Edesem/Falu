import balance from './balance.json';
import { addBuilding } from './building';
import { isInFamilyTrade, joinFamilyTrade } from './jobs';
import { createFullVillage } from './state';
import { welcomeFamily } from './festival';
import { familyMood } from './winter';
import { JOB_LABELS, TRADE_LABELS } from '../ui/labels';
import type { Job } from './state';

const NO_TRADE_WORK = 'no work in their trade';
const WINTER = 3 * balance.daysPerSeason;

/** The full village with one family made spinners, all of them on `job`. */
function spinnerFamily(job: Job, day: number) {
  const s = createFullVillage();
  s.day = day;
  addBuilding(s, 'spinningHouse', { x: 18, y: 14, rot: 0 }, { done: true });
  const f = s.families.find((x) => x.surname === 'Szántó')!;
  f.trade = ['spinner'];
  const members = s.villagers.filter((v) => v.familyId === f.id);
  for (const v of members) v.job = job;
  return { s, f, adult: members.find((v) => v.age >= balance.work.minWorkingAge)! };
}

describe('a spinner family', () => {
  it('counts wool spinning as its trade', () => {
    const { s, f, adult } = spinnerFamily('woolSpinner', WINTER);
    expect(familyMood(s, f).reasons).not.toContain(NO_TRADE_WORK);
    expect(isInFamilyTrade(s, adult)).toBe(true);
  });

  it('inherits its know-how for wool spinning too', () => {
    const { s, f, adult } = spinnerFamily('idle', WINTER);
    f.tradeSkill = 0.2;
    joinFamilyTrade(s, adult);
    expect(adult.skills.woolSpinner).toBe(0.2);
  });

  it('does not worry about flax spinning outside winter', () => {
    const { s, f } = spinnerFamily('woodcutter', balance.daysPerSeason);
    expect(familyMood(s, f).reasons).not.toContain(NO_TRADE_WORK);
  });

  it('worries in winter when nobody spins', () => {
    const { s, f } = spinnerFamily('woodcutter', WINTER);
    expect(familyMood(s, f).reasons).toContain(NO_TRADE_WORK);
  });
});

it('a farmer family does not worry about having no fields to work in winter', () => {
  const s = createFullVillage();
  s.day = WINTER;
  const f = s.families.find((x) => x.surname === 'Szántó')!;
  for (const v of s.villagers) if (v.familyId === f.id) v.job = 'idle';
  expect(familyMood(s, f).reasons).not.toContain(NO_TRADE_WORK);
});

it('calls the winter cloth job a flax spinner', () => {
  expect(JOB_LABELS.spinner).toBe('Flax spinner');
});

it('still calls a family’s trade spinning, flax or wool', () => {
  expect(TRADE_LABELS.spinner).toBe('Spinner');
});

it('a spinner family that settles brings its wool spinning know-how', () => {
  const s = createFullVillage();
  const f = welcomeFamily(s, { surname: 'Takács', culture: 'hungarian', trade: ['spinner'], color: '#000000', tradeSkill: 0.15, members: [{ name: 'Anna', age: 30, sex: 'f' }] });
  expect(s.villagers.find((v) => v.familyId === f.id)!.skills.woolSpinner).toBe(0.15);
});
