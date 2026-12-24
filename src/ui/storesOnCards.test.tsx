// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import balance from '../sim/balance.json';
import { addBuilding } from '../sim/building';
import { YEAR_DAYS } from '../sim/calendar';
import type { BuildingKind } from '../sim/map';
import { createFullVillage, type GameState } from '../sim/state';
import { GameStore } from '../sim/store';
import { Inspector } from './Inspector';
import { UiProvider, useUi } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

function Select({ id }: { id: number }) {
  const { select } = useUi();
  useEffect(() => select({ type: 'building', id }), [id, select]);
  return null;
}

/** The card of a finished building of `kind` in a village with these stocks. */
function card(kind: BuildingKind, products: GameState['products'], done = true) {
  const store = new GameStore(createFullVillage());
  Object.assign(store.state.products, products);
  const b = addBuilding(store.state, kind, { x: 10, y: 10, rot: 0 }, { done });
  render(
    <GameProvider store={store}>
      <UiProvider>
        <Select id={b.id} />
        <Inspector />
      </UiProvider>
    </GameProvider>,
  );
}

describe('intermediate stocks on the cards', () => {
  it('a field shows the grain in the stores', () => {
    card('field', { grain: 12.7 });
    expect(screen.getByTestId('stores').textContent).toBe('In the stores: 12 grain. A mill turns grain into flour.');
  });

  it('a mill shows the grain waiting and the flour made', () => {
    card('mill', { grain: 8, flour: 3 });
    expect(screen.getByTestId('stores').textContent).toBe('In the stores: 8 grain, 3 flour.');
  });

  it('a bakery shows the flour waiting, not the bread already in the top bar', () => {
    card('bakery', { flour: 5, bread: 9 });
    expect(screen.getByTestId('stores').textContent).toBe('In the stores: 5 flour.');
  });

  it('a building site shows no stores', () => {
    card('field', { grain: 12 }, false);
    expect(screen.queryByTestId('stores')).toBeNull();
  });
});

describe('vineyard card', () => {
  const MATURE = balance.vineyard.matureYears * YEAR_DAYS;
  const vines = (daysLeft: number) => {
    const store = new GameStore(createFullVillage());
    store.state.day = MATURE + 1;
    const b = addBuilding(store.state, 'vineyard', { x: 10, y: 10, rot: 0 }, { done: true });
    b.built = { day: store.state.day - (MATURE - daysLeft) };
    render(
      <GameProvider store={store}>
        <UiProvider>
          <Select id={b.id} />
          <Inspector />
        </UiProvider>
      </GameProvider>,
    );
    return screen.getByTestId('vines').textContent;
  };

  it('counts the last day of young vines in the singular', () => {
    expect(vines(1)).toContain('for 1 more day.');
  });

  it('counts several days in the plural', () => {
    expect(vines(2)).toContain('for 2 more days.');
  });
});

describe('workshop card', () => {
  it('shows work that uses nothing as only what it makes', () => {
    card('vineyard', {});
    const line = screen.getByText(/^Vintner:/);
    expect(line.textContent).toBe('Vintner: makes 1 wine');
    expect(line.querySelector('svg')).toBeNull();
  });

  it('shows what goes in and what comes out otherwise', () => {
    card('mill', {});
    const line = screen.getByText(/^Miller:/);
    expect(line.textContent).toMatch(/grain\s+makes .*flour/);
    expect(line.querySelector('svg')).not.toBeNull();
  });
});

describe('a workshop card and the quality of the work', () => {
  const work = () => screen.queryByTestId('craft')?.textContent ?? null;

  function bakeryCard(bakers: number, skill: number) {
    const store = new GameStore(createFullVillage());
    const adults = store.state.villagers.filter((v) => v.age >= balance.work.minWorkingAge);
    for (const v of store.state.villagers) v.job = 'idle';
    adults.slice(0, bakers).forEach((v) => {
      v.job = 'baker';
      v.skills = { baker: skill };
    });
    const b = addBuilding(store.state, 'bakery', { x: 10, y: 10, rot: 0 }, { done: true });
    Object.assign(store.state.products, { flour: 100 });
    store.state.resources.wood = 200;
    b.built = { day: store.state.day };
    render(
      <GameProvider store={store}>
        <UiProvider>
          <Select id={b.id} />
          <Inspector />
        </UiProvider>
      </GameProvider>,
    );
  }

  it('names it and what holds it back most', () => {
    bakeryCard(1, balance.work.maxSkill);
    expect(work()).toBe('Today’s work: fine. Held back most by the workshop being new.');
  });

  it('names the lack of workmates', () => {
    bakeryCard(2, 0);
    expect(work()).toBe('Today’s work: ordinary. Held back most by the crew’s skill.');
  });

  it('says nothing with no one at work', () => {
    bakeryCard(0, 0);
    expect(work()).toBeNull();
  });
});
