// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { lendVillager } from '../sim/events';
import { idleVillagers } from '../sim/orders';
import { GameStore } from '../sim/store';
import { Inspector } from './Inspector';
import { jobMenu, pickJob } from './testing/jobMenu';
import { UiProvider, useUi, type Selection } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

function Select({ selection }: { selection: Selection }) {
  const { select } = useUi();
  useEffect(() => select(selection), [selection, select]);
  return null;
}

function show(store: GameStore, selection: Selection) {
  render(
    <GameProvider store={store}>
      <UiProvider>
        <Select selection={selection} />
        <Inspector />
      </UiProvider>
    </GameProvider>,
  );
}

function setUp() {
  const store = new GameStore();
  const [a, b] = store.state.villagers.filter((v) => v.age >= 20);
  a.job = 'farmer';
  b.job = 'farmer';
  lendVillager(store.state, a, 3);
  return { store, away: a, home: b };
}

describe('a villager away on an errand', () => {
  it('is said to be away, with no job menu', () => {
    const { store, away } = setUp();
    show(store, { type: 'villager', id: away.id });
    expect(screen.getByText('Away until their errand is done')).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: 'Job' })).toBeNull();
    expect(screen.queryByText(/Right-click/)).toBeNull();
  });

  it('is left out when a group is given a job', () => {
    const { store, away, home } = setUp();
    show(store, { type: 'villagers', ids: [away.id, home.id] });
    expect(screen.getByText('1 away on an errand')).toBeTruthy();
    expect(jobMenu()).toBeTruthy();
    pickJob('Idle');
    expect(home.job).toBe('idle');
  });

  it('is not counted as idle', () => {
    const { store, away } = setUp();
    expect(idleVillagers(store.state)).not.toContain(away);
  });
});
