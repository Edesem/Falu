// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameStore } from '../sim/store';
import { createInitialState } from '../sim/state';
import { GameProvider } from './useGame';
import { UnlockCelebration } from './UnlockCelebration';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function setup() {
  const state = createInitialState(3);
  state.goals.active = [];
  const store = new GameStore(state);
  render(
    <GameProvider store={store}>
      <UnlockCelebration />
    </GameProvider>,
  );
  return store;
}

function reach(store: GameStore, text: string, big = false) {
  act(() => {
    store.state.goals.notices.push({ id: text, text, reward: 1, big });
    store.dispatch({ type: 'closeMarket' });
  });
}

const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const toast = () => screen.queryByTestId('celebration');

describe('the celebration toast', () => {
  it('shows a later message after the first, each for its own time', () => {
    const store = setup();
    reach(store, 'First');
    wait(5000);
    reach(store, 'Second');
    expect(toast()!.textContent).toContain('First');
    expect(toast()!.textContent).not.toContain('Second');
    wait(2000);
    expect(toast()!.textContent).toContain('Second');
    expect(toast()!.textContent).not.toContain('First');
    wait(7000);
    expect(toast()).toBeNull();
  });

  it('gathers what waits into one message, so the line does not grow long', () => {
    const store = setup();
    reach(store, 'First');
    reach(store, 'Second');
    reach(store, 'Third');
    wait(7000);
    expect(toast()!.textContent).toContain('Second');
    expect(toast()!.textContent).toContain('Third');
  });

  it('gives the big look to the ambition only', () => {
    const store = setup();
    reach(store, 'Small');
    reach(store, 'Grand', true);
    expect(toast()!.className).not.toContain('big');
    wait(7000);
    expect(toast()!.textContent).toContain('Grand');
    expect(toast()!.className).toContain('big');
  });

  it('keeps an ambition and a goal of the same moment apart', () => {
    const store = setup();
    act(() => {
      store.state.goals.notices.push({ id: 'a', text: 'Grand', reward: 15, big: true }, { id: 'b', text: 'Small', reward: 1 });
      store.dispatch({ type: 'closeMarket' });
    });
    expect(toast()!.textContent).toContain('Grand');
    expect(toast()!.textContent).not.toContain('Small');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss celebration' }));
    expect(toast()!.textContent).toContain('Small');
    expect(toast()!.className).not.toContain('big');
  });

  it('gives the new village\u2019s first message its full time', () => {
    const store = setup();
    reach(store, 'Old');
    wait(5000);
    act(() => {
      store.newGame('Second', 3);
      store.state.news.push('Fresh');
      store.dispatch({ type: 'closeMarket' });
    });
    wait(6000);
    expect(toast()!.textContent).toContain('Fresh');
  });
});
