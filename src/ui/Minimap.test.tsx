// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { GameStore } from '../sim/store';
import { Minimap } from './Minimap';
import { UiProvider } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

describe('Minimap', () => {
  it('is a canvas as big as the map at the minimap scale', () => {
    const store = new GameStore();
    render(
      <GameProvider store={store}>
        <UiProvider>
          <Minimap />
        </UiProvider>
      </GameProvider>,
    );
    const c = screen.getByRole('img', { name: /map/i }) as HTMLCanvasElement;
    expect(c.width).toBe(store.state.map.width * 2);
    expect(c.height).toBe(store.state.map.height * 2);
  });

  it('redraws when a building is turned', () => {
    const putImageData = vi.fn();
    vi.stubGlobal('ImageData', class {});
    const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ putImageData } as never);
    const store = new GameStore();
    render(
      <GameProvider store={store}>
        <UiProvider>
          <Minimap />
        </UiProvider>
      </GameProvider>,
    );
    const drawn = putImageData.mock.calls.length;
    const hall = store.state.buildings.find((b) => b.kind === 'villageHall')!;
    act(() => {
      const refused = [1, -1].map((steps) => store.dispatch({ type: 'rotateBuilding', buildingId: hall.id, steps }));
      expect(refused).toContain(null);
      // Turned there and back again would leave the angle as it was.
      if (refused.every((r) => r === null)) store.dispatch({ type: 'rotateBuilding', buildingId: hall.id, steps: 1 });
    });
    expect(putImageData.mock.calls.length).toBeGreaterThan(drawn);
    context.mockRestore();
    vi.unstubAllGlobals();
  });

  it('marks a neighbouring village once it is found, and not before', () => {
    const store = new GameStore();
    const [n] = store.state.neighbours;
    render(
      <GameProvider store={store}>
        <UiProvider>
          <Minimap />
        </UiProvider>
      </GameProvider>,
    );
    expect(screen.queryByRole('button', { name: `${n.name}: show` })).toBeNull();
    act(() => store.revealMap());
    expect(screen.getByRole('button', { name: `${n.name}: show` })).toBeTruthy();
  });
});
