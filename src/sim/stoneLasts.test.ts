/*
 * A new village's loose stone outlasts its first year (#204), even if the whole founding family breaks nothing else.
 */
import balance from './balance.json';
import { applyCommand } from './commands';
import { setFestivalCalendar, FESTIVALS } from './festival';
import { createInitialState, type GameState } from './state';
import { advanceDay } from './tick';

const YEAR = 4 * balance.daysPerSeason;
const looseStone = (s: GameState) => s.nodes.filter((n) => n.kind === 'stone').reduce((sum, n) => sum + n.amount, 0);

beforeEach(() => setFestivalCalendar([]));
afterEach(() => setFestivalCalendar(FESTIVALS));

describe('stone in a new village', () => {
  // 11 is among the maps with the least loose stone (seeds 1 to 60); 6 is one of the three the ten-year runs play.
  it.each([6, 11])('lasts beyond the first year with the whole family breaking it (seed %i)', (seed) => {
    const s = createInitialState(seed);
    const [home] = s.buildings;
    const near = () =>
      s.nodes
        .filter((n) => n.kind === 'stone' && n.amount > 0)
        .sort((a, b) => Math.hypot(a.x - home.x, a.y - home.y) - Math.hypot(b.x - home.x, b.y - home.y));
    while (s.day < YEAR) {
      s.summary = undefined;
      // Fed, warm and with room in the stores, so nothing but the rock holds the gathering back.
      s.resources.food = s.resources.wood = 400;
      s.resources.stone = 0;
      for (const v of s.villagers)
        if (v.age >= balance.comingOfAgeYears && !v.task) {
          const stone = near()[0];
          if (stone) applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'node', id: stone.id } });
        }
      advanceDay(s);
    }
    expect(looseStone(s)).toBeGreaterThan(0);
  }, 60_000); // a year of the whole daily pipeline
});
