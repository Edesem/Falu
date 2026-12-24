import balance from './balance.json';
import { addBuilding } from './building';
import { SUNSET_AT } from '../view/daylight';
import { nightStartOf, WORK_DAY } from './orders';
import { bedtimeOf } from './bedtime';
import { EVENTS } from './events';
import { createFullVillage, type GameState } from './state';
import { dayFractionAt, GameStore, msAtDayFraction, shouldAutosave } from './store';
import { FESTIVALS, festivalById, setFestivalCalendar } from './festival';
import { harvestOnly } from './testing/harvestOnly';
import { memoryStorage } from './testing/memoryStorage';
import { szuretVillage } from './testing/szuretVillage';
import { hoursOn } from './dayHours';

harvestOnly();

const DAY_MS = balance.secondsPerDay * 1000;

describe('GameStore clock', () => {
  /** How long today lasts, in real milliseconds, once the working day is over and it is known when everyone gets in. */
  const todayMs = (g: GameStore) => msAtDayFraction(1, nightStartOf(g.state), bedtimeOf(g.state));

  it('advances one day in under 3 minutes at normal speed, night included', () => {
    const g = new GameStore(createFullVillage());
    g.setSpeed('normal');
    g.elapse(msAtDayFraction(WORK_DAY.leaveWork));
    const length = todayMs(g);
    expect(length).toBeLessThan(3 * 60 * 1000);
    expect(length).toBeGreaterThan(2.3 * 60 * 1000);
    g.elapse(length - msAtDayFraction(WORK_DAY.leaveWork) - 1);
    expect(g.state.day).toBe(0);
    g.elapse(1);
    expect(g.state.day).toBe(1);
  });

  it('fast-forwards the night: once everyone is in, the rest of the day takes a few seconds', () => {
    const g = new GameStore(createFullVillage());
    g.setSpeed('normal');
    g.elapse(msAtDayFraction(WORK_DAY.leaveWork));
    const bedtime = bedtimeOf(g.state);
    g.elapse(todayMs(g) - msAtDayFraction(WORK_DAY.leaveWork) - balance.nightSeconds * 500);
    expect(g.dayFraction).toBeCloseTo(bedtime + (1 - bedtime) / 2);
    expect(g.state.day).toBe(0);
    g.elapse(balance.nightSeconds * 500);
    expect(g.state.day).toBe(1);
  });

  it('keeps the winter fonó evening at normal speed: the fast-forward waits until the company is in', () => {
    const s = createFullVillage();
    s.day = 3 * balance.daysPerSeason + 5;
    addBuilding(s, 'spinningHouse', { x: 30, y: 30, rot: 0 }, { done: true });
    s.fono.warm = true;
    const g = new GameStore(s);
    g.setSpeed('normal');
    g.elapse(msAtDayFraction(WORK_DAY.leaveWork, 0.96));
    expect(bedtimeOf(g.state)).toBeGreaterThan(0.93);
    g.elapse(todayMs(g) - msAtDayFraction(WORK_DAY.leaveWork, 0.96));
    expect(g.state.day).toBe(3 * balance.daysPerSeason + 6);
  });

  it('paces the daylight to the sunset on the clock', () => {
    expect(balance.nightStartsAt).toBe(SUNSET_AT);
  });

  it('keeps the evening short: dusk locks the villagers for well under a minute in a village where nobody works far off', () => {
    const s = createFullVillage();
    const evening = msAtDayFraction(bedtimeOf(s), balance.nightStartsAt, 1) - msAtDayFraction(WORK_DAY.leaveWork);
    expect(evening).toBeGreaterThan(0);
    expect(evening).toBeLessThan(30_000);
  });

  it('refuses a coming-of-age decision after dark too, since it re-sends the villager', () => {
    const g = new GameStore(createFullVillage());
    g.setSpeed('normal');
    g.elapse(DAY_MS * 0.95);
    expect(g.dispatch({ type: 'resolveDecision', decisionId: 1, accept: true, dayFraction: g.dayFraction })).toMatch(/dark|home/i);
  });

  it('moves the day fraction steadily by day, so the sky never jumps', () => {
    const g = new GameStore(createFullVillage());
    g.setSpeed('normal');
    g.elapse(DAY_MS / 2);
    expect(g.dayFraction).toBeGreaterThan(0.4);
    expect(g.dayFraction).toBeLessThan(0.5);
  });

  it('refuses to move villagers once they start going home at dark, and lets the player at dawn', () => {
    const g = new GameStore(createFullVillage());
    const who = g.state.villagers.find((v) => v.age >= 16)!;
    const order = (f: number) => g.dispatch({ type: 'orderVillager', villagerId: who.id, target: { type: 'point', x: 0, y: 0, dayFraction: f } });
    g.setSpeed('normal');
    g.elapse(DAY_MS * 0.95); // well into the evening
    expect(g.dayFraction).toBeGreaterThanOrEqual(WORK_DAY.leaveWork);
    const before = JSON.stringify(g.state.villagers); // the day's work has changed them; refusals must not
    expect(order(g.dayFraction)).toMatch(/dark|home/i);
    expect(g.dispatch({ type: 'cancelOrder', villagerId: who.id, dayFraction: g.dayFraction })).toMatch(/dark|home/i);
    expect(g.dispatch({ type: 'setJob', villagerId: who.id, job: 'idle', dayFraction: g.dayFraction })).toMatch(/dark|home/i);
    expect(JSON.stringify(g.state.villagers)).toBe(before);
    while (g.state.day === 0) g.elapse(1000); // next morning
    expect(g.dayFraction).toBeLessThan(WORK_DAY.leaveWork);
    expect(g.dispatch({ type: 'cancelOrder', villagerId: who.id, dayFraction: g.dayFraction })).toBeNull();
  });

  it('has one pace: a day takes one day of real time, give or take the last walk home', () => {
    const g = new GameStore(createFullVillage());
    g.setSpeed('normal');
    g.elapse(DAY_MS * 1.1);
    expect(g.state.day).toBe(1);
  });

  it('does not advance while paused', () => {
    const g = new GameStore(createFullVillage());
    g.setSpeed('paused');
    g.elapse(DAY_MS * 10);
    expect(g.state.day).toBe(0);
  });

  it('starts paused', () => {
    expect(new GameStore(createFullVillage()).speed).toBe('paused');
  });

  it('notifies subscribers when a command changes the state', () => {
    const g = new GameStore(createFullVillage());
    let calls = 0;
    g.subscribe(() => calls++);
    g.dispatch({ type: 'changeJobCount', job: 'fisher', delta: 1 });
    expect(calls).toBe(1);
    expect(g.version).toBe(1);
  });
});

