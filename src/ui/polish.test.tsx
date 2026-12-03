// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { GameStore } from '../sim/store';
import { GameProvider } from './useGame';
import { Hints } from './Hints';
import { StartScreen } from './StartScreen';
import { useKeyboardControls } from './useKeyboardControls';

afterEach(cleanup);

function renderWith(ui: React.ReactNode, store = new GameStore()) {
  render(<GameProvider store={store}>{ui}</GameProvider>);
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
  it('space toggles pause, 1/2 set normal and fast', () => {
    const store = renderWith(<KeyProbe />);
    fireEvent.keyDown(window, { key: ' ' });
    expect(store.speed).toBe('normal');
    fireEvent.keyDown(window, { key: ' ' });
    expect(store.speed).toBe('paused');
    fireEvent.keyDown(window, { key: '2' });
    expect(store.speed).toBe('fast');
    fireEvent.keyDown(window, { key: '1' });
    expect(store.speed).toBe('normal');
  });
});
