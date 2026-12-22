// @vitest-environment jsdom
import { render, screen, cleanup, act } from '@testing-library/react';
import { useEffect } from 'react';
import balance from '../sim/balance.json';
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

  it('says a felled tree is still growing back, and how far along it is', () => {
    const store = new GameStore();
    const tree = store.state.nodes.find((n) => n.kind === 'tree')!;
    tree.amount = balance.nodes.tree.amount / 2;
    tree.felled = true;
    show(store, { type: 'node', id: tree.id });
    expect(screen.getByRole('heading', { name: 'Young tree' })).toBeTruthy();
    expect(screen.getByText(/Growing back \(50% grown\)/)).toBeTruthy();
  });

  it('shows nothing for a node that is gone', () => {
    const store = new GameStore();
    show(store, { type: 'node', id: 99999 });
    expect(screen.queryByRole('heading')).toBeNull();
    act(() => {});
  });
});

describe('inspecting a woodcutter hut', () => {
  it('shows the wood left nearby and advises planting when cutting outpaces regrowth', () => {
    const store = new GameStore();
    const hut = { id: 9001, kind: 'woodcutterHut' as const, x: 10, y: 10, w: 1, h: 1, rot: 0, done: true, progress: 1, required: 1 };
    store.state.buildings.push(hut as never);
    store.state.nodes = [{ id: 1, kind: 'tree', x: 10, y: 11, amount: 30 }];
    for (const v of store.state.villagers.slice(0, 1)) v.job = 'woodcutter';
    show(store, { type: 'building', id: 9001 });
    expect(screen.getByText(/30 wood left nearby/)).toBeTruthy();
    expect(screen.getByText(/regrows about/i)).toBeTruthy();
    expect(screen.getByText(/planting/i)).toBeTruthy();
  });

  it('says there is no forest in reach when there are no trees', () => {
    const store = new GameStore();
    store.state.buildings.push({ id: 9001, kind: 'woodcutterHut', x: 10, y: 10, w: 1, h: 1, rot: 0, done: true, progress: 1, required: 1 } as never);
    store.state.nodes = [];
    show(store, { type: 'building', id: 9001 });
    expect(screen.getByText(/no trees within reach/i)).toBeTruthy();
  });
});

describe('inspecting a villager who is gathering', () => {
  it('says what they are carrying, and nothing when their hands are empty', () => {
    const store = new GameStore();
    const who = store.state.villagers.find((v) => v.age >= 20)!;
    show(store, { type: 'villager', id: who.id });
    expect(screen.queryByText(/Carrying/)).toBeNull();
    cleanup();
    who.carrying = { resource: 'wood', amount: 7.4 };
    show(store, { type: 'villager', id: who.id });
    expect(screen.getByText('Carrying 7 wood')).toBeTruthy();
    cleanup();
    who.carrying = { resource: 'wood', amount: 0.6 };
    show(store, { type: 'villager', id: who.id });
    expect(screen.queryByText(/Carrying/)).toBeNull(); // less than a unit is not worth a line
  });
});
