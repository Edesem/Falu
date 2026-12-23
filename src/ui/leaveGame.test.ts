import { describe, expect, it } from 'vitest';
import { listSaves } from '../sim/saves';
import { GameStore } from '../sim/store';
import { memoryStorage } from '../sim/testing/memoryStorage';
import { leaveGame } from './leaveGame';

describe('leaveGame', () => {
  it('pauses and saves the current village, even on day 0', () => {
    const store = new GameStore();
    store.setSpeed('normal');
    const storage = memoryStorage();
    leaveGame(store, storage);
    expect(store.speed).toBe('paused');
    expect(listSaves(storage)).toHaveLength(1);
  });

  it('still pauses when storage is unavailable', () => {
    const store = new GameStore();
    store.setSpeed('normal');
    const broken = { getItem: () => null, setItem: () => { throw new Error('full'); } };
    expect(() => leaveGame(store, broken)).not.toThrow();
    expect(store.speed).toBe('paused');
  });
});
