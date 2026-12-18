import { createInitialState } from './state';
import { GameStore } from './store';

function pending() {
  const s = createInitialState(1);
  s.events.pending = { id: 'wedding-feast', day: 0 };
  return s;
}

describe('an open event card and the clock', () => {
  it('will not start the clock while an event is open', () => {
    const store = new GameStore(pending());
    store.setSpeed('normal');
    expect(store.speed).toBe('paused');
  });

  it('drops a pending event the game no longer knows when a save loads', () => {
    const store = new GameStore(pending());
    store.state.events.pending = { id: 'gone', day: 0 };
    const mem: Record<string, string> = {};
    const storage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; } };
    store.save(storage as never);
    expect(store.load(storage as never)).toBe(true);
    expect(store.state.events.pending).toBeUndefined();
  });

  it('skipDays leaves no event card open', () => {
    const store = new GameStore(pending());
    store.skipDays(1);
    expect(store.state.events.pending).toBeUndefined();
  });
});
