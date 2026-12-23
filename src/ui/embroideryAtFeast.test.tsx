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

function storeWithEmbroidery(pieces: number) {
  const store = new GameStore(createFullVillage());
  store.state.products.embroidery = pieces;
  store.state.resources.food = 100;
  store.state.festival.feast = 40;
  return store;
}

const line = (pieces: string, count: number) => `Embroidery on show from the stores: ${pieces} (+${count * balance.festival.embroideryPoints} decoration points)`;

function renderPanel(store: GameStore) {
  render(
    <GameProvider store={store}>
      <FestivalPanel />
    </GameProvider>,
  );
}

describe('embroidery on show in the festival panel', () => {
  it('says how many pieces from the stores are on show and what they add', () => {
    renderPanel(storeWithEmbroidery(balance.festival.embroideryMax + 3));
    expect(screen.getByTestId('festival-embroidery').textContent).toBe(line(`${balance.festival.embroideryMax} pieces`, balance.festival.embroideryMax));
  });

  it('counts a single piece in the singular', () => {
    renderPanel(storeWithEmbroidery(1.5));
    expect(screen.getByTestId('festival-embroidery').textContent).toBe(line('1 piece', 1));
  });

  it('says nothing when there is no whole piece', () => {
    renderPanel(storeWithEmbroidery(0.9));
    expect(screen.queryByTestId('festival-embroidery')).toBeNull();
  });
});

describe('embroidery on show in the festival result', () => {
  it('names the pieces that were on show, even after they are sold', () => {
    const store = storeWithEmbroidery(2);
    // A green and a musician, so the festival is held.
    addBuilding(store.state, 'green', { x: 10, y: 10, rot: 0 }, { done: true });
    store.state.villagers[0].job = 'musician';
    holdFestival(store.state);
    expect(store.state.festival.result?.held).toBe(true);
    store.state.products.embroidery = 0;
    render(
      <GameProvider store={store}>
        <FestivalResult />
      </GameProvider>,
    );
    expect(screen.getByTestId('festival-embroidery').textContent).toBe(line('2 pieces', 2));
  });
});
