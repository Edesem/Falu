// @vitest-environment jsdom
import { act, render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { createInitialState } from '../sim/state';
import balance from '../sim/balance.json';
import { GameStore } from '../sim/store';
import { eventById } from '../sim/events';
import { GameProvider } from './useGame';
import { EventCard } from './EventCard';

afterEach(cleanup);

const def = eventById('wedding-feast')!;
const MS_PER_DAY = balance.secondsPerDay * 1000;

function setup(food = 50) {
  const store = new GameStore(createInitialState(1));
  store.state.resources.food = food;
  store.state.events.pending = { id: def.id, day: 0 };
  render(<GameProvider store={store}><EventCard /></GameProvider>);
  return store;
}

describe('EventCard', () => {
  it('shows nothing without a pending event', () => {
    const store = new GameStore(createInitialState(1));
    render(<GameProvider store={store}><EventCard /></GameProvider>);
    expect(screen.queryByTestId('event-card')).toBeNull();
  });

  it('shows the title, the text and both options with their costs', () => {
    setup();
    const card = screen.getByTestId('event-card');
    expect(card.textContent).toContain(def.title);
    expect(card.textContent).toContain(def.text);
    expect(screen.getByRole('button', { name: /Spend 15 food/ }).textContent).toContain('Costs 15 food');
    expect(screen.getByRole('button', { name: /Keep it simple/ })).toBeTruthy();
  });

  it('disables an option the village cannot pay for', () => {
    setup(2);
    expect((screen.getByRole('button', { name: /Spend 15 food/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: /Keep it simple/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('answers: pays, writes the chronicle and closes the card', () => {
    const store = setup();
    fireEvent.click(screen.getByRole('button', { name: /Spend 15 food/ }));
    expect(store.state.resources.food).toBe(35);
    expect(store.state.events.pending).toBeUndefined();
    expect(store.state.log.some((l) => l.chronicle && l.text.includes(def.title))).toBe(true);
    expect(screen.queryByTestId('event-card')).toBeNull();
  });

  it('pauses the game while open and resumes after the answer', () => {
    const store = setup();
    store.state.events.pending = undefined;
    store.setSpeed('normal');
    store.state.events.pending = { id: def.id, day: 0 };
    store.elapse(MS_PER_DAY + 1);
    expect(store.speed).toBe('paused');
    fireEvent.click(screen.getByRole('button', { name: /Keep it simple/ }));
    expect(store.speed).toBe('normal');
  });

  it('stays paused after the answer while a season summary is still open', () => {
    const store = setup();
    store.state.summary = { year: 1, season: 'summer', food: 0, wood: 0, stone: 0, people: 0, peopleChange: 0, next: '', story: '' };
    store.setSpeed('paused');
    fireEvent.click(screen.getByRole('button', { name: /Keep it simple/ }));
    expect(store.speed).toBe('paused');
  });
});

describe('EventCard keyboard', () => {
  const card = () => screen.getByTestId('event-card');

  it('is a modal dialog and says that time stands still', () => {
    setup();
    expect(card().getAttribute('aria-modal')).toBe('true');
    expect(card().textContent).toContain('Time stands still until you choose');
  });

  it('focuses the first choice', () => {
    setup();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Spend 15 food/ }));
  });

  it('focuses the next choice when the first cannot be paid for', () => {
    setup(2);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Keep it simple/ }));
  });

  it('focuses the card that follows another', () => {
    const store = setup();
    act(() => {
      (document.activeElement as HTMLElement).blur();
      store.state.events.pending = { id: 'pedlar-seed', day: 1 };
      store.setSpeed('paused');
    });
    expect(card().contains(document.activeElement)).toBe(true);
  });

  it('keeps keys from the game behind it, and lets Space neither play nor choose', () => {
    const store = setup();
    const heard = vi.fn();
    window.addEventListener('keydown', heard);
    const plain = fireEvent.keyDown(document.activeElement!, { key: ' ' });
    fireEvent.keyDown(document.activeElement!, { key: 'b' });
    window.removeEventListener('keydown', heard);
    expect(plain).toBe(false); // default prevented
    expect(heard).not.toHaveBeenCalled();
    expect(store.state.events.pending).toBeDefined();
  });

  it('lets the dev menu key through', () => {
    setup();
    const heard = vi.fn();
    window.addEventListener('keydown', heard);
    fireEvent.keyDown(document.activeElement!, { key: '`', code: 'Backquote' });
    window.removeEventListener('keydown', heard);
    expect(heard).toHaveBeenCalled();
  });

  it('keeps Tab inside the card', () => {
    setup();
    const first = screen.getByRole('button', { name: /Spend 15 food/ });
    const last = screen.getByRole('button', { name: /Keep it simple/ });
    last.focus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it('keeps the focus when the backdrop is pressed', () => {
    setup();
    expect(fireEvent.mouseDown(card().parentElement!)).toBe(false);
  });
});

describe('EventCard consequences', () => {
  it('says on each choice what it will do, one line for each thing', () => {
    setup();
    const spend = within(screen.getByRole('button', { name: /Spend 15 food/ }));
    expect(spend.getByText('Happy village for 5 days')).toBeTruthy();
    expect(spend.getByText('+1 Renown')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Keep it simple/ }).textContent).toContain('Nothing changes');
  });
});
