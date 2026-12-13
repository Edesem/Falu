// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { GameStore } from '../sim/store';
import { GameProvider } from './useGame';
import { UiProvider } from './uiState';
import { Hints } from './Hints';
import { StartScreen } from './StartScreen';
import { isGameKey, useKeyboardControls } from './useKeyboardControls';

afterEach(cleanup);

function renderWith(ui: React.ReactNode, store = new GameStore()) {
  render(
    <GameProvider store={store}>
      <UiProvider>{ui}</UiProvider>
    </GameProvider>,
  );
  return store;
}

describe('Hints', () => {
  it('shows first-year tips and can be hidden', () => {
    renderWith(<Hints />);
    expect(screen.getByText(/Winter is coming in 90 days/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hide hints' }));
    expect(screen.queryByText(/Winter is coming/)).toBeNull();
  });
});

describe('StartScreen', () => {
  it('names the village and starts a new game', () => {
    const onDone = vi.fn();
    const store = renderWith(<StartScreen onDone={onDone} />);
    fireEvent.change(screen.getByLabelText('Village name'), { target: { value: 'Fenyves' } });
    fireEvent.click(screen.getByRole('button', { name: 'Found the village' }));
    expect(store.state.villageName).toBe('Fenyves');
    expect(onDone).toHaveBeenCalled();
  });
});

function KeyProbe() {
  useKeyboardControls();
  return null;
}

describe('keyboard speed controls', () => {
  it('space toggles pause, Z/X/C set normal, fast and fastest', () => {
    const store = renderWith(<KeyProbe />);
    fireEvent.keyDown(window, { key: ' ' });
    expect(store.speed).toBe('normal');
    fireEvent.keyDown(window, { key: ' ' });
    expect(store.speed).toBe('paused');
    fireEvent.keyDown(window, { key: 'x' });
    expect(store.speed).toBe('fast');
    fireEvent.keyDown(window, { key: 'z' });
    expect(store.speed).toBe('normal');
    fireEvent.keyDown(window, { key: 'C' });
    expect(store.speed).toBe('fastest');
    fireEvent.keyDown(window, { key: '3' });
    expect(store.speed).toBe('fastest');
  });

  it('holding space toggles once, and shortcuts with Ctrl, Alt or Cmd are left alone', () => {
    const store = renderWith(<KeyProbe />);
    fireEvent.keyDown(window, { key: ' ' });
    fireEvent.keyDown(window, { key: ' ', repeat: true });
    fireEvent.keyDown(window, { key: ' ', repeat: true });
    expect(store.speed).toBe('normal');
    fireEvent.keyDown(window, { key: 'x', ctrlKey: true });
    fireEvent.keyDown(window, { key: 'x', metaKey: true });
    fireEvent.keyDown(window, { key: 'x', altKey: true });
    expect(store.speed).toBe('normal');
  });
});

describe('which key presses steer the game', () => {
  it('ignores typing in form fields and keys held with modifiers', () => {
    const input = document.createElement('input');
    const div = document.createElement('div');
    expect(isGameKey(new KeyboardEvent('keydown', { key: 'ArrowUp' }), div)).toBe(true);
    expect(isGameKey(new KeyboardEvent('keydown', { key: 'ArrowUp' }), input)).toBe(false);
    expect(isGameKey(new KeyboardEvent('keydown', { key: 'ArrowUp', ctrlKey: true }), div)).toBe(false);
  });
});
