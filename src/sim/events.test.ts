import { applyCommand } from './commands';
import { EVENTS, optionProblem } from './events';
import { createInitialState } from './state';
import { GameStore } from './store';

function pending(coins = 50) {
  const s = createInitialState(1);
  s.resources.coins = coins;
  s.pendingEvent = { id: EVENTS[0].id };
  return s;
}

describe('event answers', () => {
  it('refuses when nothing is pending', () => {
    expect(applyCommand(createInitialState(1), { type: 'answerEvent', option: 0 })).toBeTruthy();
  });

  it('refuses an option that cannot be paid, changing nothing', () => {
    const s = pending(2);
    expect(applyCommand(s, { type: 'answerEvent', option: 0 })).toMatch(/coins/);
    expect(s.pendingEvent).toBeDefined();
    expect(s.resources.coins).toBe(2);
  });

  it('refuses an option that does not exist instead of throwing', () => {
    const s = pending();
    expect(optionProblem(s, 2)).toBeTruthy();
    expect(applyCommand(s, { type: 'answerEvent', option: 2 as 0 })).toBeTruthy();
  });

  it('pays, tells the chronicle and clears the event', () => {
    const s = pending();
    const food = s.resources.food;
    expect(applyCommand(s, { type: 'answerEvent', option: 0 })).toBeNull();
    expect(s.resources.coins).toBe(45);
    expect(s.resources.food).toBe(food + 8);
    expect(s.pendingEvent).toBeUndefined();
    expect(s.log.at(-1)?.chronicle).toBe(true);
  });
});

describe('event card and the clock', () => {
  it('will not start the clock while an event is open', () => {
    const store = new GameStore(pending());
    store.setSpeed('normal');
    expect(store.speed).toBe('paused');
  });

  it('drops a pending event the game no longer knows when a save loads', () => {
    const store = new GameStore(pending());
    store.state.pendingEvent = { id: 'gone' };
    const mem: Record<string, string> = {};
    const storage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; } };
    store.save(storage as never);
    expect(store.load(storage as never)).toBe(true);
    expect(store.state.pendingEvent).toBeUndefined();
  });

  it('skipDays leaves no event card open', () => {
    const store = new GameStore(pending());
    store.skipDays(1);
    expect(store.state.pendingEvent).toBeUndefined();
  });
});
