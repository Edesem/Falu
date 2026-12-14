// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { GameStore } from '../sim/store';
import { createInitialState } from '../sim/state';
import { GameProvider } from './useGame';
import { MainMenu, seedFromText } from './MainMenu';

afterEach(cleanup);

function renderMenu(props: { canContinue?: boolean; onStart?: () => void } = {}) {
  const store = new GameStore();
  const onStart = props.onStart ?? vi.fn();
  render(
    <GameProvider store={store}>
      <MainMenu canContinue={props.canContinue ?? false} onStart={onStart} />
    </GameProvider>,
  );
  return { store, onStart };
}

describe('MainMenu', () => {
  it('shows only the title and menu buttons, with Continue disabled when there is no save', () => {
    renderMenu();
    expect(screen.getByRole('heading', { name: 'Falu' })).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'New Game' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Settings' })).toBeTruthy();
    expect(screen.queryByLabelText('Village name')).toBeNull();
  });

  it('New Game asks for a village name, then founds the village', () => {
    const { store, onStart } = renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    fireEvent.change(screen.getByLabelText('Village name'), { target: { value: 'Fenyves' } });
    fireEvent.click(screen.getByRole('button', { name: 'Found the village' }));
    expect(store.state.villageName).toBe('Fenyves');
    expect(onStart).toHaveBeenCalled();
  });

  it('falls back to the default name when the name is blank, and Back returns to the menu', () => {
    const { store } = renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('button', { name: 'Settings' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    fireEvent.change(screen.getByLabelText('Village name'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Found the village' }));
    expect(store.state.villageName).toBe('Újfalu');
  });

  it('Continue loads the saved game and starts', () => {
    const { store, onStart } = renderMenu({ canContinue: true });
    const load = vi.spyOn(store, 'load').mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(load).toHaveBeenCalled();
    expect(onStart).toHaveBeenCalled();
  });

  it('stays on the menu and says so when the save cannot be loaded', () => {
    const { store, onStart } = renderMenu({ canContinue: true });
    vi.spyOn(store, 'load').mockReturnValue(false);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(onStart).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/could not be loaded/i);
  });

  it('Settings shows the graphics options and goes back', () => {
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getByRole('button', { name: 'Lighting effects' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Resolution/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('button', { name: 'New Game' })).toBeTruthy();
  });

  it('New Game offers culture, location, land, woods, cozy and seed choices', () => {
    const { store } = renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    fireEvent.change(screen.getByLabelText('Culture'), { target: { value: 'saxon' } });
    fireEvent.change(screen.getByLabelText('Location'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Land'), { target: { value: 'flat' } });
    fireEvent.change(screen.getByLabelText('Woods'), { target: { value: 'thick' } });
    fireEvent.click(screen.getByLabelText('Cozy mode'));
    fireEvent.change(screen.getByLabelText('Map seed'), { target: { value: '42' } });
    fireEvent.click(screen.getByRole('button', { name: 'Found the village' }));
    expect(store.state.families[0].culture).toBe('saxon');
    expect(store.state.location).toBe('Between Szilágyság and Kalotaszeg');
    expect(store.state.settings.cozy).toBe(true);
    expect(store.state.rngSeed).toBe(42);
  });

  it('New Game lets you pick the map size, small by default', () => {
    const { store } = renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    const size = screen.getByLabelText('Map size') as HTMLSelectElement;
    expect(size.value).toBe('small');
    expect([...size.options].map((o) => o.value)).toEqual(['small', 'medium', 'large']);
    fireEvent.change(size, { target: { value: 'large' } });
    fireEvent.click(screen.getByRole('button', { name: 'Found the village' }));
    expect([store.state.map.width, store.state.map.height]).toEqual([180, 135]);
  });

  it('leaves everything random by default', () => {
    const { store } = renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    fireEvent.click(screen.getByRole('button', { name: 'Found the village' }));
    expect(store.state.settings.cozy).toBe(false);
    expect(store.state.families).toHaveLength(1);
    const plain = createInitialState(store.state.rngSeed, 'Újfalu');
    expect(store.state.map.heights).toEqual(plain.map.heights);
    expect(store.state.location).toBe(plain.location);
    expect(store.state.families[0].culture).toBe(plain.families[0].culture);
  });

  it('turns seed text into a stable seed', () => {
    expect(seedFromText('')).toBeUndefined();
    expect(seedFromText('123')).toBe(123);
    expect(seedFromText('Falu')).toBe(seedFromText(' Falu '));
    expect(seedFromText('Falu')).not.toBe(seedFromText('Fala'));
  });
});
