// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { applyBuilderWork, moveCost, placementProblem } from '../sim/building';
import { GameStore } from '../sim/store';
import { createFullVillage, type GameState } from '../sim/state';
import { fmtCost } from './labels';
import { Inspector } from './Inspector';
import { MoveBar } from './MoveBar';
import { UiProvider, useUi, type Tool } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

let tool: Tool | null = null;
function Select({ id }: { id: number }) {
  const ui = useUi();
  const { select } = ui;
  tool = ui.tool;
  useEffect(() => select({ type: 'building', id }), [id, select]);
  return null;
}

function show(s: GameState, id: number) {
  render(
    <GameProvider store={new GameStore(s)}>
      <UiProvider>
        <Select id={id} />
        <Inspector />
        <MoveBar />
      </UiProvider>
    </GameProvider>,
  );
}

function village() {
  const s = createFullVillage(1);
  Object.assign(s.resources, { wood: 1000, reed: 1000, clay: 1000, stone: 1000 });
  return { s, field: s.buildings.find((b) => b.kind === 'field')! };
}

/** The village with its field on the way to somewhere else. */
function moving() {
  const { s, field } = village();
  const others = { ...s, buildings: s.buildings.filter((b) => b !== field) };
  for (let d = 4; d < 40; d += 0.5) {
    const to = { x: Math.round(field.x + d), y: Math.round(field.y), rot: field.rot };
    if (placementProblem(others, 'field', to) !== null) continue;
    new GameStore(s).dispatch({ type: 'moveBuilding', buildingId: field.id, ...to });
    return { s, down: s.buildings.find((b) => b.takeDown)!, up: s.buildings.find((b) => b.moveFrom)! };
  }
  throw new Error('no free spot');
}

describe('moving a building from its card', () => {
  it('names the price and picks the building up', () => {
    const { s, field } = village();
    show(s, field.id);
    fireEvent.click(screen.getByRole('button', { name: `Move (${fmtCost(moveCost(s, field))})` }));
    expect(tool).toMatchObject({ type: 'building', kind: 'field', moving: field.id });
    expect(screen.getByRole('status').textContent).toContain(fmtCost(moveCost(s, field)));
    // Only decorations can be removed.
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
  });

  it('shows the old one coming down and can call the move off', () => {
    const { s, down } = moving();
    show(s, down.id);
    expect(screen.getByText(/Being taken down/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Call off the move' }));
    expect(s.buildings.filter((b) => b.kind === 'field')).toHaveLength(2);
    expect(s.buildings.some((b) => b.takeDown || b.moveFrom)).toBe(false);
  });

  it('does not call a house empty while it is taken down for a move', () => {
    const { s } = village();
    const house = s.buildings.find((b) => b.kind === 'house')!;
    house.takeDown = 999;
    house.done = false;
    delete house.familyId;
    show(s, house.id);
    expect(screen.queryByText('Empty')).toBeNull();
  });

  it('offers no way back once the old one is down', () => {
    const { s, down, up } = moving();
    applyBuilderWork(s, down.required);
    show(s, up.id);
    expect(screen.queryByRole('button', { name: 'Call off the move' })).toBeNull();
  });
});
