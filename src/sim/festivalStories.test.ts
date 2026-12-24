import balance from './balance.json';
import { addBuilding } from './building';
import { YEAR_DAYS } from './calendar';
import { festivalById, FESTIVALS, holdFestival, otherFestivalNames } from './festival';
import { festivalStories, storiesFor } from './festivalStories';
import { createFullVillage, type Culture, type GameState } from './state';

/** The carolling lines that were in the game before sources were recorded, by culture. */
const UNSOURCED: Partial<Record<Culture, number>> = { hungarian: 2, romanian: 2, roma: 2, saxon: 2 };

const lines = Object.entries(festivalStories);
const textsOf = (id: string, culture?: Culture) => festivalStories[id].filter((l) => l.culture === culture).map((l) => l.text);
const PLAIN = (id: string) => festivalStories[id].find((l) => !l.culture && !l.when)!.text;

describe('the festival stories data', () => {
  it('has a plain line for every festival, and names only festivals of the calendar', () => {
    const ids = FESTIVALS.map((d) => d.id);
    expect(Object.keys(festivalStories).sort()).toEqual([...ids].sort());
    for (const id of ids) expect(festivalStories[id].some((l) => !l.culture && !l.when), id).toBe(true);
  });

  it('gives a source for every culture line but the old carolling ones', () => {
    const unsourced: Partial<Record<Culture, number>> = {};
    for (const [id, list] of lines) {
      for (const l of list) {
        if (!l.culture || l.source?.startsWith('https://')) continue;
        expect(id).toBe('carolling');
        unsourced[l.culture] = (unsourced[l.culture] ?? 0) + 1;
      }
    }
    expect(unsourced).toEqual(UNSOURCED);
  });
});

describe('storiesFor', () => {
  const village = () => createFullVillage();

  it('tells each culture its own line, and the plain one to a culture that has none', () => {
    const s = village();
    const told = storiesFor(s, 'midsummer', [], ['hungarian', 'romanian']);
    expect(told).toHaveLength(2);
    expect(told[0]).toBe(PLAIN('midsummer'));
    expect(textsOf('midsummer', 'romanian')).toContain(told[1]);
    const easter = storiesFor(s, 'easter', [], ['hungarian', 'saxon']);
    expect(easter).toEqual([textsOf('easter', 'hungarian')[0], PLAIN('easter')]);
  });

  it('tells the plain line once to two cultures that have none', () => {
    expect(storiesFor(village(), 'harvest', [], ['hungarian', 'romanian'])).toEqual([PLAIN('harvest')]);
  });

  it('tells the plain line when there is no culture to speak of', () => {
    expect(storiesFor(village(), 'harvest', [], [])).toEqual([PLAIN('harvest')]);
  });

  it('tells a line about a preparation only when it was made', () => {
    const s = village();
    expect(storiesFor(s, 'stMartin', [], ['hungarian'])).toEqual([PLAIN('stMartin')]);
    expect(storiesFor(s, 'stMartin', ['geese'], ['hungarian'])).toEqual(['There was roast goose on the long table.']);
    expect(storiesFor(s, 'szuret', ['parade'], ['romanian'])).toEqual(['A dressed cart led the way at the grape harvest.']);
  });

  it('changes the line with the year and draws nothing at random', () => {
    const s = village();
    const rng = s.rngSeed;
    const told = [0, 1, 2].map((year) => {
      s.day = year * YEAR_DAYS + balance.daysPerSeason;
      return storiesFor(s, 'midsummer', [], ['romanian'])[0];
    });
    expect(new Set(told).size).toBe(3);
    expect(s.rngSeed).toBe(rng);
  });
});

describe('holdFestival tells the stories', () => {
  const D = balance.daysPerSeason;
  const harvestDay = (cultures: Culture[]): GameState => {
    const s = createFullVillage();
    addBuilding(s, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
    s.villagers[0].job = 'musician';
    s.day = 2 * D + festivalById('harvest').day - 1;
    s.families.forEach((f, i) => (f.culture = cultures[i % cultures.length]));
    s.resources.food = 100;
    s.festival.feast = 20;
    return s;
  };

  it('keeps them on the result card and in the chronicle', () => {
    const s = harvestDay(['hungarian']);
    holdFestival(s, 'harvest');
    expect(s.festival.result?.stories).toEqual([PLAIN('harvest')]);
    const entry = s.log.find((l) => l.text === PLAIN('harvest'));
    expect(entry?.topic).toBe('harvest festival');
  });

  it('speaks to at most two cultures, the biggest first', () => {
    const s = harvestDay(['hungarian']);
    s.day = D + festivalById('midsummer').day - 1;
    s.resources.wood = 500;
    const cultures: Culture[] = ['hungarian', 'hungarian', 'roma', 'romanian'];
    s.families.forEach((f, i) => (f.culture = cultures[i]));
    holdFestival(s, 'midsummer');
    // The Romanian family comes third, so its line is not told.
    expect(s.festival.result!.stories).toEqual([PLAIN('midsummer')]);
  });

  it('names the festival as the other cultures of the village call it', () => {
    const s = harvestDay(['hungarian', 'romanian']);
    const def = festivalById('midsummer');
    const others = otherFestivalNames(s, def);
    expect(others).toHaveLength(1);
    expect(['Szent Iván night', 'Sânziene']).toContain(others[0]);
    expect(otherFestivalNames(harvestDay(['hungarian']), def)).toEqual([]);
  });
});

describe('the St Martin story of the goose', () => {
  it('is told of the village’s own geese as of bought ones', () => {
    const lines = storiesFor(createFullVillage(), 'stMartin', ['ownGeese'], []);
    expect(lines).toContain('There was roast goose on the long table.');
  });
});
