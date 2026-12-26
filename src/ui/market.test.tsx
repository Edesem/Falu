// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup, within, act } from '@testing-library/react';
import { welcomeFamily } from '../sim/festival';
import { createFullVillage } from '../sim/state';
import { GameStore } from '../sim/store';
import { addFinishedChurch, addHeldFestival } from '../sim/testing/identity';
import balance from '../sim/balance.json';
import families from '../sim/families.json';
import { addBuilding } from '../sim/building';
import { BUILDING_SPECS } from '../sim/map';
import { advanceDay } from '../sim/tick';
import { openMarket, tradeLeft } from '../sim/market';
import { isMixedVillage } from '../sim/cultures';
import { fortuneOf } from '../sim/fortune';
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

/** Turns to a village's stall, or to the upgrades and hiring. */
const show = (name: RegExp) => fireEvent.click(screen.getByRole('tab', { name }));
const shop = () => show(/^Upgrades and hiring/);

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
    show(new RegExp(`^${store.state.neighbours[2].name}`));
    fireEvent.click(within(dialog).getByRole('button', { name: /^Sell 10 wood/ }));
    expect(store.state.resources.wood).toBe(wood - 10);
    fireEvent.click(screen.getByRole('button', { name: 'Close market' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(store.speed).toBe('normal');
  });
});

describe('MarketDay buying in bulk', () => {
  const open = () => {
    const store = new GameStore(village());
    openMarket(store.state);
    store.state.resources.coins = 5000;
    store.state.resources.stone = 0;
    return renderWith(<MarketDay />, store);
  };

  it('buys a bigger lot once one is picked, and keeps selling in tens', () => {
    const store = open();
    fireEvent.click(screen.getByRole('radio', { name: '50' }));
    fireEvent.click(screen.getByRole('button', { name: /^Buy 50 stone/ }));
    expect(store.state.resources.stone).toBe(50);
    expect(screen.getByRole('button', { name: /^Sell 10 stone/ })).toBeTruthy();
  });

  it('offers only what is left when that is less than the lot', () => {
    const store = open();
    act(() => {
      store.dispatch({ type: 'trade', neighbour: 0, resource: 'stone', amount: 40 });
    });
    const left = tradeLeft(store.state, 0, 'stone', 'buy');
    expect(left % 50).not.toBe(0);
    fireEvent.click(screen.getByRole('radio', { name: '50' }));
    for (let i = 0; i < Math.ceil(left / 50); i++) fireEvent.click(screen.getByRole('button', { name: /^Buy \d+ stone/ }));
    expect(tradeLeft(store.state, 0, 'stone', 'buy')).toBe(0);
  });

  it('shows what is left to buy and to sell apart', () => {
    open();
    const row = screen.getByRole('row', { name: /^Stone/ });
    expect(row.textContent).toMatch(/buy \d+/);
    expect(row.textContent).toMatch(/sell \d+/);
  });
});

describe('MarketDay neighbours', () => {
  it('tags a neighbour’s good or hard year', () => {
    const store = new GameStore(village());
    const seen = new Set<string>();
    for (let year = 0; year < 40 && seen.size < 2; year++) {
      store.state.day = 2 * balance.daysPerSeason + year * 4 * balance.daysPerSeason;
      const fortune = fortuneOf(store.state, 0);
      if (fortune === 'plain' || seen.has(fortune)) continue;
      seen.add(fortune);
      openMarket(store.state);
      renderWith(<MarketDay />, store);
      expect(screen.getByRole('dialog').textContent).toContain(fortune === 'good' ? '· good year' : '· hard year');
      cleanup();
    }
    expect(seen.size).toBe(2);
  });

  it('shows the friendship that today’s prices follow', () => {
    const store = new GameStore(village());
    openMarket(store.state);
    store.state.neighbours[0].friendship = 80; // won since the stalls opened
    renderWith(<MarketDay />, store);
    expect(screen.getByRole('dialog').textContent).toContain('strangers');
    expect(screen.getByRole('dialog').textContent).not.toContain('sworn friends');
  });

  it('lists every neighbour with its culture, size, personality and specialty', () => {
    const store = new GameStore(createFullVillage(4));
    store.state.neighbours = [
      { name: 'Nyírfalva', culture: 'hungarian', specialty: 'wood', personality: 'proud', size: 'small', x: 0, y: 0, radius: 6, foundOn: 0 },
      { name: 'Rosendorf', culture: 'saxon', specialty: 'cloth', personality: 'busy', size: 'large', x: 0, y: 0, radius: 6, foundOn: 0 },
    ];
    openMarket(store.state);
    renderWith(<MarketDay />, store);
    const dialog = screen.getByRole('dialog');
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      expect.stringContaining('Nyírfalva'),
      expect.stringContaining('Rosendorf'),
      'Upgrades and hiring',
    ]);
    expect(dialog.textContent).toMatch(/Hungarian \((Mezőség|Kalotaszeg|Székely|Szék|Maros-Küküllő)\) small village · proud · known for wood/);
    show(/^Rosendorf/);
    expect(dialog.textContent).toMatch(/Saxon market town · busy · known for cloth/);
  });
});

