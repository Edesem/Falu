// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { useEffect } from 'react';
import { familyOf } from '../sim/state';
import { GameStore } from '../sim/store';
import { Inspector } from './Inspector';
import { UiProvider, useUi } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

function Select({ id }: { id: number }) {
  const { select } = useUi();
  useEffect(() => select({ type: 'villager', id }), [id, select]);
  return null;
}

function show(setUp: (store: GameStore, v: GameStore['state']['villagers'][number]) => void) {
  const store = new GameStore();
  const v = store.state.villagers.find((x) => x.age >= 20)!;
  familyOf(store.state, v).trade = ['fisher'];
  v.job = 'miner';
  v.skills = { farmer: 0.1, miner: 0.3, fisher: 0.2 };
  setUp(store, v);
  render(
    <GameProvider store={store}>
      <UiProvider>
        <Select id={v.id} />
        <Inspector />
      </UiProvider>
    </GameProvider>,
  );
}

const rows = () => within(screen.getByRole('list', { name: 'Skill bonuses' })).getAllByRole('listitem');

describe('the villager menu', () => {
  it('lists skill bonuses from the best down, with the figure for each', () => {
    show(() => {});
    expect(rows().map((r) => r.querySelector('.skill-name')!.textContent!.trim())).toEqual(['Fisher', 'Miner', 'Farmer']);
    expect(rows().map((r) => r.querySelector('.skill-value')!.textContent)).toEqual(['+50%', '+30%', '+10%']);
  });

  it('shows each job by the same icon as the job menu', () => {
    show(() => {});
    for (const r of rows()) expect(r.querySelector('.skill-name svg.icon')).not.toBeNull();
  });

  it('says how much of a family trade is practised skill', () => {
    show(() => {});
    expect(rows()[0].textContent).toContain('Family trade, skill +20%');
    expect(rows()[1].textContent).not.toContain('Family trade');
  });

  it('marks the job they are doing now', () => {
    show(() => {});
    expect(rows().filter((r) => r.getAttribute('aria-current') === 'true').map((r) => r.querySelector('.skill-name')!.textContent!.trim())).toEqual(['Miner']);
  });

  it('leaves the list out when there is no bonus to show', () => {
    show((store, v) => {
      familyOf(store.state, v).trade = [];
      v.skills = {};
    });
    expect(screen.queryByRole('list', { name: 'Skill bonuses' })).toBeNull();
  });
});
