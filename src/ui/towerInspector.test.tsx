// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import balance from '../sim/balance.json';
import { addBuilding } from '../sim/building';
import { GameStore } from '../sim/store';
import { createFullVillage } from '../sim/state';
import { Inspector } from './Inspector';
import { UiProvider, useUi } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

function Select({ id }: { id: number }) {
  const { select } = useUi();
  useEffect(() => select({ type: 'building', id }), [id, select]);
  return null;
}

function setup(prepare: (s: ReturnType<typeof createFullVillage>) => void = () => {}) {
  const s = createFullVillage(1);
  Object.assign(s.resources, { wood: 500, reed: 500, clay: 500, stone: 500 });
  s.families.push({ ...s.families[0], id: 999 });
  const church = addBuilding(s, 'reformedChurch', { x: 40, y: 40, rot: 0 }, { done: true });
  prepare(s);
  render(
    <GameProvider store={new GameStore(s)}>
      <UiProvider>
        <Select id={church.id} />
        <Inspector />
      </UiProvider>
    </GameProvider>,
  );
  return { s, church };
}

const button = (name: RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const text = () => document.body.textContent!;

describe('the tower on a church card', () => {
  it('says what it costs, calls the village, shows how far it is and can be called off', () => {
    const { church } = setup();
    expect(text()).toContain(`${balance.tower.cost.wood} wood`);
    fireEvent.click(button(/Raise a tower/));
    expect(church.tower).toEqual({ progress: 0 });
    expect(text()).toContain('hands lend a day');
    fireEvent.click(button(/Call off/));
    expect(church.tower).toBeUndefined();
  });

  it('says why it cannot be raised', () => {
    setup((s) => s.families.pop());
    expect(button(/Raise a tower/).disabled).toBe(true);
    expect(text()).toContain(`at least ${balance.tower.minFamilies} families`);
  });

  it('says so once it stands', () => {
    setup((s) => {
      s.buildings.at(-1)!.tower = { progress: balance.tower.points, builtOn: 0 };
    });
    expect(text()).toContain('Tower raised by the whole village, Year 1');
    expect(screen.queryByRole('button', { name: /Raise a tower/ })).toBeNull();
  });
});
