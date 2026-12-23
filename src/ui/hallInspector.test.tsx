// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { addBuilding, storageCap } from '../sim/building';
import type { BuildingKind } from '../sim/map';
import { TIERS } from '../sim/progression';
import { createInitialState } from '../sim/state';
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

function show(kind: BuildingKind, tier: number) {
  const s = createInitialState(1);
  s.progression.tier = tier;
  const b = s.buildings.find((x) => x.kind === kind) ?? addBuilding(s, kind, { x: 5, y: 5, rot: 0 }, { done: true });
  render(
    <GameProvider store={new GameStore(s)}>
      <UiProvider>
        <Select id={b.id} />
        <Inspector />
      </UiProvider>
    </GameProvider>,
  );
  return { s, text: document.querySelector('.inspector')!.textContent! };
}

describe('the card of the village\'s barn', () => {
  it.each(TIERS.map((t, i) => [t.hall.en, i] as const))('is called %s at tier %i, in both languages', (name, tier) => {
    show('villageHall', tier);
    expect(screen.getByRole('heading').textContent).toBe(name);
    expect(screen.getByText(new RegExp(TIERS[tier].hall.hu))).toBeTruthy();
  });

  it('says that loads come here and how much of each good fits', () => {
    const { s, text } = show('villageHall', 1);
    expect(text).toContain('Villagers bring what they gather here');
    expect(text).toContain(`up to ${storageCap(s)} of each`);
  });

  it('says what it grows into next and when, until it is a town hall', () => {
    const { s, text } = show('villageHall', 0);
    expect(text).toContain(`Grows into a village barn when ${s.villageName} becomes a village`);
    cleanup();
    expect(show('villageHall', TIERS.length - 1).text).not.toContain('Grows into');
  });

  it('cannot be moved or removed', () => {
    show('villageHall', 0);
    expect(screen.queryByRole('button', { name: /Move|Remove/ })).toBeNull();
  });
});

it('a storehouse says that it takes loads too', () => {
  expect(show('storehouse', 0).text).toContain('Villagers working nearby bring what they gather here');
});

it.each([['woodcutterHut', 'wood'], ['quarry', 'stone'], ['gatherersHut', 'food']] as const)('a %s says that it takes %s', (kind, good) => {
  expect(show(kind, 0).text).toContain(`Villagers working nearby bring ${good} here`);
});
