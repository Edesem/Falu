// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import balance from '../sim/balance.json';
import { createFullVillage, type LogEntry } from '../sim/state';
import { GameStore } from '../sim/store';
import { ICONS } from './icons';
import { GameProvider } from './useGame';
import { NEWS_KINDS, VillageLog } from './VillageLog';

const DAYS = balance.daysPerSeason;
afterEach(cleanup);

function open(log: LogEntry[], day = log.at(-1)?.day ?? 0) {
  const store = new GameStore(createFullVillage());
  store.state.log = log;
  store.state.day = day;
  return render(<GameProvider store={store}><VillageLog /></GameProvider>);
}
const season = (i: number, n = 9): LogEntry[] => Array.from({ length: n }, (_, k) => ({ day: i * DAYS + k, kind: 'people', text: `news ${i}/${k}`, chronicle: true }));
const born: LogEntry = { day: 1, kind: 'birth', chronicle: true, text: 'Pál Ács was born to Anna Ács.' };
const idle: LogEntry = { day: 1, kind: 'work', who: 'Anna Ács', text: 'Anna Ács found the stores full. Now idle.' };
const view = (name: RegExp) => screen.getByRole('radio', { name });

describe('the News menu', () => {
  it('has a picture and a name for every kind of news', () => {
    const { container } = open([born, idle]);
    expect(container.querySelectorAll('li.news-row svg')).toHaveLength(2);
    expect(screen.getByText('Birth:').className).toBe('sr-only');
    for (const k of Object.values(NEWS_KINDS)) expect(ICONS[k.icon]).toBeDefined();
    expect(new Set(Object.values(NEWS_KINDS).map((k) => k.icon)).size).toBe(Object.keys(NEWS_KINDS).length);
  });

  it('marks important news and quiet news apart', () => {
    open([born, idle]);
    expect(screen.getByText(born.text).closest('li.news-row')!.getAttribute('data-level')).toBe('major');
    expect(screen.getByText(idle.text).closest('li.news-row')!.getAttribute('data-level')).toBe('minor');
  });

  it('writes a date once, over everything that happened on it', () => {
    open([born, idle], 4);
    expect(screen.getAllByText('Day 2')).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Spring, year 1' })).toBeTruthy();
  });

  it('chooses between all news and the chronicle, by mouse and by keys, and says what each is', () => {
    open([born, idle]);
    expect(view(/all news/i).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(view(/chronicle/i));
    expect(view(/chronicle/i).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText(/worth remembering/i)).toBeTruthy();
    expect(screen.queryByText(idle.text)).toBeNull();
    expect(screen.getByRole('heading', { name: 'Year 1' })).toBeTruthy();
    fireEvent.keyDown(view(/chronicle/i), { key: 'ArrowLeft' });
    expect(view(/all news/i).getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(view(/all news/i));
  });

  it('reaches older news a season at a time, down to the first day', () => {
    open([...season(0), ...season(1), ...season(2)]);
    expect(screen.queryByText('news 1/0')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Older news: Summer, year 1' }));
    expect(screen.getByText('news 1/0')).toBeTruthy();
    expect(screen.queryByText('news 0/0')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Older news: Spring, year 1' }));
    expect(screen.getByText('news 0/0')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /older/i })).toBeNull();
    // The button that had the focus is gone: it goes to the list, not back to the top of the page.
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'All news' }));
  });

  it('starts from the latest news again when another game is loaded while it is open', () => {
    const store = new GameStore(createFullVillage());
    store.state.log = season(0);
    store.save();
    store.state.log = [...season(0), ...season(5)];
    store.state.day = 5 * DAYS + 9;
    render(<GameProvider store={store}><VillageLog /></GameProvider>);
    expect(screen.queryByText('news 0/0')).toBeNull();
    act(() => void store.load());
    expect(screen.getByText('news 0/0')).toBeTruthy();
  });

  it('shows everyone behind "and 3 others" on request', () => {
    open(['Anna Ács', 'Pál Ács', 'Éva Kis', 'Ion Pop'].map((who) => ({ ...idle, who, text: idle.text.replace('Anna Ács', who) })));
    const row = screen.getByText(/and 3 others/).closest('details')!;
    expect(within(row).getByText('Anna Ács, Pál Ács, Éva Kis, Ion Pop')).toBeTruthy();
  });

  it('keeps the keys that move the list from moving the camera or pausing the game', () => {
    open([born]);
    const heard = vi.fn();
    window.addEventListener('keydown', heard);
    const list = screen.getByRole('region', { name: 'All news' });
    for (const key of ['ArrowDown', 'PageDown', ' ']) fireEvent.keyDown(list, { key });
    expect(heard).not.toHaveBeenCalled();
    fireEvent.keyDown(list, { key: 'Escape' });
    expect(heard).toHaveBeenCalledTimes(1);
    window.removeEventListener('keydown', heard);
  });

  it('says what will be written while there is nothing yet, in both views', () => {
    open([]);
    expect(screen.getByText(/nothing has happened yet/i)).toBeTruthy();
    fireEvent.click(view(/chronicle/i));
    expect(screen.getByText(/first birth, wedding or festival/i)).toBeTruthy();
  });
});
