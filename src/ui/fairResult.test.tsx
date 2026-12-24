// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import balance from '../sim/balance.json';
import { YEAR_DAYS } from '../sim/calendar';
import { openMarket } from '../sim/market';
import { DANCE } from '../sim/regionalFair';
import { createFullVillage, type GameState } from '../sim/state';
import { GameStore } from '../sim/store';
import { knownNeighbours } from '../sim/testing/knownNeighbours';
import { FairResult } from './FairResult';
import { FestivalPanel } from './FestivalPanel';
import { MarketDay } from './MarketDay';
import { RegionPanel } from './RegionPanel';
import { Settlers } from './Settlers';
import { UiProvider } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

function show(ui: React.ReactNode, prepare: (s: GameState) => void = () => {}) {
  const s = knownNeighbours(createFullVillage());
  s.day = YEAR_DAYS + balance.daysPerSeason;
  s.products = { ...s.products, cheese: 20 };
  prepare(s);
  const store = new GameStore(s);
  render(
    <GameProvider store={store}>
      <UiProvider>{ui}</UiProvider>
    </GameProvider>,
  );
  return store;
}

describe('the fair in the Region panel', () => {
  it('says where and when, and enters and withdraws a contest', () => {
    const store = show(<RegionPanel />);
    const fair = screen.getByTestId('fair');
    expect(fair.textContent).toContain(`in ${balance.regional.fair.day - 1} days`);
    expect(fair.textContent).toContain(store.state.neighbours[0].name.replace(/^The /, 'the '));
    fireEvent.click(within(fair).getByRole('button', { name: 'Enter the cheese' }));
    expect(store.state.regional?.entries).toEqual(['cheese']);
    fireEvent.click(within(fair).getByRole('button', { name: 'Withdraw the cheese' }));
    expect(store.state.regional?.entries).toEqual([]);
    expect(within(fair).getByRole('button', { name: 'Enter the dance' })).toBeTruthy();
  });

  it('shows nothing with competition off', () => {
    show(<RegionPanel />, (s) => (s.settings.competition = 'off'));
    expect(screen.queryByTestId('fair')).toBeNull();
  });

  it('is named in the festival panel', () => {
    show(<FestivalPanel />);
    expect(document.body.textContent).toMatch(/Regional fair at .+ in 9 days/);
  });
});

describe('the market rights on screen', () => {
  const atHome = (s: GameState) => {
    s.settings.competition = 'ambitious';
    s.regional = { rights: 'you' };
  };

  it('names the holder and the home fair in the Region panel', () => {
    show(<RegionPanel />, atHome);
    expect(screen.getByTestId('fair').textContent).toContain('In our village in');
    expect(screen.getByText('Our village holds the market rights.')).toBeTruthy();
  });

  it('titles the home market as the fair', () => {
    show(<MarketDay />, (s) => {
      atHome(s);
      openMarket(s);
      s.market!.fair = true;
    });
    expect(screen.getByRole('heading', { name: 'The regional fair' })).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'The regional fair' })).toBeTruthy();
  });

  it('lists how the villages stood on the card', () => {
    show(<FairResult />, (s) => {
      s.regional = { rights: 0, card: { day: s.day - 1, year: 2, host: 'you', results: [{ contest: 'cheese', score: 90, place: 1, of: 4, winner: -1, winnerScore: 90 }], standings: [{ who: 0, score: 140 }, { who: 'you', score: 135 }] } };
    });
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Held in our village.');
    expect(within(dialog).getByTestId('standings').textContent).toContain('135');
    expect(dialog.textContent).toMatch(/holds the market rights/);
  });
});

describe('the fair result card', () => {
  const card = (s: GameState) =>
    (s.regional = {
      card: {
        day: s.day - 1,
        year: 2,
        host: 0,
        results: [
          { contest: 'cheese', score: 90, place: 1, of: 4, winner: -1, winnerScore: 90 },
          { contest: DANCE, score: 50, place: 3, of: 4, winner: 1, winnerScore: 70 },
        ],
      },
    });

  it('tells each contest and closes', () => {
    const store = show(<FairResult />, card);
    const rows = within(screen.getByRole('dialog')).getAllByRole('listitem').map((li) => li.textContent);
    expect(rows[0]).toMatch(/cheese.*won/i);
    expect(rows[1]).toContain('3rd of 4');
    expect(rows[1]).toContain(store.state.neighbours[1].name.replace(/^The /, 'the '));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(store.speed).toBe('normal');
  });

  it('comes before the market window', () => {
    show(<MarketDay />, (s) => {
      card(s);
      openMarket(s);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('waits while a season card is open', () => {
    show(<FairResult />, (s) => {
      card(s);
      s.summary = { year: 2, season: 'summer', food: 1, wood: 1, stone: 1, people: 1, peopleChange: 0, next: 'n', story: 's' };
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('a courted family', () => {
  it('says who else has asked them, and by when to answer', () => {
    show(<Settlers />, (s) => {
      s.settlers = { surname: 'Pop', culture: 'romanian', trade: ['farmer'], tradeSkill: 0.1, color: '#000', members: [{ name: 'Ana', age: 30 }] };
      s.regional = { courted: { surname: 'Pop', neighbour: 0, until: s.day + 3 } };
    });
    expect(document.body.textContent).toMatch(/has invited them too.*3 days/);
    fireEvent.click(screen.getByRole('button', { name: /minimi/i }));
    expect(document.body.textContent).toMatch(/3 days to answer/);
  });
});
