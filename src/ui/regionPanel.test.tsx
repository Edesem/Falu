// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import balance from '../sim/balance.json';
import { fortuneOf } from '../sim/fortune';
import { befriend } from '../sim/friendship';
import { createFullVillage } from '../sim/state';
import { GameStore } from '../sim/store';
import { knownNeighbours } from '../sim/testing/knownNeighbours';
import { RegionPanel } from './RegionPanel';
import { UiProvider, useUi } from './uiState';
import { vi } from 'vitest';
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

  it('scrolls to a picked row once, not at every change after', () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const store = show(placed());
    fireEvent.click(screen.getByRole('button', { name: `${store.state.neighbours[2].name}: show` }));
    act(() => store.skipDays(1));
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it('keeps Space on a village to the map, not the game’s pause', () => {
    const store = show(placed());
    const heard = vi.fn();
    window.addEventListener('keydown', heard);
    fireEvent.keyDown(screen.getByRole('button', { name: `${store.state.neighbours[0].name}: show` }), { key: ' ' });
    window.removeEventListener('keydown', heard);
    expect(heard).not.toHaveBeenCalled();
  });

  it('gives React no cleanup from scrolling, whatever scrolling returns', () => {
    Element.prototype.scrollIntoView = vi.fn(() => Promise.resolve()) as unknown as Element['scrollIntoView'];
    const store = show(placed());
    const pick = (i: number) => fireEvent.click(screen.getByRole('button', { name: `${store.state.neighbours[i].name}: show` }));
    pick(2);
    expect(() => pick(1)).not.toThrow();
  });

  it('writes larger on the map of a larger land, so it reads the same', () => {
    const size = (times: number) => {
      const store = placed();
      store.state.map.width *= times;
      store.state.map.height *= times;
      show(store);
      const font = parseFloat((document.querySelector('svg.region-map') as SVGElement).style.fontSize);
      cleanup();
      return font;
    };
    expect(size(2)).toBeCloseTo(2 * size(1));
  });

  it('keeps the names of villages close together apart', () => {
    const store = placed();
    const [a, b] = store.state.neighbours;
    Object.assign(a, { x: 30, y: 20, name: 'Nyírfalva' });
    Object.assign(b, { x: 34, y: 20, name: 'Kisfalu' });
    show(store);
    const y = (name: string) => Number(screen.getByRole('button', { name: `${name}: show` }).querySelector('text')!.getAttribute('y'));
    const font = parseFloat((document.querySelector('svg.region-map') as SVGElement).style.fontSize);
    expect(Math.abs(y('Nyírfalva') - y('Kisfalu'))).toBeGreaterThanOrEqual(font);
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

describe('RegionPanel: helping', () => {
  const asked = () => {
    const store = placed();
    store.state.regional = { ask: { neighbour: 1, what: 'church', until: 15 } };
    return store;
  };

  it('offers to send one to three helpers to whoever asks, and to call them home', () => {
    const store = asked();
    show(store);
    const asking = row(store.state.neighbours[1].name);
    expect(asking.textContent).toContain('building a church');
    expect(within(row(store.state.neighbours[0].name)).queryByRole('button', { name: /^Send/ })).toBeNull();
    fireEvent.click(within(asking).getByRole('button', { name: 'Send 2' }));
    expect(store.state.regional?.help?.count).toBe(2);
    expect(row(store.state.neighbours[1].name).textContent).toContain('2 helpers');
    fireEvent.click(screen.getByRole('button', { name: 'Call them home' }));
    expect(store.state.regional?.help).toBeUndefined();
  });

  it('says why helpers cannot go', () => {
    const store = asked();
    store.state.villagers.forEach((v) => (v.age = 5));
    show(store);
    const send = screen.getByRole('button', { name: 'Send 1' }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    expect(send.title).toContain('free to go');
  });
});

describe('RegionPanel: working together', () => {
  const friends = () => {
    const store = placed();
    store.state.map.streams = [];
    store.state.neighbours[0].friendship = balance.regional.joint.from;
    Object.assign(store.state.resources, { wood: 300, stone: 300 });
    return store;
  };

  it('offers a road to a friend with its cost, and says why not to the rest', () => {
    const store = friends();
    show(store);
    const [first, second] = store.state.neighbours.map((n) => n.name);
    const other = within(row(second)).getByRole('button', { name: /^Build a road/ }) as HTMLButtonElement;
    expect(other.disabled).toBe(true);
    expect(row(second).textContent).toContain('They do not know us well enough yet');
    fireEvent.click(within(row(first)).getByRole('button', { name: 'Build a road (60 wood, 60 stone)' }));
    expect(store.state.regional?.project?.neighbour).toBe(0);
    expect(row(first).textContent).toContain('Building the road');
    expect(within(row(first)).queryByRole('button', { name: /^Build a/ })).toBeNull();
  });

  it('draws each finished one on the map, a bridge told apart', () => {
    const store = friends();
    store.state.neighbours[0].road = { kind: 'road', builtOn: 0 };
    store.state.neighbours[2].road = { kind: 'bridge', builtOn: 0 };
    show(store);
    expect(document.querySelectorAll('svg.region-map line')).toHaveLength(2);
    expect(document.querySelectorAll('svg.region-map line.bridge')).toHaveLength(1);
    expect(row(store.state.neighbours[2].name).textContent).toContain('A bridge joins us');
  });
});
