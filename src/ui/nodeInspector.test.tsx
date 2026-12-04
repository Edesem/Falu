// @vitest-environment jsdom
import { render, screen, cleanup, act } from '@testing-library/react';
import { useEffect } from 'react';
import { GameStore } from '../sim/store';
import { GameProvider } from './useGame';
import { Inspector } from './Inspector';
import { UiProvider, useUi, type Selection } from './uiState';

afterEach(cleanup);

function Select({ to }: { to: Selection }) {
  const { select } = useUi();
  useEffect(() => select(to), [to]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function show(store: GameStore, to: Selection) {
  render(
    <GameProvider store={store}>
      <UiProvider>
        <Select to={to} />
        <Inspector />
      </UiProvider>
    </GameProvider>,
  );
}

describe('inspecting a node', () => {
  it('tells what is left of a stone', () => {
    const store = new GameStore();
    const stone = store.state.nodes.find((n) => n.kind === 'stone')!;
    stone.amount = 12;
    show(store, { type: 'node', id: stone.id });
    expect(screen.getByRole('heading', { name: 'Stone' })).toBeTruthy();
    expect(screen.getByText(/12 stone left/)).toBeTruthy();
  });

  it('calls an emptied tree a stump', () => {
    const store = new GameStore();
    const tree = store.state.nodes.find((n) => n.kind === 'tree')!;
    tree.amount = 0;
    show(store, { type: 'node', id: tree.id });
    expect(screen.getByRole('heading', { name: 'Tree stump' })).toBeTruthy();
    expect(screen.getByText(/Growing back/)).toBeTruthy();
  });

  it('shows nothing for a node that is gone', () => {
    const store = new GameStore();
    show(store, { type: 'node', id: 99999 });
    expect(screen.queryByRole('heading')).toBeNull();
    act(() => {});
  });
});