describe('GameStore dayFraction', () => {
  it('reports how far through the current day the clock is', () => {
    const g = new GameStore(createFullVillage());
    g.setSpeed('normal');
    g.elapse(DAY_MS * 0.25);
    expect(g.dayFraction).toBeCloseTo(dayFractionAt(DAY_MS * 0.25));
    expect(g.dayFraction).toBeGreaterThan(0.2);
    expect(g.dayFraction).toBeLessThan(0.25);
  });
});

describe('GameStore dispatch', () => {
  it('returns why a command was refused', () => {
    const g = new GameStore(createFullVillage());
    expect(g.dispatch({ type: 'markPlot', x: 0, y: 0 })).toMatch(/path/);
  });
});

describe('GameStore season pause', () => {
  it('auto-pauses when a new season starts and does not run past it', () => {
    const g = new GameStore(createFullVillage());
    g.setSpeed('normal');
    for (let i = 0; i < 10 && !g.state.summary; i++) {
      g.elapse(DAY_MS * 20); // would be a season and more, but stops at market days and event cards first
      if (g.state.summary) break;
      if (g.state.events.pending) g.dispatch({ type: 'answerEvent', option: 1 });
      g.setSpeed('normal');
    }
    expect(g.state.day).toBe(balance.daysPerSeason);
    expect(g.speed).toBe('paused');
    expect(g.state.summary).toBeDefined();
  });
});

describe('GameStore market pause', () => {
  it('auto-pauses when market day opens', () => {
    const g = new GameStore(createFullVillage());
    g.setSpeed('normal');
    g.elapse(DAY_MS * 18); // past market day, but an event card stops the clock first
    expect(g.state.events.pending).toBeDefined();
    g.dispatch({ type: 'answerEvent', option: 1 });
    g.setSpeed('normal');
    g.elapse(DAY_MS * 18);
    expect(g.state.day).toBe(balance.market.daysOfSeason[0] - 1);
    expect(g.speed).toBe('paused');
    expect(g.state.market?.open).toBe(true);
  });
});

