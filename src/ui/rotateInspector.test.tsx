// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { addBuilding } from '../sim/building';
import { createFullVillage } from '../sim/state';
import { GameStore } from '../sim/store';
import { Inspector } from './Inspector';
import { UiProvider, useUi } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

function Select({ id }: { id: number }) {
  const { select } = useUi();
  useEffect(() => select({ type: 'building', id }), [id, select]);
  return null;
}

function card(s = createFullVillage(1), id: number) {
  render(
    <GameProvider store={new GameStore(s)}>
      <UiProvider>
        <Select id={id} />
        <Inspector />
      </UiProvider>
    </GameProvider>,
  );
}

describe('turning from a building card', () => {
  it('turns a finished building either way and stays open', () => {
    const s = createFullVillage(1);
    const sign = s.buildings.find((b) => b.kind === 'villageSign')!;
    const rot = sign.rot;
    card(s, sign.id);
    fireEvent.click(screen.getByRole('button', { name: 'Turn right' }));
    expect(sign.rot).toBeGreaterThan(rot);
    fireEvent.click(screen.getByRole('button', { name: 'Turn left' }));
    expect(sign.rot).toBeCloseTo(rot, 2);
  });

  it('offers no turning for a house', () => {
    const s = createFullVillage(1);
    card(s, s.buildings.find((b) => b.kind === 'house')!.id);
    expect(screen.queryByRole('button', { name: 'Turn right' })).toBeNull();
  });

  it('offers no turning for a building site', () => {
    const s = createFullVillage(1);
    const site = addBuilding(s, 'storehouse', { x: 10, y: 10, rot: 0 });
    card(s, site.id);
    expect(screen.queryByRole('button', { name: 'Turn right' })).toBeNull();
  });
});
