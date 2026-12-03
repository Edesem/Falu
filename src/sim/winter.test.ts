import { dailyHeatingNeed } from './winter';
import { workerOutputMultiplier } from './jobs';
import { createInitialState, type GameState } from './state';
import { advanceDay, dailyDelta } from './tick';

const WINTER = 90;

function inWinter(): GameState {
  const s = createInitialState();
  s.day = WINTER;
  return s;
}

const fam = (s: GameState, surname: string) => s.families.find((f) => f.surname === surname)!;
const person = (s: GameState, name: string) => s.villagers.find((v) => v.name === name)!;

describe('heating', () => {
  it('every lived-in house burns 2 wood a day in winter, 0.5 in other seasons', () => {
    const s = createInitialState();
    expect(dailyHeatingNeed(s)).toBeCloseTo(2);
    s.day = WINTER;
    expect(dailyHeatingNeed(s)).toBeCloseTo(8);
  });

  it('is part of the daily wood change in the top bar', () => {
    const s = inWinter();
    for (const v of s.villagers) v.job = 'idle';
    expect(dailyDelta(s).wood).toBeCloseTo(-8);
  });

  it('the daily food change in the top bar matches what a day really does', () => {
    const s = inWinter();
    const forecast = dailyDelta(s).food;
    const before = s.resources.food;
    advanceDay(s);
    expect(s.resources.food - before).toBeCloseTo(forecast, 6);
  });

  it('burns wood from the stores each day', () => {
    const s = inWinter();
    for (const v of s.villagers) v.job = 'idle';
    advanceDay(s);
    expect(s.resources.wood).toBeCloseTo(112);
  });
});

describe('cold and hunger', () => {
  it('when wood runs out, some houses go cold', () => {
    const s = inWinter();
    for (const v of s.villagers) v.job = 'idle';
    s.resources.wood = 5;
    advanceDay(s);
    expect(s.families.filter((f) => f.cold)).toHaveLength(2);
    expect(s.resources.wood).toBeCloseTo(1);
  });

  it('when food runs out, families go hungry', () => {
    const s = inWinter();
    for (const v of s.villagers) v.job = 'idle';
    s.resources.food = 0;
    advanceDay(s);
    expect(s.families.every((f) => f.hungry)).toBe(true);
  });

  it('cold or hungry villagers work at half speed', () => {
    const s = inWinter();
    const maria = person(s, 'Maria');
    const before = workerOutputMultiplier(s, maria);
    fam(s, 'Pădurariu').cold = true;
    expect(workerOutputMultiplier(s, maria)).toBeCloseTo(before / 2);
  });

  it('shortages are shared out: the family that has suffered longest is helped first', () => {
    const s = inWinter();
    for (const v of s.villagers) v.job = 'idle';
    fam(s, 'Lakatos').hardshipDays = 3;
    s.resources.wood = 2;
    advanceDay(s);
    expect(fam(s, 'Lakatos').cold).toBe(false);
  });
});

describe('spoilage', () => {
  it('0.3% of stored food spoils each day', () => {
    const s = inWinter();
    for (const v of s.villagers) v.job = 'idle';
    s.resources.food = 400;
    advanceDay(s);
    expect(s.resources.food).toBeCloseTo((400 - 12.5) * 0.997);
  });
});
