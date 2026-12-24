// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import balance from '../sim/balance.json';
import { fortuneOf } from '../sim/fortune';
import { befriend } from '../sim/friendship';
import { createFullVillage } from '../sim/state';
import { GameStore } from '../sim/store';
import { knownNeighbours } from '../sim/testing/knownNeighbours';
import { RegionPanel } from './RegionPanel';
import { UiProvider, useUi } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

let ui: ReturnType<typeof useUi>;
function UiProbe() {
  ui = useUi();
  return null;
}

function show(store: GameStore) {
  render(
    <GameProvider store={store}>
      <UiProvider>
        <RegionPanel />
        <UiProbe />
      </UiProvider>
    </GameProvider>,
  );
  return store;
}

/** The test village's three neighbours, given places on the map. */
function placed() {
  const store = new GameStore(knownNeighbours(createFullVillage()));
  store.state.neighbours.forEach((n, i) => Object.assign(n, { x: 10 + 20 * i, y: 15 + 10 * i }));
  return store;
}

const row = (name: string) => screen.getByRole('heading', { name }).closest('li')!;

describe('RegionPanel', () => {
  it('says nothing about villages not yet found', () => {
    const store = new GameStore(createFullVillage(4));
    store.state.neighbours.forEach((n) => delete n.foundOn);
    show(store);
    expect(document.body.textContent).toContain('You know of no other village yet. Send someone into the mist to look.');
    for (const n of store.state.neighbours) expect(document.body.innerHTML).not.toContain(n.name);
  });

  it('lists only the found ones, in the rows and on the map', () => {
    const store = placed();
    delete store.state.neighbours[1].foundOn;
    show(store);
    const [first, hidden, third] = store.state.neighbours.map((n) => n.name);
    expect(row(first)).toBeTruthy();
    expect(screen.getByRole('button', { name: `${third}: show` })).toBeTruthy();
    expect(document.body.innerHTML).not.toContain(hidden);
  });

  it('tells each one’s people, size, nature, trade, harvest, friendship and last memories', () => {
    const store = placed();
    const s = store.state;
    s.day = 2 * balance.daysPerSeason;
    while (fortuneOf(s, 1) !== 'good') s.day += 4 * balance.daysPerSeason;
    s.neighbours[1].friendship = 44;
    for (let i = 1; i <= 4; i++) befriend(s, 1, 0, 'help', `Deed number ${i}.`);
    show(store);
    const text = row(s.neighbours[1].name).textContent!;
    for (const part of ['Romanian', 'large village', 'quiet', 'known for wood', 'A good harvest', 'on good terms', 'Deed number 4.', 'Deed number 2.']) expect(text).toContain(part);
    expect(text).not.toContain('Deed number 1.');
    expect(within(row(s.neighbours[1].name)).getByRole('progressbar').getAttribute('aria-valuenow')).toBe('44');
  });

  it('moves the camera to a village clicked on the map, and marks its row', () => {
    const store = placed();
    show(store);
    const n = store.state.neighbours[2];
    fireEvent.click(screen.getByRole('button', { name: `${n.name}: show` }));
    expect(ui.focus).toMatchObject({ x: n.x, y: n.y });
    expect(row(n.name).getAttribute('aria-current')).toBe('true');
  });

  it('keeps a long name clear of the map’s sides', () => {
    const store = placed();
    const n = store.state.neighbours[1];
    n.x = 1;
    show(store);
    const label = screen.getByRole('button', { name: `${n.name}: show` }).querySelector('text')!;
    expect(Number(label.getAttribute('x'))).toBeGreaterThan(n.name.length);
  });

  it('keeps a village off the map at its edge', () => {
    const store = new GameStore(knownNeighbours(createFullVillage()));
    show(store);
    const svg = document.querySelector('svg.region-map')!;
    for (const c of svg.querySelectorAll('circle')) {
      expect(Number(c.getAttribute('cx'))).toBeGreaterThanOrEqual(0);
      expect(Number(c.getAttribute('cy'))).toBeGreaterThanOrEqual(0);
    }
  });
});
