// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import type { GameState } from '../sim/state';
import { GameStore } from '../sim/store';
import { Inspector } from './Inspector';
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

const offered = () => [...(screen.getByLabelText('Job') as HTMLSelectElement).options].filter((o) => !o.disabled).map((o) => o.value);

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
    expect(offered()).toContain('idle');
    expect(offered()).not.toContain('shepherd');
  });

  it('offers it once there is a free place', () => {
    const { store, a } = village();
    addSheepfold(store.state);
    show(store, { type: 'villager', id: a.id });
    expect(offered()).toContain('shepherd');
  });

  it('leaves it out when the places are taken, except for those who hold one', () => {
    const { store, a, b, c } = village();
    addSheepfold(store.state);
    a.job = 'shepherd';
    b.job = 'shepherd';
    show(store, { type: 'villager', id: c.id });
    expect(offered()).not.toContain('shepherd');
    cleanup();
    show(store, { type: 'villager', id: a.id });
    expect(offered()).toContain('shepherd');
    expect((screen.getByLabelText('Job') as HTMLSelectElement).value).toBe('shepherd');
  });

  it('gives a child no job menu', () => {
    const { store, a } = village();
    a.age = 12;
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
    expect(offered()).not.toContain('shepherd');
  });

  it('gives a group of children no job menu', () => {
    const { store, a, b } = village();
    a.age = 5;
    b.age = 12;
    show(store, { type: 'villagers', ids: [a.id, b.id] });
    expect(screen.queryByLabelText('Job')).toBeNull();
  });
});