describe('GameStore festival pause', () => {
  beforeEach(() => setFestivalCalendar(FESTIVALS));

  const EASTER = festivalById('easter').day - 1;

  /** Plays on, answering event cards, until `until` holds. */
  function play(g: GameStore, until: () => boolean) {
    for (let i = 0; i < 10 && !until(); i++) {
      if (g.state.events.pending) g.dispatch({ type: 'answerEvent', option: 1 });
      g.setSpeed('normal');
      g.elapse(DAY_MS * 20);
    }
  }

  it('stops on the day of a spring festival, and reaches market day once its card is dismissed', () => {
    const g = new GameStore(createFullVillage());
    play(g, () => Boolean(g.state.festival.result));
    expect(g.state.festival.result?.id).toBe('easter');
    expect(g.state.day).toBe(EASTER);
    expect(g.speed).toBe('paused');
    g.dispatch({ type: 'dismissFestival' });
    play(g, () => Boolean(g.state.market?.open));
    expect(g.state.day).toBe(balance.market.daysOfSeason[0] - 1);
    expect(g.speed).toBe('paused');
  });
});

describe('GameStore parade evening', () => {
  beforeEach(() => setFestivalCalendar(FESTIVALS));

  /** The store at the hour the company meets, with the result card dismissed. */
  function atEvening(buy: 'parade' | 'none', houses?: [number, number][]) {
    const s = szuretVillage(buy, houses);
    s.festival.result = undefined;
    const g = new GameStore(s);
    g.setSpeed('normal');
    g.setDayFraction(hoursOn(s.day).gatherAt);
    return g;
  }

  /** How much of the day a second of real time is worth. */
  function rate(g: GameStore) {
    const from = g.dayFraction;
    g.elapse(1000);
    return g.dayFraction - from;
  }

  it('runs the clock at half speed, so the walk can be watched', () => {
    expect(rate(atEvening('parade'))).toBeCloseTo(rate(atEvening('none')) * balance.festival.parade.eveningPace, 6);
  });

  it('keeps its pace when every house is too far to walk to', () => {
    const far = atEvening('parade', [[50, 50]]);
    expect(rate(far)).toBeCloseTo(rate(atEvening('none', [[50, 50]])), 6);
  });

  it('carries on from the middle of the walk after a save', () => {
    const mem = memoryStorage();
    const g = atEvening('parade');
    g.elapse(3000);
    g.save(mem);
    const h = new GameStore(createFullVillage());
    expect(h.load(mem)).toBe(true);
    expect(h.dayFraction).toBeCloseTo(g.dayFraction, 6);
    h.setSpeed('normal');
    expect(rate(h)).toBeCloseTo(rate(g), 6);
  });
});

describe('GameStore new game and load', () => {
  it('starts a new named game, already playing', () => {
    const g = new GameStore(createFullVillage());
    g.newGame('Kisfalu', 7);
    expect(g.state.day).toBe(0);
    expect(g.state.villageName).toBe('Kisfalu');
    expect(g.speed).toBe('normal');
  });

  it('saves to and loads from storage', () => {
    const mem = memoryStorage();
    const g = new GameStore(createFullVillage());
    g.setSpeed('normal');
    while (g.state.day < 3) g.elapse(1000); // the evening runs on a little when someone has far to walk home
    g.save(mem);
    const h = new GameStore(createFullVillage());
    expect(h.load(mem)).toBe(true);
    expect(h.state.day).toBe(3);
  });

  it.each([
    ['an ordinary day', () => {}, 'normal'],
    ['an open season summary', (s: GameState) => { s.summary = {} as GameState['summary']; }, 'paused'],
    ['an open market', (s: GameState) => { s.market = { open: true } as GameState['market']; }, 'paused'],
    ['a festival result', (s: GameState) => { s.festival.result = {} as GameState['festival']['result']; }, 'paused'],
    ['an unanswered event card', (s: GameState) => { s.events.pending = { id: EVENTS[0].id, day: 0 }; }, 'paused'],
  ] as const)('loads a save with %s as %s', (_name, arrange, speed) => {
    const mem = memoryStorage();
    const g = new GameStore(createFullVillage());
    g.setSpeed('normal');
    arrange(g.state);
    g.save(mem);
    const h = new GameStore(createFullVillage());
    expect(h.load(mem)).toBe(true);
    expect(h.speed).toBe(speed);
  });

  it('load reports false when there is no save', () => {
    const mem = memoryStorage();
    expect(new GameStore(createFullVillage()).load(mem)).toBe(false);
  });
});

