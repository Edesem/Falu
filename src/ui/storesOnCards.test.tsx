// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { addBuilding } from '../sim/building';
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