describe('MarketDay with a neighbour not yet found', () => {
  it('has no stall for it, and sells to the one shown', () => {
    const store = new GameStore(createFullVillage());
    store.state.neighbours = [
      { name: 'Nyírfalva', culture: 'hungarian', specialty: 'wood', personality: 'proud', size: 'small', x: 0, y: 0, radius: 6 },
      { name: 'Rosendorf', culture: 'saxon', specialty: 'cloth', personality: 'busy', size: 'large', x: 0, y: 0, radius: 6, foundOn: 0 },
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
    expect(screen.getByRole('dialog').textContent).toMatch(/Saxon market town|Saxon small village/);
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

  it('shows one village at a time', () => {
    const { store, dialog } = openedMarket();
    expect(within(dialog).getAllByRole('button', { name: /^Buy 10 wood/ })).toHaveLength(1);
    expect(screen.getByRole('tab', { selected: true }).textContent).toContain(store.state.neighbours[0].name);
  });

  it('moves between the villages with the arrow keys', () => {
    const { store } = openedMarket();
    fireEvent.keyDown(screen.getByRole('tab', { selected: true }), { key: 'ArrowDown' });
    expect(screen.getByRole('tab', { selected: true }).textContent).toContain(store.state.neighbours[1].name);
    expect(document.activeElement).toBe(screen.getByRole('tab', { selected: true }));
  });

  it('puts a coin on every price and a picture on every good', () => {
    const { dialog } = openedMarket();
    for (const b of within(dialog).getAllByRole('button', { name: /^(Buy|Sell) 10 / })) {
      expect(b.querySelector('.coin')).not.toBeNull();
    }
    const rows = within(dialog).getAllByRole('row').slice(1);
    expect(rows.length).toBeGreaterThan(5);
    for (const row of rows) expect(row.querySelector('.good-icon .icon')).not.toBeNull();
  });

  it('draws every good as an icon of its own, in one colour and at one size', () => {
    const { store, dialog } = openedMarket();
    // Bread, cheese and wine are only traded once they are learned.
    store.state.progression.taken.push(...Object.values(balance.products).flatMap((p) => ('learnedWith' in p ? [p.learnedWith] : [])));
    show(new RegExp(`^${store.state.neighbours[1].name}`));
    const plates = [...within(dialog).getByRole('table').querySelectorAll<HTMLElement>('.good-icon')];
    const goods = plates.map((plate) => plate.dataset.good);
    expect(goods).toEqual(expect.arrayContaining(['food', 'wood', 'cloth', 'wine', 'stone', 'cheese', 'palinka']));
    for (const plate of plates) {
      const svg = plate.querySelector('svg')!;
      expect(svg.getAttribute('width'), plate.dataset.good).toBe('18');
      expect(svg.getAttribute('fill'), plate.dataset.good).toBe('currentColor');
      expect(svg.querySelectorAll('[fill]'), plate.dataset.good).toHaveLength(0);
    }
    expect(new Set(plates.map((plate) => plate.querySelector('path')!.getAttribute('d'))).size).toBe(plates.length);
  });

  it('shows the purse with a coin and how much of each good you have', () => {
    const { store, dialog } = openedMarket();
    const purse = within(dialog).getByTestId('purse');
    expect(purse.textContent).toContain('500');
    expect(purse.querySelector('.coin')).not.toBeNull();
    const wood = within(dialog).getByRole('row', { name: /^Wood/ });
    expect(within(wood).getByTestId('have').textContent).toBe(String(Math.round(store.state.resources.wood)));
  });

  it('marks what the village has plenty of and what it wants', () => {
    const { store, dialog } = openedMarket();
    const { surplus, wants } = store.state.market!.neighbours[0];
    const rowOf = (good: string) => within(dialog).getByRole('row', { name: new RegExp(`^${good}`, 'i') });
    expect(within(rowOf(surplus)).getByText('Plenty')).toBeTruthy();
    expect(within(rowOf(wants)).getByText('Wanted')).toBeTruthy();
    expect(screen.getByRole('tab', { selected: true }).textContent).toMatch(/Has.*Wants/);
  });

  it('stars a price that no other village betters', () => {
    const { store, dialog } = openedMarket();
    // Only this village wants wood, so it alone pays the most for it.
    store.state.market!.neighbours.forEach((n, i) => Object.assign(n, { surplus: 'reed', wants: i === 0 ? 'wood' : 'clay' }));
    store.state.neighbours.forEach((n) => (n.culture = 'saxon'));
    act(() => void store.setSpeed('paused'));
    expect(within(dialog).getByRole('button', { name: /^Sell 10 wood .*best price/ })).toBeTruthy();
    expect(within(dialog).queryByRole('button', { name: /^Sell 10 clay .*best price/ })).toBeNull();
  });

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
    for (let k = 0; k < 4 && !(sell() as HTMLButtonElement).disabled; k++) fireEvent.click(sell());
    expect((sell() as HTMLButtonElement).disabled).toBe(true);
    expect(within(dialog).getAllByText('sell 0').length).toBe(1);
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
    for (const tab of screen.getAllByRole('tab').slice(0, -1)) {
      fireEvent.click(tab);
      expect((within(dialog).getByRole('button', { name: /^Sell 10 wood/ }) as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it('explains that sell prices fall as the stores fill', () => {
    const store = new GameStore(village());
    while (store.state.day < MARKET) advanceDay(store.state);
    store.state.summary = undefined;
    renderWith(<MarketDay />, store);
    expect(screen.getByRole('dialog').textContent).not.toMatch(/stores fill/i);
    fireEvent.click(screen.getByRole('button', { name: 'How prices work' }));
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
    shop();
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

describe('MarketDay low stocks', () => {
  function stocked(prepare: (store: GameStore) => void = () => {}) {
    const store = new GameStore(village());
    while (store.state.day < MARKET) advanceDay(store.state);
    store.state.summary = undefined;
    Object.assign(store.state.resources, { coins: 500, food: 300, wood: 300, reed: 60, clay: 60, stone: 60 });
    prepare(store);
    renderWith(<MarketDay />, store);
    return store;
  }
  const strip = () => screen.getByTestId('low-stocks');

  it('lists nothing while the village has enough', () => {
    stocked();
    expect(strip().textContent).toBe('');
  });

  it('names what you are low on, with how much you have and why', () => {
    stocked((s) => (s.state.resources.reed = 3));
    const chip = within(strip()).getByRole('button', { name: /^Low on Reed: you have 3, a house needs \d+/ });
    expect(chip.querySelector('.good-icon .icon')).not.toBeNull();
    expect(chip.textContent).toBe('3');
    const row = within(screen.getByRole('dialog')).getByRole('row', { name: /^Reed/ });
    expect(within(row).getByTestId('have').className).toContain('low');
  });

  it('warns as soon as a sale leaves you short', () => {
    stocked((s) => (s.state.resources.reed = BUILDING_SPECS.house.cost.reed! + 2));
    expect(strip().textContent).toBe('');
    fireEvent.click(screen.getByRole('button', { name: /^Sell 10 reed/ }));
    expect(within(strip()).getByRole('button', { name: new RegExp(`^Low on Reed: you have ${BUILDING_SPECS.house.cost.reed! - 8},`) })).toBeTruthy();
  });

  it('takes you to the village that sells it cheapest', () => {
    const store = stocked((s) => (s.state.resources.stone = 2));
    // Only the last village has plenty of stone, so it sells it cheapest.
    store.state.market!.neighbours.forEach((n, i) => Object.assign(n, { surplus: i === 2 ? 'stone' : 'food', wants: 'wood' }));
    store.state.neighbours.forEach((n) => (n.culture = 'saxon'));
    fireEvent.click(within(strip()).getByRole('button', { name: /^Low on Stone/ }));
    expect(screen.getByRole('tab', { selected: true }).textContent).toContain(store.state.neighbours[2].name);
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^Buy 10 stone/);
  });

  it('marks the row it brings you to', () => {
    stocked((s) => (s.state.resources.stone = 2));
    fireEvent.click(within(strip()).getByRole('button', { name: /^Low on Stone/ }));
    expect(within(screen.getByRole('dialog')).getByRole('row', { name: /^Stone/ }).className).toContain('sought');
  });

  it('leaves no row marked on the next market day (#935)', () => {
    const store = stocked((s) => (s.state.resources.stone = 2));
    fireEvent.click(within(strip()).getByRole('button', { name: /^Low on Stone/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Close market' }));
    act(() => {
      openMarket(store.state);
      store.dispatch({ type: 'closeMarket' });
      openMarket(store.state);
      store.elapse(0);
      store.dispatch({ type: 'trade', neighbour: 0, resource: 'wood', amount: -10 });
    });
    expect(within(screen.getByRole('dialog')).getByRole('row', { name: /^Stone/ }).className).not.toContain('sought');
  });

  it('cannot be pressed when no village will trade the good any more', () => {
    stocked((s) => {
      s.state.resources.reed = 3;
      s.state.market!.neighbours.forEach((n) => (n.traded.reed = 1000));
    });
    const chip = within(strip()).getByRole('button', { name: /^Low on Reed.*no village has any left to trade/ });
    expect((chip as HTMLButtonElement).disabled).toBe(true);
  });

  it('says aloud which goods a village has and wants', () => {
    const store = stocked();
    const { surplus, wants } = store.state.market!.neighbours[0];
    const tab = screen.getByRole('tab', { selected: true });
    expect(within(tab).getByRole('img', { name: new RegExp(surplus, 'i') })).toBeTruthy();
    expect(within(tab).getByRole('img', { name: new RegExp(wants, 'i') })).toBeTruthy();
  });
});

describe('MarketDay: going between', () => {
  const mixed = () => {
    const store = new GameStore(village());
    while (!isMixedVillage(store.state)) {
      welcomeFamily(store.state, { surname: `Pop${store.state.families.length}`, culture: 'romanian', trade: ['farmer'], tradeSkill: 0.1, color: '#000', members: Array.from({ length: 4 }, (_, i) => ({ name: `M${i}`, age: 30 })) });
    }
    store.state.neighbours.forEach((n) => (n.friendship = balance.regional.broker.from));
    openMarket(store.state);
    return store;
  };

  it('offers a deal by the two names, once', () => {
    const store = renderWith(<MarketDay />, mixed());
    shop();
    const [a, b] = store.state.neighbours.map((n) => n.name);
    const offer = screen.getByRole('button', { name: /^Carry a deal between/ });
    expect(offer.textContent).toContain(a);
    expect(offer.textContent).toContain(b);
    fireEvent.click(offer);
    expect(store.state.regional?.deal).toBeDefined();
    expect((screen.getByRole('button', { name: /^Carry a deal between/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('offers nothing to a village of one people', () => {
    const store = new GameStore(village());
    openMarket(store.state);
    renderWith(<MarketDay />, store);
    shop();
    expect(screen.queryByRole('button', { name: /^Carry a deal/ })).toBeNull();
  });
});

describe('MarketDay with everything learned', () => {
  it('lists all 14 goods', () => {
    const store = new GameStore(village());
    store.state.progression.taken.push(...Object.values(balance.products).flatMap((p) => ('learnedWith' in p ? [p.learnedWith] : [])));
    openMarket(store.state);
    renderWith(<MarketDay />, store);
    expect(within(screen.getByRole('table')).getAllByRole('rowheader')).toHaveLength(14);
  });
});