describe('GameStore gameId', () => {
  it('changes when a new game starts or a save is loaded, so views can rebuild', () => {
    const g = new GameStore(createFullVillage());
    const id = g.gameId;
    g.newGame('A', 1);
    expect(g.gameId).not.toBe(id);
  });
});

describe('autosave', () => {
  it('saves once a day, so little is ever lost, and not on every change', () => {
    const g = new GameStore(createFullVillage());
    expect(shouldAutosave(g.state, -1)).toBe(true);
    expect(shouldAutosave(g.state, g.state.day)).toBe(false);
    g.setSpeed('normal');
    g.elapse(DAY_MS * 1.2);
    expect(shouldAutosave(g.state, 0)).toBe(true);
  });
});

describe('gathering while the day runs', () => {
  it('puts each load in the stores as it reaches the house, not when the day ends', () => {
    const s = createFullVillage(1);
    s.day = 30;
    for (const v of s.villagers) v.job = 'idle';
    s.resources.wood = 0;
    const who = s.villagers.find((v) => v.age >= 20)!;
    const [hx, hy] = [Math.floor(s.buildings.find((b) => b.kind === 'house' && b.familyId === who.familyId)!.x), Math.floor(s.buildings.find((b) => b.kind === 'house' && b.familyId === who.familyId)!.y)];
    const tree = { id: 1, kind: 'tree' as const, x: hx + 5, y: hy, amount: 30 };
    s.nodes = [tree];
    const g = new GameStore(s);
    g.setSpeed('normal');
    expect(g.dispatch({ type: 'orderVillager', villagerId: who.id, target: { type: 'node', id: 1, dayFraction: g.dayFraction } })).toBeNull();
    let changes = 0;
    g.subscribe(() => changes++);
    const seen: { wood: number; tree: number; carried: number }[] = [];
    for (let i = 0; i < 1500; i++) {
      g.elapse(100); // 150 seconds of play in tenths of a second, like frames
      seen.push({ wood: s.resources.wood, tree: tree.amount, carried: who.carrying?.amount ?? 0 });
    }
    expect(g.state.day).toBe(30); // all of it within the first day
    expect(changes).toBeGreaterThan(5); // the screen is told as it happens
    // The tree only ever shrinks, a second at a time, into the villager's hands...
    expect(seen.some((p) => p.carried > 0 && p.carried < 10 && p.tree < 30 - p.carried + 1e-6)).toBe(true);
    // ...and the stores jump by a whole load of 10 when the villager gets home.
    const jumps = seen.map((p, i) => p.wood - (seen[i - 1]?.wood ?? 0)).filter((d) => d > 1e-9);
    expect(jumps.length).toBeGreaterThanOrEqual(1);
    expect(jumps[0]).toBeCloseTo(10, 6);
    expect(s.resources.wood + (who.carrying?.amount ?? 0) + tree.amount).toBeCloseTo(30, 6);
  });
});

describe('GameStore sight', () => {
  it('opens fog during the day as villagers walk, before the day ends, and tells subscribers', () => {
    const g = new GameStore(createFullVillage());
    g.state.explored.fill(0);
    g.setSpeed('normal');
    let calls = 0;
    g.subscribe(() => calls++);
    g.elapse(DAY_MS / 3);
    expect(g.state.day).toBe(0);
    expect(g.state.explored.some((c) => c === 1)).toBe(true);
    expect(calls).toBeGreaterThan(0);
  });
});

describe('an open event card', () => {
  it('is something waiting for the player', () => {
    const g = new GameStore(createFullVillage());
    expect(g.awaitingPlayer()).toBe(false);
    g.triggerEvent('pedlar-seed');
    expect(g.awaitingPlayer()).toBe(true);
  });
});
