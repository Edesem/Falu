// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup, within, act } from '@testing-library/react';
import { welcomeFamily } from '../sim/festival';
import { createFullVillage } from '../sim/state';
import { GameStore } from '../sim/store';
import { addFinishedChurch, addHeldFestival } from '../sim/testing/identity';
import balance from '../sim/balance.json';
import families from '../sim/families.json';
import { addBuilding } from '../sim/building';
import { advanceDay } from '../sim/tick';
import { openMarket } from '../sim/market';
import { GameProvider } from './useGame';
import { UiProvider, useUi } from './uiState';
import { MarketDay } from './MarketDay';
import { openVillageTab } from './testing/villageTab';
import { VillagePanel } from './VillagePanel';
import { FESTIVALS, festivalById, setFestivalCalendar } from '../sim/festival';
import { harvestOnly } from '../sim/testing/harvestOnly';
import { knownNeighbours } from '../sim/testing/knownNeighbours';

const village = () => knownNeighbours(createFullVillage());

harvestOnly();

afterEach(cleanup);

function renderWith(ui: React.ReactNode, store = new GameStore(village())) {
  render(
    <GameProvider store={store}>
      <UiProvider>{ui}</UiProvider>
    </GameProvider>,
  );
  return store;
}

/** The day the market opens (calendar days count from 1). */
const MARKET = balance.market.daysOfSeason[0] - 1;

