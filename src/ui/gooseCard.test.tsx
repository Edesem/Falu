// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import balance from '../sim/balance.json';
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

/** The goose pen's card in a village with no child. */
function card(season: number, geese: number): string {
  const s = createFullVillage();
  s.day = season * balance.daysPerSeason;
  s.villagers = s.villagers.filter((v) => v.age >= balance.comingOfAgeYears);
  addBuilding(s, 'goosePen', { x: 30, y: 30, rot: 0 }, { done: true });
  s.products.geese = geese;
  render(
    <GameProvider store={new GameStore(s)}>
      <UiProvider>
        <Select id={s.buildings[s.buildings.length - 1].id} />
        <Inspector />
      </UiProvider>
    </GameProvider>,
  );
  return screen.getByText(/^Geese: /).textContent!;
}

describe('the goose pen card', () => {
  it('counts the flock and says a child would help it grow', () => {
    expect(card(1, 2.5)).toMatch(/Geese: 2 of 6.*faster with a child/);
  });

  it('promises nothing when the pens are full', () => {
    expect(card(1, 6)).not.toMatch(/faster/);
  });

  it('says they do not grow in winter', () => {
    const text = card(3, 2);
    expect(text).toMatch(/do not grow in winter/);
    expect(text).not.toMatch(/faster/);
  });
});
