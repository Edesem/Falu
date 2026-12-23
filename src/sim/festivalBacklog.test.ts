import { holdFestival, festivalName, festivalById, festivalTier, resetFestivalCalendar, setFestivalCalendar, FESTIVALS } from './festival';
import { addBuilding } from './building';
import { createFullVillage } from './state';
import { deserialize, serialize } from './save';
import { GameStore } from './store';
import balance from './balance.json';
import { memoryStorage } from './testing/memoryStorage';

afterEach(() => {
  setFestivalCalendar(FESTIVALS);
  vi.doUnmock('./festivals.json');
  vi.resetModules();
});

describe('festival result parts (#506)', () => {
  it('holds only the parts of the score, not the total or the food spent', () => {
    const s = createFullVillage();
    s.festival.feast = 40;
    addBuilding(s, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
    holdFestival(s, 'stMartin');
    expect(s.festival.result!.held).toBe(true);
    const parts = Object.keys(s.festival.result!.parts);
    expect(parts).not.toContain('spent');
    expect(parts).not.toContain('total');
  });
});

describe('next festival before the first day has passed (#507)', () => {
  it('is known on a new game', () => {
    const g = new GameStore(createFullVillage(), memoryStorage());
    expect(g.state.festival.next).toBeDefined();
    g.newGame('Falu', 1);
    expect(g.state.festival.next).toBeDefined();
  });

  it('is known on a loaded save that lacks it', () => {
    const mem = memoryStorage();
    const g = new GameStore(createFullVillage(), mem);
    g.state.festival.next = undefined;
    g.save(mem);
    const h = new GameStore(createFullVillage(), mem);
    expect(h.load(mem)).toBe(true);
    expect(h.state.festival.next).toBeDefined();
  });
});

describe('a swapped calendar (#509)', () => {
  it('can be put back', () => {
    setFestivalCalendar([]);
    resetFestivalCalendar();
    expect(festivalById('harvest')).toBeDefined();
  });

  it('does not break festivalTier when it has no harvest festival', () => {
    setFestivalCalendar(FESTIVALS.filter((d) => d.id !== 'harvest'));
    expect(festivalTier(balance.festival.oneFamily)).toBe(2);
  });
});

describe('the name on the result card (#524)', () => {
  it('is kept as it was when the festival was held, also through a save', () => {
    const s = createFullVillage();
    s.festival.feast = 40;
    const name = festivalName(s, festivalById('stMartin'));
    holdFestival(s, 'stMartin');
    expect(deserialize(serialize(s)).festival.result?.name).toBe(name);
  });
});

describe('the calendar data (#525)', () => {
  it('is refused at load when two festivals fall on one day', async () => {
    vi.resetModules();
    vi.doMock('./festivals.json', () => ({ default: { festivals: [FESTIVALS[0], { ...FESTIVALS[0], id: 'twin' }] } }));
    await expect(import('./festival')).rejects.toThrow(/same day/);
  });
});