describe('MarketDay', () => {
  it('opens on market day with each neighbour and lets you sell', () => {
    const store = new GameStore(village());
    while (store.state.day < MARKET) advanceDay(store.state);
    store.state.events.pending = undefined; // a card opened on the way
    store.state.summary = undefined;
    renderWith(<MarketDay />, store);
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toMatch(/Saxon market town/);
    const wood = store.state.resources.wood;
    fireEvent.click(within(dialog).getAllByRole('button', { name: /^Sell 10 wood/ })[2]);
    expect(store.state.resources.wood).toBe(wood - 10);
    fireEvent.click(screen.getByRole('button', { name: 'Close market' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(store.speed).toBe('normal');
  });
});

describe('MarketDay neighbours', () => {
  it('lists every neighbour with its culture, size, personality and specialty', () => {
    const store = new GameStore(createFullVillage(4));
    store.state.neighbours = [
      { name: 'Nyírfalva', culture: 'hungarian', specialty: 'wood', personality: 'proud', size: 'small', x: 0, y: 0, foundOn: 0 },
      { name: 'Rosendorf', culture: 'saxon', specialty: 'cloth', personality: 'busy', size: 'large', x: 0, y: 0, foundOn: 0 },
    ];
    openMarket(store.state);
    renderWith(<MarketDay />, store);
    const text = screen.getByRole('dialog').textContent;
    expect(text).toMatch(/Nyírfalva.*Hungarian small village · proud · known for wood/);
    expect(text).toMatch(/Rosendorf.*Saxon market town · busy · known for cloth/);
  });
});

describe('MarketDay with a neighbour not yet found', () => {
  it('has no stall for it, and sells to the one shown', () => {
    const store = new GameStore(createFullVillage());
    store.state.neighbours = [
      { name: 'Nyírfalva', culture: 'hungarian', specialty: 'wood', personality: 'proud', size: 'small', x: 0, y: 0 },
      { name: 'Rosendorf', culture: 'saxon', specialty: 'cloth', personality: 'busy', size: 'large', x: 0, y: 0, foundOn: 0 },
    ];
    openMarket(store.state);
    renderWith(<MarketDay />, store);
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).not.toMatch(/Nyírfalva/);
    const wood = store.state.resources.wood;
    fireEvent.click(within(dialog).getByRole('button', { name: /^Sell 10 wood/ }));
    expect(store.state.resources.wood).toBe(wood - 10);
  });
});

describe('MarketDay after a spring festival', () => {
  beforeEach(() => setFestivalCalendar(FESTIVALS));

  it('waits for the result card to be dismissed, then opens', () => {
    const store = new GameStore(village());
    while (store.state.day < MARKET) advanceDay(store.state);
    store.state.events.pending = undefined; // a card opened on the way
    expect(store.state.festival.result?.id).toBe(festivalById('easter').id);
    renderWith(<MarketDay />, store);
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => void store.dispatch({ type: 'dismissFestival' }));
    expect(screen.getByRole('dialog').textContent).toMatch(/Saxon market town/);
  });
});

describe('MarketDay readability', () => {
  function openedMarket() {
    const store = new GameStore(village());
    while (store.state.day < MARKET) advanceDay(store.state);
    store.state.summary = undefined;
    store.state.resources.coins = 500;
    renderWith(<MarketDay />, store);
    return { store, dialog: screen.getByRole('dialog') };
  }

  it('shows whole-coin totals: buying as a red minus, selling as a green plus', () => {
    const { dialog } = openedMarket();
    const buy = within(dialog).getAllByRole('button', { name: /^Buy 10 wood/ })[0];
    const sell = within(dialog).getAllByRole('button', { name: /^Sell 10 wood/ })[0];
    expect(buy.textContent).toMatch(/^−\d+$/);
    expect(sell.textContent).toMatch(/^\+\d+$/);
    expect(buy.className).toContain('buy');
    expect(sell.className).toContain('sell');
  });

  it('disables a good once the neighbour will trade no more of it, without a notice', () => {
    const { dialog } = openedMarket();
    const sell = () => within(dialog).getAllByRole('button', { name: /^Sell 10 food/ })[0];
    for (let k = 0; k < 4; k++) fireEvent.click(sell());
    expect((sell() as HTMLButtonElement).disabled).toBe(true);
    expect(within(dialog).getAllByText('0 left').length).toBe(1);
  });

  it('keeps a notice line in the layout even when there is nothing to say', () => {
    const { dialog } = openedMarket();
    expect(dialog.querySelector('.market-notice')).not.toBeNull();
  });
});

describe('VillagePanel', () => {
  it('shows the culture mix and claims an identity at 60%', () => {
    const store = new GameStore(village());
    welcomeFamily(store.state, {
      surname: 'Halász',
      culture: 'hungarian',
      trade: ['fisher'],
      tradeSkill: 0.1,
      color: '#000',
      members: [1, 2, 3, 4].map((i) => ({ name: `M${i}`, age: 30 })),
    });
    addFinishedChurch(store.state, 'reformedChurch');
    addHeldFestival(store.state);
    renderWith(<VillagePanel />, store);
    openVillageTab('People');
    expect(screen.getByRole('progressbar', { name: 'Hungarian' }).getAttribute('aria-valuetext')).toBe('67%');
    fireEvent.click(screen.getByRole('button', { name: 'Claim Hungarian identity' }));
    expect(store.state.identity).toBe('hungarian');
  });
});

describe('MarketDay notices', () => {
  function Raise({ text }: { text: string }) {
    const ui = useUi();
    return <button onClick={() => ui.notify(text)}>raise</button>;
  }

  it('does not show a stale notice from elsewhere when market day opens', () => {
    const store = new GameStore(village());
    while (store.state.day < MARKET - 1) advanceDay(store.state);
    store.state.summary = undefined;
    renderWith(
      <>
        <Raise text="Not enough wood" />
        <MarketDay />
      </>,
      store,
    );
    fireEvent.click(screen.getByRole('button', { name: 'raise' }));
    act(() => {
      store.speed = 'normal';
      while (!store.state.market?.open) {
        store.elapse(10_000);
        if (!store.state.events.pending) continue;
        store.dispatch({ type: 'answerEvent', option: 1 }); // an event card on the way stops the clock
        store.resume();
      }
      store.state.summary = undefined;
      store.speed = 'paused';
      store.elapse(0);
    });
    expect(screen.getByRole('dialog').textContent).not.toMatch(/Not enough wood/);
  });

  it('does not show a notice raised while a season summary hid the open market', () => {
    const store = new GameStore(village());
    while (store.state.day < MARKET) advanceDay(store.state);
    expect(store.state.market?.open).toBe(true);
    store.state.summary = { ...(store.state.summary ?? ({} as never)) };
    renderWith(
      <>
        <Raise text="Not enough wood" />
        <MarketDay />
      </>,
      store,
    );
    fireEvent.click(screen.getByRole('button', { name: 'raise' }));
    act(() => {
      store.state.summary = undefined;
      store.setSpeed('paused');
    });
    expect(screen.getByRole('dialog').textContent).not.toMatch(/Not enough wood/);
  });

  it('disables Sell when you hold fewer than a full lot, instead of previewing a sale it would refuse', () => {
    const store = new GameStore(village());
    while (store.state.day < MARKET) advanceDay(store.state);
    store.state.summary = undefined;
    store.state.resources.wood = 3;
    renderWith(<MarketDay />, store);
    const dialog = screen.getByRole('dialog');
    for (const b of within(dialog).getAllByRole('button', { name: /^Sell 10 wood/ })) {
      expect((b as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it('explains that sell prices fall as the stores fill', () => {
    const store = new GameStore(village());
    while (store.state.day < MARKET) advanceDay(store.state);
    store.state.summary = undefined;
    renderWith(<MarketDay />, store);
    expect(screen.getByRole('dialog').textContent).toMatch(/stores fill|full stores/i);
  });
});

describe('MarketDay hiring', () => {
  function marketWith(prepare: (store: GameStore) => void) {
    const store = new GameStore(village());
    while (store.state.day < MARKET) advanceDay(store.state);
    store.state.summary = undefined;
    store.state.resources.coins = 500;
    store.state.progression.taken.push('embroidery');
    // Fill every empty house, so each test says for itself whether one is free.
    store.state.buildings.filter((b) => b.kind === 'house' && b.familyId === undefined).forEach((b) => (b.familyId = -1));
    prepare(store);
    renderWith(<MarketDay />, store);
    return screen.getByRole('button', { name: /^Hire an embroiderer family/ }) as HTMLButtonElement;
  }
  const emptyHouse = (store: GameStore) => addBuilding(store.state, 'house', { x: 20, y: 20, rot: 0 }, { done: true });

  it('can be clicked with an empty house, the coins and a craftsperson to come', () => {
    const hire = marketWith(emptyHouse);
    expect(hire.disabled).toBe(false);
  });

  it('says "a" before a trade that starts with a consonant', () => {
    marketWith((store) => {
      emptyHouse(store);
      store.state.progression.taken.push('bakery');
    });
    expect(screen.getByRole('button', { name: /^Hire a baker family/ })).toBeTruthy();
  });

  it('is disabled with no empty house, and says why', () => {
    const hire = marketWith(() => {});
    expect(hire.disabled).toBe(true);
    expect(hire.textContent).toMatch(/No empty house/);
  });

  it('is disabled when no craftsperson of the trade is left, and says why', () => {
    const hire = marketWith((store) => {
      emptyHouse(store);
      const surnames = Object.values(families.surnames).flat().filter((x) => x.trade.includes('embroiderer'));
      for (const x of surnames) store.state.families.push({ ...store.state.families[0], id: -1, surname: x.surname });
    });
    expect(hire.disabled).toBe(true);
    expect(hire.textContent).toMatch(/No craftsperson of that trade is left/);
  });

  it('is disabled when coins are short, and says why', () => {
    const hire = marketWith((store) => {
      emptyHouse(store);
      store.state.resources.coins = 0;
    });
    expect(hire.disabled).toBe(true);
    expect(hire.textContent).toMatch(/Not enough coins/);
  });
});
