// @vitest-environment jsdom
import { render, screen, cleanup } from '@testing-library/react';
import { createInitialState } from '../sim/state';
import { GameStore } from '../sim/store';
import { GameProvider } from './useGame';
import { UiProvider } from './uiState';
import { TopBar } from './TopBar';

afterEach(cleanup);

const play = () => screen.getByRole('button', { name: 'Normal' }) as HTMLButtonElement;

function setup(pending: boolean) {
  const store = new GameStore(createInitialState(1));
  if (pending) store.state.events.pending = { id: 'pedlar-seed', day: 0 };
  render(<GameProvider store={store}><UiProvider><TopBar /></UiProvider></GameProvider>);
}

describe('speed buttons with an event card open', () => {
  it('shuts play and says why', () => {
    setup(true);
    expect(play().disabled).toBe(true);
    expect(play().title).toBe('Answer the card first');
  });

  it('leaves play open otherwise', () => {
    setup(false);
    expect(play().disabled).toBe(false);
  });
});
