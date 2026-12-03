// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { GameStore } from '../sim/store';
import { advanceDay } from '../sim/tick';
import { GameProvider } from './useGame';
import { SeasonSummary } from './SeasonSummary';

afterEach(cleanup);

function renderWith(ui: React.ReactNode, store = new GameStore()) {
  render(<GameProvider store={store}>{ui}</GameProvider>);
  return store;
}

describe('SeasonSummary', () => {
  it('shows at a season change and continues the game when closed', () => {
    const store = new GameStore();
    for (let i = 0; i < 30; i++) advanceDay(store.state);
    renderWith(<SeasonSummary />, store);
    expect(screen.getByRole('dialog').textContent).toMatch(/Summer, Year 1/);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(store.state.summary).toBeUndefined();
    expect(store.speed).toBe('normal');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('continues at the speed the game had before the season ended', () => {
    const store = new GameStore();
    store.setSpeed('fast');
    while (!store.state.summary) store.elapse(1000);
    expect(store.speed).toBe('paused');
    renderWith(<SeasonSummary />, store);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(store.speed).toBe('fast');
  });
});
