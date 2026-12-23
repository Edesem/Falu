// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { addBuilding } from '../sim/building';
import balance from '../sim/balance.json';
import { FESTIVALS, holdFestival, setFestivalCalendar } from '../sim/festival';
import { createFullVillage } from '../sim/state';
import { GameStore } from '../sim/store';
import { FestivalPanel } from './FestivalPanel';
import { FestivalResult } from './FestivalResult';
import { GameProvider } from './useGame';

beforeEach(() => setFestivalCalendar(FESTIVALS.filter((d) => d.id === 'harvest')));
afterEach(() => {
  cleanup();
  setFestivalCalendar(FESTIVALS);
});

function storeWithBread(bread: number, feast = 40) {
  const store = new GameStore(createFullVillage());
  store.state.products.bread = bread;
  store.state.resources.food = 100;
  store.state.festival.feast = feast;
  return store;
}

const points = (loaves: number) => loaves * balance.festival.breadPoints;

describe('bread on the table in the festival panel', () => {
  it('says how many loaves the feast will eat and what they add', () => {
    render(
      <GameProvider store={storeWithBread(50)}>
        <FestivalPanel />
      </GameProvider>,
    );
    expect(screen.getByTestId('festival-bread').textContent).toBe(`Bread on the table: ${balance.festival.breadMax} loaves (+${points(balance.festival.breadMax)} feast points)`);
  });

  it('says nothing about bread when there is none to put out', () => {
    render(
      <GameProvider store={storeWithBread(0)}>
        <FestivalPanel />
      </GameProvider>,
    );
    expect(screen.queryByTestId('festival-bread')).toBeNull();
  });
});

describe('bread on the table in the festival result', () => {
  it('names the loaves that were eaten', () => {
    const store = storeWithBread(1);
    // A green and a musician, so the festival is held.
    addBuilding(store.state, 'green', { x: 10, y: 10, rot: 0 }, { done: true });
    store.state.villagers[0].job = 'musician';
    holdFestival(store.state);
    expect(store.state.festival.result?.held).toBe(true);
    render(
      <GameProvider store={store}>
        <FestivalResult />
      </GameProvider>,
    );
    expect(screen.getByTestId('festival-bread').textContent).toBe(`Bread on the table: 1 loaf (+${points(1)} feast points)`);
  });
});
