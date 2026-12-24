// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import balance from '../sim/balance.json';
import { addBuilding } from '../sim/building';
import { festivalById, holdFestival } from '../sim/festival';
import { createFullVillage } from '../sim/state';
import { GameStore } from '../sim/store';
import { FestivalPanel } from './FestivalPanel';
import { FestivalResult } from './FestivalResult';
import { GameProvider } from './useGame';

afterEach(cleanup);

const LINE = () => `New must from the press house: +${festivalById('szuret').pressPoints}`;

function village(press: boolean) {
  const store = new GameStore(createFullVillage());
  addBuilding(store.state, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
  addBuilding(store.state, 'vineyard', { x: 26, y: 16, rot: 0 }, { done: true });
  if (press) addBuilding(store.state, 'pressHouse', { x: 30, y: 16, rot: 0 }, { done: true });
  store.state.day = 2 * balance.daysPerSeason + festivalById('szuret').day - 1;
  store.state.festival.next = { id: 'szuret', day: store.state.day + 1 };
  store.state.resources.food = 500;
  store.state.festival.feast = 60;
  return store;
}

describe.each([
  ['festival panel', false, () => <FestivalPanel />],
  ['festival result', true, () => <FestivalResult />],
] as const)('the press house line on the %s (#948)', (_, held, view) => {
  it.each([true, false])('shows it only with a press house: %s', (press) => {
    const store = village(press);
    if (held) {
      holdFestival(store.state, 'szuret');
      expect(store.state.festival.result?.held).toBe(true);
    }
    render(<GameProvider store={store}>{view()}</GameProvider>);
    if (press) expect(screen.getByText(LINE())).toBeTruthy();
    else expect(screen.queryByText(/New must/)).toBeNull();
  });
});
