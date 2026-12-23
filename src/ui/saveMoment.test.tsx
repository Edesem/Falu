// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { createInitialState } from '../sim/state';
import { GameStore } from '../sim/store';
import { startAutosave, saveWhenPageHides } from './autosave';
import { Dock } from './Dock';
import { UiProvider, useUi } from './uiState';
import { useKeptUi } from './useKeptState';
import { GameProvider } from './useGame';
import { browserStorage, listSaves } from '../sim/saves';
import { memoryStorage } from '../sim/testing/memoryStorage';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

/** A memory storage that counts how often a village was written. */
function memory() {
  const storage = memoryStorage();
  let writes = 0;
  return {
    ...storage,
    setItem: (k: string, v: string) => {
      if (k.startsWith('falu-save')) writes++;
      storage.setItem(k, v);
    },
    writes: () => writes,
  };
}

let ui: ReturnType<typeof useUi>;
function Probe() {
  ui = useUi();
  useKeptUi();
  return null;
}

function renderGame(store: GameStore) {
  return render(
    <StrictMode>
      <GameProvider store={store}>
        <UiProvider>
          <Probe />
          <Dock />
        </UiProvider>
      </GameProvider>
    </StrictMode>,
  );
}

const pressed = (name: RegExp) => screen.getByRole('button', { name }).getAttribute('aria-pressed');

describe('what is on screen, in a save', () => {
  it('lets go of a followed villager, so the saved view is what comes back', () => {
    const storage = memory();
    const store = new GameStore(createInitialState(3));
    renderGame(store);
    const id = store.state.villagers[0].id;
    act(() => ui.select({ type: 'villager', id }));
    store.save(storage);
    act(() => ui.followVillager(id));
    act(() => void store.load(storage));
    expect(ui.selection).toEqual({ type: 'villager', id });
    expect(ui.follow).toBeNull();
  });

  it('comes back: the open panel, the selection, the tool in hand and the tabs', () => {
    const storage = memory();
    const store = new GameStore(createInitialState(3));
    renderGame(store);
    fireEvent.click(screen.getByRole('button', { name: /^Build/ }));
    act(() => {
      ui.select({ type: 'villager', id: store.state.villagers[0].id });
      ui.setTool({ type: 'building', kind: 'house', rot: 1 });
      ui.setBuildCategory('other-tab');
      ui.setVillageTab('ambitions');
    });
    const before = { selection: ui.selection, tool: ui.tool, tab: ui.buildCategory, village: ui.villageTab };
    store.save(storage);
    cleanup();

    const next = new GameStore();
    next.load(storage);
    renderGame(next);
    expect({ selection: ui.selection, tool: ui.tool, tab: ui.buildCategory, village: ui.villageTab }).toEqual(before);
    expect(pressed(/^Build/)).toBe('true');
  });

  it('is put back by Load in the middle of a game, and cleared by a new game', () => {
    const storage = memory();
    const store = new GameStore(createInitialState(3));
    renderGame(store);
    act(() => ui.select({ type: 'villager', id: 1 }));
    act(() => store.save(storage));
    act(() => ui.select(null));
    act(() => void store.load(storage));
    expect(ui.selection).toEqual({ type: 'villager', id: 1 });
    act(() => store.newGame('New', 4));
    expect(ui.selection).toBeNull();
  });
});

describe('saving by itself', () => {
  it('saves when the game is paused, once', () => {
    const storage = memory();
    const store = new GameStore(createInitialState(3));
    store.setSpeed('normal');
    const stop = startAutosave(store, storage);
    store.setSpeed('paused');
    expect(storage.writes()).toBe(1);
    store.setSpeed('paused');
    expect(storage.writes()).toBe(1);
    stop();
  });

  it('saves when the page is closed or hidden, only while the village is on screen', () => {
    const storage = memory();
    const store = new GameStore(createInitialState(3));
    const stop = saveWhenPageHides(store, storage);
    window.dispatchEvent(new Event('pagehide'));
    expect(storage.writes()).toBe(1);
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(storage.writes()).toBe(2);
    stop();
    window.dispatchEvent(new Event('pagehide'));
    expect(storage.writes()).toBe(2);
  });

  it('keeps a copy in the browser storage as the page hides, when the saves live elsewhere', () => {
    const store = new GameStore(createInitialState(3), memoryStorage());
    const stop = saveWhenPageHides(store);
    window.dispatchEvent(new Event('pagehide'));
    expect(listSaves(store.storage)).toHaveLength(1);
    expect(listSaves(browserStorage)).toHaveLength(1);
    stop();
  });
});
