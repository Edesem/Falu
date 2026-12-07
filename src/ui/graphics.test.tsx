// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { GameStore } from '../sim/store';
import { graphics } from '../view/graphics';
import { TopBar } from './TopBar';
import { UiProvider } from './uiState';
import { GameProvider } from './useGame';

afterEach(() => {
  cleanup();
  graphics.set({ effects: true, resolution: 'auto' });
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

  it('cycles the resolution and keeps the effects choice', () => {
    render(
      <GameProvider store={new GameStore()}>
        <UiProvider>
          <TopBar />
        </UiProvider>
      </GameProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lighting effects' }));
    const res = screen.getByRole('button', { name: 'Resolution' });
    expect(res.textContent).toContain('Auto');
    fireEvent.click(res);
    expect(graphics.settings).toEqual({ effects: false, resolution: 'sharp' });
    expect(res.textContent).toContain('Sharp');
    fireEvent.click(res);
    expect(graphics.settings.resolution).toBe('fast');
    expect(res.textContent).toContain('Fast');
    fireEvent.click(res);
    expect(graphics.settings.resolution).toBe('auto');
    fireEvent.click(screen.getByRole('button', { name: 'Lighting effects' }));
    expect(graphics.settings).toEqual({ effects: true, resolution: 'auto' });
  });
});
