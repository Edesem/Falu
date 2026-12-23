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

describe('festivalWarnings with bread on the table', () => {
  const winterNeed = (s: ReturnType<typeof createFullVillage>) => activeFamilies(s).reduce((n, f) => n + familyFoodNeed(s, f), 0) * balance.daysPerSeason;
  const village = () => {
    const s = createFullVillage();
    s.festival.feast = 30;
    s.products.bread = 40;
    return s;
  };

  it('says how much bread is left too', () => {
    const s = village();
    s.resources.food = 40;
    const left = 40 - balance.festival.breadMax;
    expect(festivalWarnings(s)[0]).toContain(`10 food and ${left} bread are left`);
  });

  it('counts the bread that is left towards the winter, at its food value', () => {
    const s = village();
    s.products.bread = 30 + winterNeed(s); // far more than a winter's worth stays after the feast
    s.resources.food = 40;
    expect(festivalWarnings(s)).toEqual([]);
  });

  it('warns when the feast eats bread the winter needs, even with no food to spend', () => {
    const s = village();
    s.resources.food = 0;
    expect(festivalWarnings(s)[0]).toMatch(/winter/i);
  });
});
