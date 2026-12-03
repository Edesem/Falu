// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { welcomeFamily } from '../sim/festival';
import { GameStore } from '../sim/store';
import { advanceDay } from '../sim/tick';
import { GameProvider } from './useGame';
import { UiProvider } from './uiState';
import { MarketDay } from './MarketDay';
import { VillagePanel } from './VillagePanel';

afterEach(cleanup);

function renderWith(ui: React.ReactNode, store = new GameStore()) {
  render(
    <GameProvider store={store}>
      <UiProvider>{ui}</UiProvider>
    </GameProvider>,
  );
  return store;
}

describe('MarketDay', () => {
  it('opens on market day with the three neighbours and lets you sell', () => {
    const store = new GameStore();
    while (store.state.day < 15) advanceDay(store.state);
    store.state.summary = undefined;
    renderWith(<MarketDay />, store);
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toMatch(/Saxon market town/);
    const wood = store.state.resources.wood;
    fireEvent.click(within(dialog).getAllByRole('button', { name: 'Sell 10 wood' })[2]);
    expect(store.state.resources.wood).toBe(wood - 10);
    fireEvent.click(screen.getByRole('button', { name: 'Close market' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(store.speed).toBe('normal');
  });
});

describe('VillagePanel', () => {
  it('shows the culture mix and claims an identity at 60%', () => {
    const store = new GameStore();
    welcomeFamily(store.state, {
      surname: 'Halász',
      culture: 'hungarian',
      trade: ['fisher'],
      tradeSkill: 0.1,
      color: '#000',
      members: [1, 2, 3, 4].map((i) => ({ name: `M${i}`, age: 30 })),
    });
    renderWith(<VillagePanel />, store);
    expect(screen.getByText(/Hungarian 67%/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Claim Hungarian identity' }));
    expect(store.state.identity).toBe('hungarian');
  });
});
