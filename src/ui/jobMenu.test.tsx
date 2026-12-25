// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import balance from '../sim/balance.json';
import { openMarket } from '../sim/market';
import type { GameState } from '../sim/state';
import { GameStore } from '../sim/store';
import { Inspector } from './Inspector';
import { MarketDay } from './MarketDay';
import { jobMenu, offeredJobs } from './testing/jobMenu';
import { UiProvider, useUi, type Selection } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

function Select({ sel }: { sel: Selection }) {
  const { select } = useUi();
  useEffect(() => select(sel), [sel, select]);
  return null;
}

function show(store: GameStore, sel: Selection) {
  render(
    <GameProvider store={store}>
      <UiProvider>
        <Select sel={sel} />
        <Inspector />
      </UiProvider>
    </GameProvider>,
  );
}

function addSheepfold(state: GameState) {
  state.buildings.push({ ...state.buildings[0], id: 9999, kind: 'sheepfold', done: true });
}

function village() {
  const store = new GameStore();
  const [a, b, c] = store.state.villagers;
  for (const v of [a, b, c]) {
    v.age = 30;
    v.job = 'idle';
  }
  return { store, a, b, c };
}

describe('the job menu offers only jobs the villager can take now', () => {
  it('leaves out a job with no building for it', () => {
    const { store, a } = village();
    show(store, { type: 'villager', id: a.id });
    expect(offeredJobs()).toContain('Idle');
    expect(offeredJobs()).not.toContain('Shepherd');
  });

  it('offers it once there is a free place', () => {
    const { store, a } = village();
    addSheepfold(store.state);
    show(store, { type: 'villager', id: a.id });
    expect(offeredJobs()).toContain('Shepherd');
  });

  it('leaves it out when the places are taken, except for those who hold one', () => {
    const { store, a, b, c } = village();
    addSheepfold(store.state);
    a.job = 'shepherd';
    b.job = 'shepherd';
    show(store, { type: 'villager', id: c.id });
    expect(offeredJobs()).not.toContain('Shepherd');
    cleanup();
    show(store, { type: 'villager', id: a.id });
    expect(offeredJobs()).toContain('Shepherd');
    expect(jobMenu().textContent).toBe('Shepherd');
  });

  it('shows a pixel icon beside every job', () => {
    const { store, a } = village();
    show(store, { type: 'villager', id: a.id });
    fireEvent.click(jobMenu());
    for (const o of screen.getAllByRole('option')) expect(o.querySelector('svg.icon'), o.textContent ?? '').toBeTruthy();
  });

  it('shuts when a dialog opens over it, so no key picks a job unseen', () => {
    const { store, a } = village();
    const sel: Selection = { type: 'villager', id: a.id };
    render(
      <GameProvider store={store}>
        <UiProvider>
          <Select sel={sel} />
          <Inspector />
          <MarketDay />
        </UiProvider>
      </GameProvider>,
    );
    fireEvent.click(jobMenu());
    expect(screen.queryByRole('listbox')).toBeTruthy();
    act(() => {
      openMarket(store.state);
      (store as unknown as { changed(): void }).changed();
    });
    expect(screen.getByRole('dialog', { name: 'Market day' })).toBeTruthy();
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('gives a child of working age the job menu, and sets the job picked in it', () => {
    const { store, a } = village();
    addSheepfold(store.state);
    a.age = balance.work.minWorkingAge;
    show(store, { type: 'villager', id: a.id });
    fireEvent.click(jobMenu());
    fireEvent.click(screen.getByRole('option', { name: 'Shepherd' }));
    expect(a.job).toBe('shepherd');
  });

  it('gives a child too young to work no job menu', () => {
    const { store, a } = village();
    a.age = balance.work.minWorkingAge - 1;
    show(store, { type: 'villager', id: a.id });
    expect(screen.queryByLabelText('Job')).toBeNull();
  });

  it('offers a group only jobs one of its grown-ups could take', () => {
    const { store, a, b, c } = village();
    addSheepfold(store.state);
    a.job = 'shepherd';
    b.job = 'shepherd';
    store.state.villagers.push({ ...c, id: 9998 });
    show(store, { type: 'villagers', ids: [c.id, 9998] });
    expect(offeredJobs()).not.toContain('Shepherd');
  });

  it('gives a group of children no job menu', () => {
    const { store, a, b } = village();
    a.age = 5;
    b.age = 12;
    show(store, { type: 'villagers', ids: [a.id, b.id] });
    expect(screen.queryByLabelText('Job')).toBeNull();
  });
});
