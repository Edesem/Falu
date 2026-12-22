// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { GameStore } from '../sim/store';
import { Inspector } from './Inspector';
import { selectedVillagerIds, UiProvider, useUi } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

function Select({ ids }: { ids: number[] }) {
  const { select } = useUi();
  useEffect(() => select({ type: 'villagers', ids }), [ids, select]);
  return null;
}

describe('a boxed group of villagers', () => {
  it('lists every id in the selection', () => {
    expect(selectedVillagerIds({ type: 'villagers', ids: [1, 2] })).toEqual([1, 2]);
    expect(selectedVillagerIds({ type: 'villager', id: 3 })).toEqual([3]);
    expect(selectedVillagerIds({ type: 'building', id: 3 })).toEqual([]);
    expect(selectedVillagerIds(null)).toEqual([]);
  });

  it('shows the head count and sets one job for all of them', () => {
    const store = new GameStore();
    const group = store.state.villagers.filter((v) => v.age >= 20).slice(0, 2);
    for (const v of group) v.job = 'farmer';
    render(
      <GameProvider store={store}>
        <UiProvider>
          <Select ids={group.map((v) => v.id)} />
          <Inspector />
        </UiProvider>
      </GameProvider>,
    );
    expect(screen.getByRole('heading').textContent).toBe('2 villagers');
    fireEvent.change(screen.getByLabelText('Job'), { target: { value: 'idle' } });
    for (const v of group) expect(store.state.villagers.find((x) => x.id === v.id)!.job).toBe('idle');
  });
});

describe('a group job change that only partly works', () => {
  it('says how many could not take the job', () => {
    const store = new GameStore();
    const [a, b, c] = store.state.villagers;
    for (const v of [a, b, c]) {
      v.age = 30;
      v.job = 'idle';
    }
    store.state.buildings.push({ ...store.state.buildings[0], id: 9999, kind: 'sheepfold', done: true });
    let notice: string | null = null;
    function Watch() {
      notice = useUi().notice;
      return null;
    }
    render(
      <GameProvider store={store}>
        <UiProvider>
          <Watch />
          <Select ids={[a.id, b.id, c.id]} />
          <Inspector />
        </UiProvider>
      </GameProvider>,
    );
    fireEvent.change(screen.getByLabelText('Job'), { target: { value: 'shepherd' } });
    expect(notice).toMatch(/1 of 3 could not take that job/);
  });
});

describe('a group job change with a child among them', () => {
  it('changes the grown-ups and leaves the child alone', () => {
    const store = new GameStore();
    const [a, child] = store.state.villagers;
    a.age = 30;
    a.job = 'farmer';
    child.age = 12;
    child.job = 'farmer';
    render(
      <GameProvider store={store}>
        <UiProvider>
          <Select ids={[a.id, child.id]} />
          <Inspector />
        </UiProvider>
      </GameProvider>,
    );
    fireEvent.change(screen.getByLabelText('Job'), { target: { value: 'idle' } });
    expect(a.job).toBe('idle');
    expect(child.job).toBe('farmer');
  });
});
