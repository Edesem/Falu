// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import balance from '../sim/balance.json';
import { storageCap } from '../sim/building';
import { createFullVillage, type Culture, type FamilyCandidate } from '../sim/state';
import { GameStore } from '../sim/store';
import { FestivalResult } from './FestivalResult';
import { Settlers } from './Settlers';
import { GameProvider } from './useGame';

afterEach(cleanup);

const FOOD = balance.cultures.newcomerFieldFood;

const candidate = (surname: string, culture: Culture = 'romanian'): FamilyCandidate => ({
  surname,
  culture,
  trade: ['farmer'],
  tradeSkill: 0.1,
  color: '#000000',
  members: [{ name: 'Ana', age: 30, sex: 'f' }],
});

/** A store with `room` food left in the stores. */
function storeWithRoom(room: number) {
  const store = new GameStore(createFullVillage());
  store.state.resources.food = storageCap(store.state) - room;
  return store;
}

describe('the food a newcomer brings, on the card that offers the family', () => {
  const settlers = (room: number, culture?: Culture) => {
    const store = storeWithRoom(room);
    store.state.settlers = candidate('Olaru', culture);
    render(
      <GameProvider store={store}>
        <Settlers />
      </GameProvider>,
    );
    return document.querySelector('.field-food')!.textContent;
  };

  it('is the whole of it when the stores have room', () => {
    expect(settlers(FOOD)).toBe(`Brings ${FOOD} food from their field`);
  });

  it('says how much fits when the stores are nearly full', () => {
    expect(settlers(10.6)).toBe(`Brings ${FOOD} food from their field, but the stores have room for only 10`);
  });

  it('says when nothing fits', () => {
    expect(settlers(-5)).toBe(`Brings ${FOOD} food from their field, but the stores are full`);
  });

  it('keeps to the field when a family has none', () => {
    expect(settlers(0, 'roma')).toBe('Arrives without a field');
  });

  it('leaves less room for a second family once the first is picked', () => {
    const store = storeWithRoom(FOOD + 5);
    store.state.festival.result = { id: 'harvest', name: 'the harvest festival', held: true, score: 50, parts: { feast: 0, music: 0, houses: 0 }, problems: [] } as never;
    store.state.festival.offer = { picks: 2, candidates: [candidate('Olaru'), candidate('Pescaru')] };
    render(
      <GameProvider store={store}>
        <FestivalResult />
      </GameProvider>,
    );
    fireEvent.click(screen.getByLabelText('The Olaru family'));
    const [first, second] = [...document.querySelectorAll('.field-food')].map((e) => e.textContent);
    expect(first).toBe(`Brings ${FOOD} food from their field`);
    expect(second).toBe(`Brings ${FOOD} food from their field, but the stores have room for only 5`);
    // The family picked first is welcomed first, so picking the second takes nothing from it.
    fireEvent.click(screen.getByLabelText('The Pescaru family'));
    expect([...document.querySelectorAll('.field-food')].map((e) => e.textContent)).toEqual([first, second]);
  });
});
