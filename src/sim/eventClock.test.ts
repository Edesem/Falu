import { createInitialState } from './state';
import { GameStore } from './store';
import { memoryStorage } from './testing/memoryStorage';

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
    const storage = memoryStorage();
    store.save(storage);
    expect(store.load(storage)).toBe(true);
    expect(store.state.events.pending).toBeUndefined();
  });

  it('skipDays leaves no event card open', () => {
    const store = new GameStore(pending());
    store.skipDays(1);
    expect(store.state.events.pending).toBeUndefined();
  });
});
