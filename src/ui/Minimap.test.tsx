// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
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
});
