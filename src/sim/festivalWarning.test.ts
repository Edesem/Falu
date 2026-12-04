import balance from './balance.json';
import { festivalWarnings } from './festival';
import { activeFamilies, createFullVillage } from './state';
import { familyFoodNeed } from './winter';

describe('festivalWarnings', () => {
  const winterNeed = (s: ReturnType<typeof createFullVillage>) => activeFamilies(s).reduce((n, f) => n + familyFoodNeed(s, f), 0) * balance.daysPerSeason;

  it('warns when the feast would leave less food than the village eats in a winter', () => {
    const s = createFullVillage();
    s.resources.food = winterNeed(s) + 50;
    s.festival.feast = 100;
    const [w] = festivalWarnings(s);
    expect(w).toMatch(/winter/i);
  });

  it('says nothing when plenty is left after the feast', () => {
    const s = createFullVillage();
    s.resources.food = winterNeed(s) + 200;
    s.festival.feast = 100;
    expect(festivalWarnings(s)).toEqual([]);
  });

  it('says nothing when no feast is set aside', () => {
    const s = createFullVillage();
    s.resources.food = 0;
    s.festival.feast = 0;
    expect(festivalWarnings(s)).toEqual([]);
  });
});
