// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import balance from '../sim/balance.json';
import { villagerPosition } from '../sim/positions';
import { GameStore } from '../sim/store';
import { Inspector } from './Inspector';
import { TopBar } from './TopBar';
import { UiProvider, useUi } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

let ui: ReturnType<typeof useUi>;
function Probe() {
  ui = useUi();
  return null;
}
function show(store: GameStore, node: React.ReactNode) {
  render(
    <GameProvider store={store}>
      <UiProvider>
        <Probe />
        {node}
      </UiProvider>
    </GameProvider>,
  );
}

describe('idle villagers in the top bar', () => {
  it('shows how many villagers are idle and selects the next one on click', () => {
    const store = new GameStore();
    const grown = store.state.villagers.filter((v) => v.age >= 10);
    for (const v of grown) v.job = 'idle';
    show(store, <TopBar />);
    const button = screen.getByRole('button', { name: /idle/i });
    expect(button.textContent).toContain(String(grown.length));
    fireEvent.click(button);
    expect(ui.selection).toEqual({ type: 'villager', id: grown[0].id });
    fireEvent.click(button);
    expect(ui.selection).toEqual({ type: 'villager', id: grown[1].id });
  });

  it('takes the camera to the idle villager it selects', () => {
    const store = new GameStore();
    const grown = store.state.villagers.filter((v) => v.age >= 10);
    for (const v of grown) v.job = 'idle';
    show(store, <TopBar />);
    const button = screen.getByRole('button', { name: /idle/i });
    const at = (v: (typeof grown)[number]) => villagerPosition(store.state, v, store.dayFraction, true);
    fireEvent.click(button);
    expect([ui.focus?.x, ui.focus?.y]).toEqual(at(grown[0]));
    fireEvent.click(button);
    expect([ui.focus?.x, ui.focus?.y]).toEqual(at(grown[1]));
    expect(ui.focus?.n).toBe(2);
  });

  it('is hidden when nobody is idle', () => {
    const store = new GameStore();
    for (const v of store.state.villagers) v.job = 'farmer';
    show(store, <TopBar />);
    expect(screen.queryByRole('button', { name: /idle/i })).toBeNull();
  });
});

describe('a villager with an order', () => {
  function Select({ id }: { id: number }) {
    const { select } = useUi();
    useEffect(() => select({ type: 'villager', id }), [id, select]);
    return null;
  }

  it('says what they were sent to do and lets the player cancel it', () => {
    const store = new GameStore();
    const who = store.state.villagers.find((v) => v.age >= 20)!;
    const tree = store.state.nodes.find((n) => n.kind === 'tree')!;
    store.dispatch({ type: 'orderVillager', villagerId: who.id, target: { type: 'node', id: tree.id } });
    show(store, <><Select id={who.id} /><Inspector /></>);
    expect(screen.getByText(/gathering wood/i)).toBeTruthy();
    act(() => fireEvent.click(screen.getByRole('button', { name: /cancel order/i })));
    expect(who.task).toBeUndefined();
  });

  it('tells the player to right-click a tree, stone, bush or site when nothing is ordered', () => {
    const store = new GameStore();
    const who = store.state.villagers.find((v) => v.age >= 20)!;
    show(store, <><Select id={who.id} /><Inspector /></>);
    expect(screen.getByText(/right-click \(or press and hold\) a tree, stone, bush, sheep or building site/i)).toBeTruthy();
  });

  it('spells the plural of berry bush properly', () => {
    const store = new GameStore();
    store.state.day = balance.daysPerSeason; // summer, when bushes bear
    const who = store.state.villagers.find((v) => v.age >= 20)!;
    const bush = store.state.nodes.find((n) => n.kind === 'bush')!;
    store.dispatch({ type: 'orderVillager', villagerId: who.id, target: { type: 'node', id: bush.id } });
    show(store, <><Select id={who.id} /><Inspector /></>);
    expect(screen.getByText(/berry bushes nearby/i)).toBeTruthy();
  });

  it('describes a bush by the season: bare in spring, laden in summer, picked clean after', () => {
    const store = new GameStore();
    const bush = store.state.nodes.find((n) => n.kind === 'bush')!;
    show(store, <Inspector />);
    act(() => ui.select({ type: 'node', id: bush.id }));
    expect(screen.getByText(/they ripen in summer/i)).toBeTruthy();
    act(() => {
      store.state.day = balance.daysPerSeason;
      (store as unknown as { changed(): void }).changed();
    });
    expect(screen.getByText(/berries? left|food left/i)).toBeTruthy();
    act(() => {
      bush.amount = 0;
      (store as unknown as { changed(): void }).changed();
    });
    expect(screen.getByText(/fruits again next summer/i)).toBeTruthy();
  });
});
