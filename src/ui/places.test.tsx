// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { addBuilding } from '../sim/building';
import { openPlaces, placeDef } from '../sim/places';
import { createInitialState } from '../sim/state';
import { GameStore } from '../sim/store';
import { Discoveries } from './Discoveries';
import { EventCard } from './EventCard';
import { Inspector } from './Inspector';
import { Minimap } from './Minimap';
import { UnlockCelebration } from './UnlockCelebration';
import { UiProvider, useUi } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

function FocusProbe() {
  const { focus } = useUi();
  return <div data-testid="focus">{focus ? `${focus.x},${focus.y}` : ''}</div>;
}

function setup(ui: React.ReactNode) {
  const store = new GameStore(createInitialState(3));
  render(
    <GameProvider store={store}>
      <UiProvider>
        {ui}
        <FocusProbe />
      </UiProvider>
    </GameProvider>,
  );
  return { store, s: store.state, place: openPlaces(store.state)[0] };
}

describe('hidden places on the screen', () => {
  it('a rumour says what people say; clicking it goes there and offers to send someone', () => {
    const { s, place } = setup(<><Discoveries /><Inspector /></>);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(placeDef(place.kind)!.rumour.slice(0, 20)) }));
    expect(screen.getByTestId('focus').textContent).toBe(`${place.x},${place.y}`);
    fireEvent.click(screen.getAllByRole('button', { name: /^Send / })[0]);
    expect(s.villagers.filter((v) => v.task?.type === 'go' && v.task.placeId === place.id)).toHaveLength(1);
    expect(screen.getByText(/is on the way/)).toBeTruthy();
  });

  it('does not give away what a rumour is about before it is seen', () => {
    const { store, place } = setup(<><Discoveries /><Inspector /></>);
    const name = placeDef(place.kind)!.name;
    fireEvent.click(screen.getByTestId(`place-${place.id}`));
    expect(screen.queryByRole('heading', { name })).toBeNull();
    act(() => {
      place.seenOn = 0;
      store.setSpeed('paused');
    });
    expect(screen.getByRole('heading', { name })).toBeTruthy();
  });

  it('counts the places visited', () => {
    const { store, s, place } = setup(<Discoveries />);
    const total = s.places.length;
    expect(screen.getByTestId('places-count').textContent).toBe(`0 / ${total}`);
    act(() => {
      place.visitedOn = 0;
      store.setSpeed('paused');
    });
    expect(screen.getByTestId('places-count').textContent).toBe(`1 / ${total}`);
  });

  it('the minimap marks only the places the village knows of, and a click moves the view', () => {
    const { s, place } = setup(<Minimap />);
    expect(screen.getAllByTestId(/^map-place-/)).toHaveLength(openPlaces(s).length);
    expect(openPlaces(s).length).toBeLessThan(s.places.length);
    fireEvent.click(screen.getByTestId(`map-place-${place.id}`));
    expect(screen.getByTestId('focus').textContent).toBe(`${place.x},${place.y}`);
    const canvas = screen.getByRole('img', { name: /map/i });
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 150 }) as DOMRect;
    fireEvent.click(canvas, { clientX: 100, clientY: 75 });
    expect(screen.getByTestId('focus').textContent).toBe(`${s.map.width / 2},${s.map.height / 2}`);
  });

  it('news is told once', () => {
    const { store, s } = setup(<UnlockCelebration />);
    act(() => {
      s.news.push('Found: old orchard, east of the village.');
      store.setSpeed('paused');
    });
    expect(screen.getByTestId('celebration').textContent).toContain('old orchard');
    expect(s.news).toEqual([]);
  });

  it('the card shuts an option the village is not ready for, and says why', () => {
    const { store, s, place } = setup(<EventCard />);
    act(() => {
      place.kind = 'travellers-fire';
      s.events.pending = { id: 'travellers-fire', day: 0, placeId: place.id };
      store.setSpeed('paused');
    });
    const settle = () => screen.getByRole('button', { name: /settle with us/ }) as HTMLButtonElement;
    expect(settle().disabled).toBe(true);
    expect(settle().textContent).toMatch(/empty house/);
    expect(settle().textContent!.match(/empty house/g)).toHaveLength(1);
    act(() => {
      addBuilding(s, 'house', { x: 5, y: 5, rot: 0 }, { done: true });
      store.setSpeed('paused');
    });
    expect(settle().disabled).toBe(false);
  });

  it('the day goes on after a place card, on a market day too', () => {
    const { store, s, place } = setup(<EventCard />);
    act(() => {
      s.market = { day: s.day, open: false } as typeof s.market;
      s.events.pending = { id: place.kind, day: s.day, placeId: place.id };
      store.setSpeed('paused');
    });
    fireEvent.click(screen.getAllByRole('button')[0]);
    expect(store.speed).toBe('normal');
  });
});
