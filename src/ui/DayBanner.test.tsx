// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { GameStore } from '../sim/store';
import { DayBanner, DAY_BANNER_MS } from './DayBanner';
import { GameProvider } from './useGame';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function setup() {
  const store = new GameStore();
  render(
    <GameProvider store={store}>
      <DayBanner />
    </GameProvider>,
  );
  return store;
}

const newDay = (store: GameStore) =>
  act(() => {
    store.state.day += 1;
    (store as unknown as { changed(): void }).changed();
  });

describe('DayBanner', () => {
  it('shows nothing when the game starts', () => {
    setup();
    expect(screen.queryByTestId('day-banner')).toBeNull();
  });

  it('announces the new day number (first day is Day 1, so the next morning is Day 2)', () => {
    const store = setup();
    newDay(store);
    expect(screen.getByTestId('day-banner').textContent).toBe('Day 2');
  });

  it('fades away after about four seconds', () => {
    vi.useFakeTimers();
    const store = setup();
    newDay(store);
    expect(screen.getByTestId('day-banner')).toBeTruthy();
    act(() => void vi.advanceTimersByTime(DAY_BANNER_MS + 50));
    expect(screen.queryByTestId('day-banner')).toBeNull();
    expect(DAY_BANNER_MS).toBe(4000);
  });
});
