// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import balance from '../sim/balance.json';
import { openMarket, poorSeason } from '../sim/market';
import { createFullVillage, type GameState } from '../sim/state';
import { GameStore } from '../sim/store';
import { MarketDay } from './MarketDay';
import { openVillageTab } from './testing/villageTab';
import { GameProvider } from './useGame';
import { UiProvider } from './uiState';
import { VillagePanel } from './VillagePanel';

afterEach(cleanup);

function show(ui: React.ReactNode, change: (s: GameState) => void = () => {}) {
  const state = createFullVillage();
  change(state);
  const store = new GameStore(state);
  render(
    <GameProvider store={store}>
      <UiProvider>{ui}</UiProvider>
    </GameProvider>,
  );
  return store;
}

const marketIn = (poor: boolean) => (s: GameState) => {
  let season = balance.market.poorSeason.fromSeason;
  while (poorSeason({ ...s, day: season * balance.daysPerSeason }) !== poor) season++;
  s.day = season * balance.daysPerSeason + balance.market.daysOfSeason[0] - 1;
  openMarket(s);
};

describe('market day in a Roma village', () => {
  it('says when the season is poor, and by how much prices are down', () => {
    show(<MarketDay />, marketIn(true));
    expect(screen.getByTestId('poor-season').textContent).toMatch(/poor season.*\d+% less/i);
  });

  it('says nothing of it in any other season', () => {
    show(<MarketDay />, marketIn(false));
    expect(screen.queryByTestId('poor-season')).toBeNull();
  });

  it('lets a Roma musician be hired out, once', () => {
    const store = show(<MarketDay />, marketIn(false));
    const coins = store.state.resources.coins;
    fireEvent.click(screen.getByRole('tab', { name: /Upgrades and hiring/ }));
    fireEvent.click(screen.getByRole('button', { name: /Send a Roma musician/ }));
    expect(store.state.resources.coins).toBe(coins + balance.market.band.coins);
    expect((screen.getByRole('button', { name: /Send a Roma musician/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('offers no band to a village without a Roma musician', () => {
    show(<MarketDay />, (s) => {
      s.villagers.forEach((v) => v.job === 'musician' && (v.job = 'idle'));
      marketIn(false)(s);
    });
    fireEvent.click(screen.getByRole('tab', { name: /Upgrades and hiring/ }));
    expect(screen.queryByRole('button', { name: /Send a Roma musician/ })).toBeNull();
  });
});

describe('village perks', () => {
  it('lists what the Roma band adds to the feast', () => {
    show(<VillagePanel />);
    openVillageTab('People');
    expect(screen.getByRole('list', { name: 'Perks' }).textContent).toMatch(/Feast food counts for more.*Roma.*\+25%/);
  });
});
