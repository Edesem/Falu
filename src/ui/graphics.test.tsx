// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { GameStore } from '../sim/store';
import { graphics } from '../view/graphics';
import { TopBar } from './TopBar';
import { UiProvider } from './uiState';
import { GameProvider } from './useGame';

afterEach(() => {
  cleanup();
  graphics.set({ effects: true });
});

describe('lighting effects switch in the top bar menu', () => {
  it('turns the lighting effects off and on again', () => {
    render(
      <GameProvider store={new GameStore()}>
        <UiProvider>
          <TopBar />
        </UiProvider>
      </GameProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    const fx = screen.getByRole('button', { name: 'Lighting effects' });
    expect(fx.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(fx);
    expect(fx.getAttribute('aria-pressed')).toBe('false');
    expect(graphics.settings.effects).toBe(false);
    fireEvent.click(fx);
    expect(graphics.settings.effects).toBe(true);
  });
});
