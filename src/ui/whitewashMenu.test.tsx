// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { WASH_COLOURS } from '../sim/houseUpgrades';
import { createFullVillage } from '../sim/state';
import { GameStore } from '../sim/store';
import { unlockAll } from '../sim/unlocks';
import { Inspector } from './Inspector';
import { pickOption } from './testing/pickOption';
import { UiProvider, useUi } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

function Select({ id }: { id: number }) {
  const { select } = useUi();
  useEffect(() => select({ type: 'building', id }), [id, select]);
  return null;
}

it('orders the whitewash in the colour picked from the menu, which shows every colour', () => {
  const s = createFullVillage();
  unlockAll(s);
  Object.assign(s.resources, { clay: 1000, stone: 1000 });
  const house = s.buildings.find((b) => b.kind === 'house' && b.done)!;
  render(
    <GameProvider store={new GameStore(s)}>
      <UiProvider>
        <Select id={house.id} />
        <Inspector />
      </UiProvider>
    </GameProvider>,
  );
  const menu = screen.getByRole('combobox', { name: 'Whitewash colour' });
  fireEvent.click(menu);
  expect(screen.getAllByRole('option')).toHaveLength(Object.keys(WASH_COLOURS).length);
  for (const o of screen.getAllByRole('option')) expect(o.querySelector('.pixel-select-colour')).toBeTruthy();
  fireEvent.click(menu);
  pickOption('Whitewash colour', 'Rose');
  fireEvent.click(screen.getByRole('button', { name: /^Whitewash colour \(/ }));
  expect(house.upgrade).toMatchObject({ id: 'whitewash', value: 'rose' });
});
