// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { useEffect } from 'react';
import { createOpenFullVillage } from '../sim/testing/openMap';
import { GameStore } from '../sim/store';
import { placementProblem, resolvePose } from '../sim/building';
import { unlockAll } from '../sim/unlocks';
import { GameProvider } from './useGame';
import { UiProvider, useUi, type Tool } from './uiState';
import { MoveBar } from './MoveBar';
import { dropsOnLeave, hoverPoint, previewStale, rememberedPoint, stagesOnTap, takesBack } from './placing';

afterEach(cleanup);

const building: Tool = { type: 'building', kind: 'storehouse', rot: 0 };

function Hold({ tool }: { tool: Tool }) {
  const { setTool } = useUi();
  useEffect(() => setTool(tool), [tool, setTool]);
  return null;
}

function ToolProbe() {
  const { tool } = useUi();
  return <output data-testid="tool">{tool ? JSON.stringify(tool) : 'none'}</output>;
}

function renderBar(tool: Tool, store: GameStore) {
  render(
    <GameProvider store={store}>
      <UiProvider>
        <Hold tool={tool} />
        <MoveBar />
        <ToolProbe />
      </UiProvider>
    </GameProvider>,
  );
}

function rich() {
  const store = new GameStore(createOpenFullVillage());
  Object.assign(store.state.resources, { wood: 400, reed: 400, clay: 400, stone: 400 });
  unlockAll(store.state);
  return store;
}

/** The first open spot, on a coarse walk over the map. */
function openSpot(store: GameStore) {
  const { map } = store.state;
  for (let x = 4; x < map.width; x += 3) {
    for (let y = 4; y < map.height; y += 3) {
      const pose = resolvePose(store.state, 'storehouse', x, y, 0);
      if (!placementProblem(store.state, 'storehouse', pose)) return { x, y };
    }
  }
  throw new Error('no open spot');
}

const tool = () => screen.getByTestId('tool').textContent!;

describe('stagesOnTap', () => {
  it('stands a building first for a finger or a pen, not for a mouse', () => {
    expect(stagesOnTap(building, 'touch')).toBe(true);
    expect(stagesOnTap(building, 'pen')).toBe(true);
    expect(stagesOnTap(building, 'mouse')).toBe(false);
  });

  it('leaves the other tools acting at once', () => {
    expect(stagesOnTap({ type: 'plot' }, 'touch')).toBe(false);
    expect(stagesOnTap(null, 'touch')).toBe(false);
  });
});

describe('the preview that follows the pointer', () => {
  it('follows a mouse but no finger, which would leave it behind after moving the map', () => {
    expect(hoverPoint(building, 'mouse', [3, 4], 0)).toEqual([3, 4]);
    expect(hoverPoint(building, 'touch', [3, 4], 0)).toBeNull();
    expect(hoverPoint({ type: 'plant' }, 'touch', [3, 4], 0)).toEqual([3, 4]);
    // With nothing in hand, the point is remembered for the next tool: not a finger's.
    expect(hoverPoint(null, 'touch', [3, 4], 0)).toBeNull();
  });

  it('remembers for the next tool only where a mouse is', () => {
    expect(rememberedPoint('mouse', [3, 4], 0)).toEqual([3, 4]);
    // A finger that dragged with the plant tool must not leave a house standing there once one is picked.
    expect(rememberedPoint('touch', [3, 4], 0)).toBeNull();
    expect(rememberedPoint('pen', [3, 4], 1)).toBeNull();
  });

  it('follows a pen that hovers, but not one that is pressing', () => {
    expect(hoverPoint(building, 'pen', [3, 4], 0)).toEqual([3, 4]);
    expect(hoverPoint(building, 'pen', [3, 4], 1)).toBeNull();
    // A turn while the pen hovers redraws the box where the pen is.
    expect(rememberedPoint('pen', [3, 4], 0)).toEqual([3, 4]);
    expect(rememberedPoint('pen', [3, 4], 1)).toBeNull();
    expect(rememberedPoint('touch', [3, 4], 0)).toBeNull();
  });

  it('goes with a pen that leaves hover range', () => {
    expect(dropsOnLeave(building, 'pen')).toBe(true);
    // A mouse gone to a panel leaves the box where it was.
    expect(dropsOnLeave(building, 'mouse')).toBe(false);
    expect(dropsOnLeave({ type: 'plant' }, 'pen')).toBe(false);
    expect(dropsOnLeave(null, 'pen')).toBe(false);
  });

  it('is redrawn when the tool changes, or the village does under a standing preview', () => {
    const stood: Tool = { ...building, type: 'building', at: { x: 1, y: 1 } };
    expect(previewStale(building, null, 1, 1)).toBe(true);
    expect(previewStale(building, building, 2, 1)).toBe(false);
    expect(previewStale(stood, stood, 1, 1)).toBe(false);
    expect(previewStale(stood, stood, 2, 1)).toBe(true);
  });
});

describe('a tapped preview and a mouse', () => {
  const stood: Tool = { type: 'building', kind: 'storehouse', rot: 0, at: { x: 1, y: 1 } };

  it('is taken back by a left press on the map, not by moving to the bar', () => {
    expect(takesBack(stood, 'mouse', 0, false)).toBe(true);
    // Turning or panning the camera leaves it standing.
    expect(takesBack(stood, 'mouse', 2, false)).toBe(false);
    expect(takesBack(stood, 'mouse', 1, false)).toBe(false);
    expect(takesBack(stood, 'mouse', 0, true)).toBe(false);
  });

  it('stays under a finger or pen, and there is nothing to take back before a tap', () => {
    expect(takesBack(stood, 'touch', 0, false)).toBe(false);
    expect(takesBack(stood, 'pen', 0, false)).toBe(false);
    expect(takesBack(building, 'mouse', 0, false)).toBe(false);
  });
});

describe('a building standing as a preview', () => {
  it('turns, then is placed where it stands with that turn', () => {
    const store = rich();
    renderBar({ ...building, at: openSpot(store) }, store);
    const before = store.state.buildings.length;
    fireEvent.click(screen.getByRole('button', { name: 'Turn right' }));
    const turned = JSON.parse(tool()).rot as number;
    expect(turned).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Turn left' }));
    fireEvent.click(screen.getByRole('button', { name: 'Turn left' }));
    expect(JSON.parse(tool()).rot).toBeCloseTo(-turned);
    fireEvent.click(screen.getByRole('button', { name: 'Turn right' }));
    expect(store.state.buildings).toHaveLength(before);
    fireEvent.click(screen.getByRole('button', { name: 'Place' }));
    expect(store.state.buildings).toHaveLength(before + 1);
    expect(tool()).toBe('none');
  });

  it('says why it cannot stand there and does not place it', () => {
    const store = rich();
    const taken = store.state.buildings[0];
    renderBar({ ...building, at: { x: taken.x, y: taken.y } }, store);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Place' }).disabled).toBe(true);
    expect(document.querySelector('.move-bar')!.textContent).not.toContain('then press Place');
  });

  it('offers a house no turn, as it faces its plot', () => {
    renderBar({ type: 'building', kind: 'house', rot: 0, at: { x: 1, y: 1 } }, rich());
    expect(screen.queryByRole('button', { name: /Turn/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Place' })).toBeTruthy();
  });

  it('can be given up', () => {
    renderBar({ ...building, at: { x: 1, y: 1 } }, rich());
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(tool()).toBe('none');
  });

  it('shows no bar before a tap', () => {
    renderBar(building, rich());
    expect(document.querySelector('.move-bar')).toBeNull();
  });
});
