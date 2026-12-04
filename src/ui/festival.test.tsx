// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { addBuilding } from '../sim/building';
import { createFullVillage } from '../sim/state';
import { GameStore } from '../sim/store';
import { advanceDay } from '../sim/tick';
import { GameProvider } from './useGame';
import { FestivalPanel } from './FestivalPanel';
import { FestivalResult } from './FestivalResult';

afterEach(cleanup);

function renderWith(ui: React.ReactNode, store = new GameStore(createFullVillage())) {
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

describe('FestivalPanel winter warning', () => {
  it('cautions when the feast would leave too little food for winter', () => {
    const store = new GameStore(createFullVillage());
    store.state.resources.food = 120;
    store.state.festival.feast = 100;
    renderWith(<FestivalPanel />, store);
    expect(screen.getByText(/After the feast 20 food is left/)).toBeTruthy();
  });
});

describe('FestivalResult', () => {
  it('shows the score and lets you welcome a family', () => {
    const store = new GameStore(createFullVillage());
    addBuilding(store.state, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
    store.state.festival.feast = 60;
    while (store.state.day < 60) advanceDay(store.state);
    store.state.summary = undefined;
    renderWith(<FestivalResult />, store);
    expect(screen.getByRole('dialog').textContent).toMatch(/115/);
    const first = store.state.festival.offer!.candidates[0];
    fireEvent.click(screen.getByLabelText(new RegExp(`The ${first.surname} family`)));
    fireEvent.click(screen.getByRole('button', { name: 'Welcome' }));
    expect(store.state.families.some((f) => f.surname === first.surname)).toBe(true);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('modal order', () => {
  it('the season summary waits until the festival card is closed', async () => {
    const { SeasonSummary } = await import('./SeasonSummary');
    const store = new GameStore(createFullVillage());
    while (store.state.day < 60) advanceDay(store.state);
    renderWith(<SeasonSummary />, store);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
