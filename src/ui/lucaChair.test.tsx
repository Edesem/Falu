// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import balance from '../sim/balance.json';
import { createFullVillage } from '../sim/state';
import { GameStore } from '../sim/store';
import { GameProvider } from './useGame';
import { LucaChairSection } from './LucaChairSection';

afterEach(cleanup);

function renderOn(day: number) {
  const store = new GameStore(createFullVillage());
  store.state.families.forEach((f) => (f.culture = 'hungarian'));
  store.state.day = day;
  render(
    <GameProvider store={store}>
      <LucaChairSection />
    </GameProvider>,
  );
  return store;
}

const WINTER = 3 * balance.daysPerSeason;

describe("Luca's chair section", () => {
  it('offers a villager for the chair and shows how far it is', () => {
    const store = renderOn(WINTER);
    const worker = store.state.villagers.find((v) => v.age >= balance.comingOfAgeYears)!;
    expect(screen.getByText(new RegExp(`0 of ${balance.lucaChair.pieces} pieces`))).toBeTruthy();
    fireEvent.click(screen.getByRole('combobox', { name: "Who makes Luca's chair" }));
    fireEvent.click(screen.getAllByRole('option', { name: new RegExp(worker.name) })[0]);
    expect(store.state.lucaChair?.workerId).toBeDefined();
  });

  it('says to cancel the order when its maker has been sent somewhere (#941)', () => {
    const store = new GameStore(createFullVillage());
    store.state.families.forEach((f) => (f.culture = 'hungarian'));
    store.state.day = WINTER;
    store.state.resources.wood = 500;
    const maker = store.state.villagers.find((v) => v.age >= balance.comingOfAgeYears)!;
    store.dispatch({ type: 'setLucaChairWorker', villagerId: maker.id });
    maker.task = { type: 'go' } as typeof maker.task;
    render(
      <GameProvider store={store}>
        <LucaChairSection />
      </GameProvider>,
    );
    expect(screen.getByText(/until you cancel that order/)).toBeTruthy();
  });

  it('shows nothing outside the chair’s days', () => {
    renderOn(0);
    expect(screen.queryByRole('combobox')).toBeNull();
  });
});
