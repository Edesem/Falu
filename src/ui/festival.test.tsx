// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { GameStore } from '../sim/store';
import { GameProvider } from './useGame';
import { FestivalPanel } from './FestivalPanel';

afterEach(cleanup);

function renderWith(ui: React.ReactNode, store = new GameStore()) {
  render(<GameProvider store={store}>{ui}</GameProvider>);
  return store;
}

describe('FestivalPanel', () => {
  it('lists what is still needed and lets you set the feast', () => {
    const store = renderWith(<FestivalPanel />);
    expect(screen.getByText('Build a village green')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Feast food'), { target: { value: '80' } });
    expect(store.state.festival.feast).toBe(80);
    expect(screen.getByTestId('festival-score').textContent).toMatch(/\d+/);
  });
});
