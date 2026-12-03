// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { GameStore } from '../sim/store';
import { GameProvider } from './useGame';
import { StartScreen } from './StartScreen';

afterEach(cleanup);

function renderWith(ui: React.ReactNode, store = new GameStore()) {
  render(<GameProvider store={store}>{ui}</GameProvider>);
  return store;
}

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
