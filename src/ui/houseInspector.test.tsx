// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import balance from '../sim/balance.json';
import { GameStore } from '../sim/store';
import { createFullVillage } from '../sim/state';
import { lockAll, unlockAll } from '../sim/unlocks';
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
  unlockAll(s);
  Object.assign(s.resources, { wood: 500, reed: 500, clay: 500, stone: 500, coins: 500 });
  const house = s.buildings.find((b) => b.kind === 'house' && b.done)!;
  house.house = { ...house.house!, roof: 'shingle' };
  prepare(s);
  render(
    <GameProvider store={new GameStore(s)}>
      <UiProvider>
        <Select id={house.id} />
        <Inspector />
      </UiProvider>
    </GameProvider>,
  );
  return s;
}

const button = (name: RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });

describe('the upgrades on a house card', () => {
  it('disables what the house already has, and says why', () => {
    setup();
    expect(button(/^Shingle roof/).disabled).toBe(true);
    expect(button(/^Shingle roof/).title).toBe('This house already has that');
    expect(button(/^Porch/).disabled).toBe(false);
  });

  it('disables upgrades whose Know-how is not learned', () => {
    setup(lockAll);
    expect(button(/^Porch/).disabled).toBe(true);
    expect(button(/^Porch/).title).toMatch(/^Learn Porches/);
  });

  it('takes the inscription limit from the balance data', () => {
    const before = balance.houseUpgrades.maxInscription;
    balance.houseUpgrades.maxInscription = 60;
    try {
      setup();
      expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Gate inscription' }).maxLength).toBe(60);
    } finally {
      balance.houseUpgrades.maxInscription = before;
    }
  });
});
