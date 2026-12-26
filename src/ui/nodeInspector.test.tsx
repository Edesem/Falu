// @vitest-environment jsdom
import { render, screen, cleanup, act, fireEvent } from '@testing-library/react';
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

  it.each([
    ['Oak', 1000],
    ['Spruce', -1000],
  ])('names a part-cut tree by its species (%s) with what is left of it', (name, treeLine) => {
    const store = new GameStore();
    store.state.map.treeLine = treeLine;
    const tree = store.state.nodes.find((n) => n.kind === 'tree')!;
    tree.amount = 12;
    show(store, { type: 'node', id: tree.id });
    expect(screen.getByRole('heading', { name })).toBeTruthy();
    expect(screen.getByText(/12 wood left/)).toBeTruthy();
  });

  it('shows nothing for a node that is gone', () => {
    const store = new GameStore();
    show(store, { type: 'node', id: 99999 });
    expect(screen.queryByRole('heading')).toBeNull();
    act(() => {});
  });
});

describe('clearing a bush from its card', () => {
  const withBush = (wood: number) => {
    const store = new GameStore();
    const bush = store.state.nodes.find((n) => n.kind === 'bush')!;
    store.state.explored = store.state.explored.map(() => 1);
    store.state.resources.wood = wood;
    show(store, { type: 'node', id: bush.id });
    fireEvent.click(screen.getByRole('button', { name: 'Clear away (5 wood)' }));
    return store.state.nodes.some((n) => n.id === bush.id);
  };

  it('takes the bush away and closes the card', () => {
    expect(withBush(20)).toBe(false);
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('keeps the bush and its card when there is too little wood', () => {
    expect(withBush(2)).toBe(true);
    expect(screen.getByRole('heading', { name: /bush/i })).toBeTruthy();
  });

  it('is not offered for a tree', () => {
    const store = new GameStore();
    show(store, { type: 'node', id: store.state.nodes.find((n) => n.kind === 'tree')!.id });
    expect(screen.queryByRole('button', { name: /Clear away/ })).toBeNull();
  });
});

describe('inspecting a woodcutter hut', () => {
  it('shows the wood left nearby and says that cut trees are gone for good', () => {
    const store = new GameStore();
    const hut = { id: 9001, kind: 'woodcutterHut' as const, x: 10, y: 10, w: 1, h: 1, rot: 0, done: true, progress: 1, required: 1 };
    store.state.buildings.push(hut as never);
    store.state.nodes = [{ id: 1, kind: 'tree', x: 10, y: 11, amount: 30 }];
    for (const v of store.state.villagers.slice(0, 1)) v.job = 'woodcutter';
    show(store, { type: 'building', id: 9001 });
    expect(screen.getByText(/30 wood left nearby/)).toBeTruthy();
    expect(screen.getByText(/do not grow back/i)).toBeTruthy();
    expect(screen.getByText(/plant saplings/i)).toBeTruthy();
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

describe('inspecting a quarry', () => {
  const withQuarry = (stones: number) => {
    const store = new GameStore();
    store.state.nodes = stones ? [{ id: 1, kind: 'stone', x: 12, y: 10, amount: stones }] : [];
    store.state.buildings.push({ id: 901, kind: 'quarry', x: 10, y: 10, w: 1.7, h: 1.7, rot: 0, progress: 1, required: 1, done: true });
    show(store, { type: 'building', id: 901 });
  };

  it('says nothing more can be quarried when no stone is left in its circle', () => {
    withQuarry(0);
    expect(screen.getByText(/nothing more can be quarried here/)).toBeTruthy();
  });

  it('says nothing of that while there is stone', () => {
    withQuarry(5);
    expect(screen.queryByText(/nothing more can be quarried here/)).toBeNull();
  });
});
