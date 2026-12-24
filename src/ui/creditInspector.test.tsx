// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { GameStore } from '../sim/store';
import { createFullVillage, type GameState } from '../sim/state';
import { Inspector } from './Inspector';
import { UiProvider, useUi } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

function Select({ id }: { id: number }) {
  const { select } = useUi();
  useEffect(() => select({ type: 'building', id }), [id, select]);
  return null;
}

function show(kind: string, edit: (s: GameState) => void = () => {}) {
  const s = createFullVillage(1);
  edit(s);
  const b = s.buildings.find((x) => x.kind === kind)!;
  render(
    <GameProvider store={new GameStore(s)}>
      <UiProvider>
        <Select id={b.id} />
        <Inspector />
      </UiProvider>
    </GameProvider>,
  );
}

const credit = (kind: string) => (s: GameState) => {
  s.buildings.find((b) => b.kind === kind)!.built = { day: 70, familyId: s.families[0].id };
};

describe('who built it, on a building’s card', () => {
  for (const kind of ['house', 'field']) {
    it(`names the family and the year on a ${kind}`, () => {
      show(kind, credit(kind));
      expect(screen.getByText(/^Built by the .+ family, Year 2$/)).toBeTruthy();
    });
  }

  it('says nothing of a building the village started with', () => {
    show('field');
    expect(screen.queryByText(/^Built /)).toBeNull();
  });
});
