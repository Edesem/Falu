// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { GameStore } from '../sim/store';
import { startAutosave } from './autosave';
import { SavedMessage, SAVED_MESSAGE_MS } from './SavedMessage';
import { GameProvider } from './useGame';
import { memoryStorage } from '../sim/testing/memoryStorage';

let stop = () => {};

afterEach(() => {
  stop();
  cleanup();
  vi.useRealTimers();
});

const working = { getItem: () => null, setItem: () => {} };
const broken = {
  getItem: () => null,
  setItem: () => {
    throw new Error('quota');
  },
};

function setup(storage = working, store = new GameStore()) {
  stop = startAutosave(store, storage);
  render(
    <StrictMode>
      <GameProvider store={store}>
        <SavedMessage />
      </GameProvider>
    </StrictMode>,
  );
  return store;
}

const change = (store: GameStore, edit: () => void) =>
  act(() => {
    edit();
    (store as unknown as { changed(): void }).changed();
  });

const newDay = (store: GameStore) => change(store, () => (store.state.day += 1));
const message = () => screen.queryByText('Game saved');

describe('SavedMessage', () => {
  it('says the game was saved when a new day begins, then goes away', () => {
    vi.useFakeTimers();
    const store = setup();
    newDay(store);
    expect(message()).toBeTruthy();
    act(() => void vi.advanceTimersByTime(SAVED_MESSAGE_MS + 50));
    expect(message()).toBeNull();
    newDay(store);
    expect(message()).toBeTruthy();
  });

  it('stays quiet about saves within a day, such as pausing', () => {
    const store = setup();
    change(store, () => (store.speed = 'normal'));
    change(store, () => (store.speed = 'paused'));
    expect(message()).toBeNull();
  });

  it('stays quiet when a game on a later day is started or loaded', () => {
    const store = setup();
    act(() => store.newGame('A', 1));
    const saved = new GameStore();
    saved.state.day = 7;
    const storage = memoryStorage();
    saved.save(storage);
    act(() => expect(store.load(storage)).toBe(true));
    change(store, () => {});
    expect(message()).toBeNull();
  });

  it('keeps its status region on the page, so screen readers hear the words arrive', () => {
    const store = setup();
    const region = screen.getByRole('status');
    expect(region.textContent).toBe('');
    newDay(store);
    expect(region.textContent).toBe('Game saved');
  });

  it('does not claim a save that failed', () => {
    const store = setup(broken);
    newDay(store);
    expect(message()).toBeNull();
  });
});
