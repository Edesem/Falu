// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { GameStore } from '../sim/store';
import { createFullVillage } from '../sim/state';
import { toolPreview } from '../view/toolPreview';
import { Inspector } from './Inspector';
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

function setup() {
  const s = createFullVillage(1);
  const sign = s.buildings.find((b) => b.kind === 'villageSign')!;
  render(
    <GameProvider store={new GameStore(s)}>
      <UiProvider>
        <Select id={sign.id} />
        <Inspector />
      </UiProvider>
    </GameProvider>,
  );
  return { s, sign };
}

describe('the card of a village sign', () => {
  it('picks the sign up to be set down elsewhere, keeping its turn', () => {
    const { s, sign } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Move' }));
    expect(tool).toEqual({ type: 'building', kind: 'villageSign', rot: sign.rot, moving: sign.id });
    // Its own footprint does not turn the preview red.
    expect(toolPreview(s, tool!, sign.x, sign.y)!.problem).toBeNull();
    expect(screen.queryByRole('button', { name: 'Move' })).toBeNull();
  });

  it('takes the sign down', () => {
    const { s } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(s.buildings.some((b) => b.kind === 'villageSign')).toBe(false);
  });
});
