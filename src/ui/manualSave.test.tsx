// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createInitialState } from '../sim/state';
import { GameStore } from '../sim/store';
import { startAutosave } from './autosave';
import { TopBar } from './TopBar';
import { UiProvider } from './uiState';
import { GameProvider } from './useGame';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const openMenu = () => click('Menu');
const loadButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Load' });

describe('Save and Load in the menu', () => {
  it('keep a checkpoint that pausing does not replace', () => {
    const store = new GameStore(createInitialState(3));
    const stop = startAutosave(store);
    render(
      <GameProvider store={store}>
        <UiProvider>
          <TopBar onNewGame={() => {}} />
        </UiProvider>
      </GameProvider>,
    );
    openMenu();
    expect(loadButton().disabled).toBe(true);
    act(() => void (store.state.resources.wood = 11));
    click('Save');
    act(() => {
      store.setSpeed('normal');
      store.state.resources.wood = 99;
      store.setSpeed('paused');
    });
    openMenu();
    expect(loadButton().disabled).toBe(false);
    click('Load');
    expect(store.state.resources.wood).toBe(11);
    stop();
  });
});
