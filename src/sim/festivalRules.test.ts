import balance from './balance.json';
import { addBuilding } from './building';
import { applyCommand } from './commands';
import { holdDueFestivals, holdFestival, unreadFestivalHeld, setFestivalCalendar, updateNextFestival, FESTIVALS, type FestivalDef } from './festival';
import { activeFamilies, createFullVillage, type GameState } from './state';
import { GameStore, msAtDayFraction } from './store';

const D = balance.daysPerSeason;
/** The day before the harvest festival. */
const EVE = 2 * D - 1;

function ready(): GameState {
  const s = createFullVillage();
  addBuilding(s, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
  s.day = EVE - 2;
  s.festival.next = { id: 'harvest', day: EVE + 1 };
  s.festival.feast = 40;
  s.resources.food = s.resources.wood = s.resources.coins = 500;
  s.villagers[0].job = 'musician';
  return s;
}

const prepare = (s: GameState, choice: string) => applyCommand(s, { type: 'prepareFestival', festival: 'harvest', choice });

/** The calendar with the harvest festival's choices edited, as a balance change would. */
function editChoices(edit: (choices: NonNullable<FestivalDef['choices']>) => FestivalDef['choices']): void {
  setFestivalCalendar(FESTIVALS.map((d) => (d.id === 'harvest' ? { ...d, choices: edit(d.choices!) } : d)));
}

afterEach(() => setFestivalCalendar(FESTIVALS));

describe('unread festival results (#512)', () => {
  it('a later festival waits its turn behind an unread result', () => {
    const s = ready();
    holdFestival(s, 'harvest');
    holdFestival(s, 'stMartin');
    expect(s.festival.result?.id).toBe('harvest');
    applyCommand(s, { type: 'dismissFestival' });
    expect(s.festival.result?.id).toBe('stMartin');
    applyCommand(s, { type: 'dismissFestival' });
    expect(s.festival.result).toBeUndefined();
  });

  it('keeps the problems of a festival missed while an older result is unread', () => {
    const s = ready();
    holdFestival(s, 'harvest');
    s.festival.feast = 0;
    holdFestival(s, 'stMartin');
    applyCommand(s, { type: 'dismissFestival' });
    expect(s.festival.result).toMatchObject({ id: 'stMartin', held: false });
    expect(s.festival.result!.problems.length).toBeGreaterThan(0);
  });

  it('counts a held festival waiting behind a missed one, for the festive look', () => {
    const s = ready();
    s.festival.feast = 0;
    holdFestival(s, 'harvest');
    expect(unreadFestivalHeld(s)).toBe(false);
    s.festival.feast = 40;
    holdFestival(s, 'stMartin');
    expect(unreadFestivalHeld(s)).toBe(true);
  });

  it('marks the result that made the newcomer offer', () => {
    const s = ready();
    s.festival.feast = 200;
    holdFestival(s, 'harvest');
    expect(s.festival.offer).toBeDefined();
    expect(s.festival.result?.offered).toBe(true);
  });
});

describe('refunds of prepared choices (#513)', () => {
  it('a choice removed from the data is refunded when the festival is cancelled', () => {
    const s = ready();
    prepare(s, 'baking');
    const food = s.resources.food;
    editChoices((cs) => cs.filter((c) => c.id !== 'baking'));
    s.festival.feast = 0; // no feast: cancelled
    holdFestival(s, 'harvest');
    expect(s.resources.food).toBe(food + 30);
    expect(s.festival.prepared?.harvest).toEqual([]);
  });

  it('a removed choice is refunded even when the festival is held', () => {
    const control = ready();
    holdFestival(control, 'harvest');
    const s = ready();
    prepare(s, 'table');
    editChoices((cs) => cs.filter((c) => c.id !== 'table'));
    holdFestival(s, 'harvest');
    expect(s.resources.wood).toBe(control.resources.wood);
  });

  it('refunds what was paid, not what the choice costs now', () => {
    const s = ready();
    prepare(s, 'table');
    editChoices((cs) => cs.map((c) => ({ ...c, cost: { wood: 1 } })));
    applyCommand(s, { type: 'unprepareFestival', festival: 'harvest', choice: 'table' });
    expect(s.resources.wood).toBe(500);
  });

  it('a choice prepared by an older save, with no price kept, is refunded at the price in the data', () => {
    const s = ready();
    s.festival.prepared = { harvest: ['table'] };
    applyCommand(s, { type: 'unprepareFestival', festival: 'harvest', choice: 'table' });
    expect(s.resources.wood).toBe(580);
  });
});

describe('preparations for a festival the village can no longer hold (#522)', () => {
  it('come back as soon as the next festival moves on', () => {
    const s = ready();
    prepare(s, 'table');
    for (const f of activeFamilies(s).slice(1)) f.leftOnDay = s.day; // the harvest festival needs two
    updateNextFestival(s);
    expect(s.festival.next?.id).not.toBe('harvest');
    expect(s.resources.wood).toBe(500);
    expect(s.festival.prepared?.harvest).toEqual([]);
    expect(s.log.some((l) => l.text.includes('back in store'))).toBe(true);
  });

  it('stay while the festival can still be held', () => {
    const s = ready();
    prepare(s, 'table');
    updateNextFestival(s);
    holdDueFestivals(s);
    expect(s.festival.prepared?.harvest).toEqual(['table']);
  });
});

describe('the clock on a festival day inside a batch of days (#526)', () => {
  const store = () => {
    const g = new GameStore(ready());
    g.state.day = EVE;
    g.setSpeed('normal');
    return g;
  };

  it('stops on the festival day when one elapse covers several days', () => {
    const g = store();
    g.elapse(msAtDayFraction(1) * 3);
    expect(g.state.day).toBe(EVE + 1);
    expect(g.speed).toBe('paused');
  });

  it('skipDays past a festival leaves the clock stopped for its result', () => {
    const g = store();
    g.skipDays(3);
    expect(g.state.festival.result).toBeDefined();
    expect(g.speed).toBe('paused');
  });
});
