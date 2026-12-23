// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { GameStore } from '../sim/store';
import { graphics } from '../view/graphics';
import { TopBar } from './TopBar';
import { UiProvider } from './uiState';
import { GameProvider } from './useGame';

afterEach(() => {
  cleanup();
  graphics.set({ effects: true, resolution: 'auto', grass: 'full', pixelLook: false });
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

  it('picks the resolution from buttons, one per choice, keeping the effects choice', () => {
    render(
      <GameProvider store={new GameStore()}>
        <UiProvider>
          <TopBar />
        </UiProvider>
      </GameProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lighting effects' }));
    const group = within(screen.getByRole('radiogroup', { name: 'Resolution' }));
    const checked = () => group.getAllByRole('radio').filter((r) => r.getAttribute('aria-checked') === 'true').map((r) => r.textContent);
    expect(group.getAllByRole('radio').map((r) => r.textContent)).toEqual(['Auto', 'Sharp', 'Fast']);
    expect(checked()).toEqual(['Auto']);
    fireEvent.click(group.getByRole('radio', { name: 'Fast' }));
    expect(graphics.settings).toEqual({ effects: false, resolution: 'fast', grass: 'full', pixelLook: false });
    expect(checked()).toEqual(['Fast']);
    fireEvent.keyDown(group.getByRole('radio', { name: 'Fast' }), { key: 'ArrowRight' });
    expect(graphics.settings.resolution).toBe('auto');
  });

  it('picks the meadow grass the same way, keeping the other choices', () => {
    render(
      <GameProvider store={new GameStore()}>
        <UiProvider>
          <TopBar />
        </UiProvider>
      </GameProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    const group = within(screen.getByRole('radiogroup', { name: 'Grass' }));
    fireEvent.click(group.getByRole('radio', { name: 'Reduced' }));
    expect(graphics.settings).toEqual({ effects: true, resolution: 'auto', grass: 'reduced', pixelLook: false });
    expect(group.getByRole('radio', { name: 'Reduced' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(group.getByRole('radio', { name: 'Full' }));
    expect(graphics.settings.grass).toBe('full');
  });

  it('turns the pixel look on and off, keeping the other choices', () => {
    render(
      <GameProvider store={new GameStore()}>
        <UiProvider>
          <TopBar />
        </UiProvider>
      </GameProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    const pixel = screen.getByRole('button', { name: 'Pixel look' });
    expect(pixel.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(pixel);
    expect(pixel.getAttribute('aria-pressed')).toBe('true');
    expect(graphics.settings).toEqual({ effects: true, resolution: 'auto', grass: 'full', pixelLook: true });
    fireEvent.click(pixel);
    expect(graphics.settings.pixelLook).toBe(false);
  });
});
