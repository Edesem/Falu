// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import balance from '../sim/balance.json';
import { addBuilding } from '../sim/building';
import { createFullVillage } from '../sim/state';
import { GameStore } from '../sim/store';
import { Inspector } from './Inspector';
import { TopBar } from './TopBar';
import { UiProvider, useUi } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

const B = balance as unknown as { products: Record<string, unknown>; workshops: Record<string, unknown> };

function Select({ id }: { id: number }) {
  const { select } = useUi();
  useEffect(() => select({ type: 'building', id }), [id, select]);
  return null;
}

beforeEach(() => {
  B.products.bread = { name: 'Bread', spoilagePerDay: 0.01, shown: true, learnedWith: 'kitchenGarden' };
  B.products.flour = { name: 'Flour', spoilagePerDay: 0.001, shown: false };
  B.workshops.spinner = { inputs: { flour: 1 }, outputs: { bread: 1 } };
});
afterEach(() => {
  delete B.products.bread;
  delete B.products.flour;
  delete B.workshops.spinner;
});

describe('products in the UI', () => {
  it('the top bar shows a learned product, not an intermediate or an unlearned one', () => {
    const store = new GameStore();
    store.state.progression.taken.push('kitchenGarden');
    store.state.products.bread = 7;
    render(
      <GameProvider store={store}>
        <UiProvider>
          <TopBar />
        </UiProvider>
      </GameProvider>,
    );
    expect(screen.getByTestId('res-bread').textContent).toMatch(/Bread\s*7/);
    expect(screen.queryByTestId('res-flour')).toBeNull();
  });

  it('a workshop card says why the workers idle', () => {
    const store = new GameStore();
    const b = store.state.buildings[0];
    b.kind = 'spinningHouse';
    b.done = true;
    store.state.day = 3 * balance.daysPerSeason; // winter: the spinners' season
    store.state.villagers[0].job = 'spinner';
    render(
      <GameProvider store={store}>
        <UiProvider>
          <Select id={b.id} />
          <Inspector />
        </UiProvider>
      </GameProvider>,
    );
    expect(screen.getByText(/no flour/i)).toBeTruthy();
  });
});

describe('the dairy card', () => {
  it('shows the region bonus and says when it applies to this village', () => {
    const store = new GameStore();
    const b = store.state.buildings[0];
    b.kind = 'dairy';
    b.done = true;
    store.state.location = 'Székelyföld';
    render(
      <GameProvider store={store}>
        <UiProvider>
          <Select id={b.id} />
          <Inspector />
        </UiProvider>
      </GameProvider>,
    );
    expect(screen.getByText(/Székelyföld: 25% more per batch \(this village\)/)).toBeTruthy();
  });

  it('lists what a batch makes in this village, the region bonus counted', () => {
    const store = new GameStore();
    const b = store.state.buildings[0];
    b.kind = 'dairy';
    b.done = true;
    store.state.location = 'Székelyföld';
    render(
      <GameProvider store={store}>
        <UiProvider>
          <Select id={b.id} />
          <Inspector />
        </UiProvider>
      </GameProvider>,
    );
    expect(screen.getByText(/4 milk/i).textContent).toMatch(/1\.25 cheese/i);
  });
});

describe('the vineyard card', () => {
  function card(builtDay: number, cellar?: { wine: number; quality: number }) {
    const store = new GameStore();
    store.state.day = 400;
    if (cellar) Object.assign(store.state, { products: { wine: cellar.wine }, wineQuality: cellar.quality });
    const b = addBuilding(store.state, 'vineyard', { x: 14, y: 14, rot: 0 }, { done: true });
    b.built = { day: builtDay };
    render(
      <GameProvider store={store}>
        <UiProvider>
          <Select id={b.id} />
          <Inspector />
        </UiProvider>
      </GameProvider>,
    );
    return screen.queryByTestId('vines');
  }

  it('says that young vines give poor wine, and for how long', () => {
    expect(card(400)?.textContent).toMatch(/poor wine.*\d+ more days/i);
  });

  it('says how much of the wine in store is from old vines', () => {
    expect(card(0, { wine: 12, quality: 0.25 })?.textContent).toMatch(/store.*25% from old vines.*no fame/i);
  });

  it('does not show the quality that wins fame when the wine falls just short of it (#929)', () => {
    expect(card(0, { wine: 12, quality: 0.497 })?.textContent).toMatch(/49% from old vines.*no fame/i);
  });

  it('shows a whole percentage as it is', () => {
    expect(card(0, { wine: 12, quality: 0.57 })?.textContent).toMatch(/57% from old vines/i);
  });

  it('says nothing of a cellar with no wine in it', () => {
    expect(card(0, { wine: 0, quality: 0.25 })?.textContent).not.toMatch(/store/i);
  });

  it('says that old vines give good wine', () => {
    expect(card(0)?.textContent).toMatch(/good wine/i);
  });
});

describe('salt', () => {
  it('is never shown rounded up past what a choice can spend', () => {
    const store = new GameStore(createFullVillage());
    store.state.progression.taken.push('saltWorks');
    store.state.products.salt = 7.9;
    render(
      <GameProvider store={store}>
        <UiProvider>
          <TopBar />
        </UiProvider>
      </GameProvider>,
    );
    expect(screen.getByTestId('res-salt').textContent).toMatch(/Salt\s*7/);
  });

  it('says on the works’ card that it preserves food', () => {
    const store = new GameStore(createFullVillage());
    const works = addBuilding(store.state, 'saltWorks', { x: 20, y: 20, rot: 0 }, { done: true });
    render(
      <GameProvider store={store}>
        <UiProvider>
          <Select id={works.id} />
          <Inspector />
        </UiProvider>
      </GameProvider>,
    );
    expect(screen.getByText(/saves half of the food that would spoil/i)).toBeTruthy();
  });
});
