import { describe, expect, it } from 'vitest';
import { GameStore } from '../sim/store';
import { leaveGame } from './leaveGame';

describe('leaveGame', () => {
  it('pauses and saves the current village, even on day 0', () => {
    const store = new GameStore();
    store.setSpeed('normal');
    const items = new Map<string, string>();
    leaveGame(store, { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => void items.set(k, v) });
    expect(store.speed).toBe('paused');
    expect(items.get('falu-save')).toContain('falu-save');
  });

  it('still pauses when storage is unavailable', () => {
    const store = new GameStore();
    store.setSpeed('normal');
    const broken = { getItem: () => null, setItem: () => { throw new Error('full'); } };
    expect(() => leaveGame(store, broken)).not.toThrow();
    expect(store.speed).toBe('paused');
  });
});
