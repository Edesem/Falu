// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { addBuilding } from '../sim/building';
import { createFullVillage } from '../sim/state';
import { GameStore } from '../sim/store';
import { advanceDay } from '../sim/tick';
import { GameProvider } from './useGame';
import { FESTIVALS, setFestivalCalendar } from '../sim/festival';
import { FestivalPanel } from './FestivalPanel';
import { FestivalResult } from './FestivalResult';

/** The harvest festival alone: these tests were written before the calendar grew. */
beforeEach(() => setFestivalCalendar(FESTIVALS.filter((d) => d.id === 'harvest')));

afterEach(() => {
  cleanup();
  setFestivalCalendar(FESTIVALS);
});

function renderWith(ui: React.ReactNode, store = new GameStore(createFullVillage())) {
  render(<GameProvider store={store}>{ui}</GameProvider>);
  return store;
}

describe('FestivalPanel', () => {
  it('lists what is still needed and lets you set the feast', () => {
    const store = renderWith(<FestivalPanel />);
    expect(screen.getByText('A village green').closest('li')!.getAttribute('data-met')).toBe('false');
    fireEvent.change(screen.getByLabelText('Feast food'), { target: { value: '80' } });
    expect(store.state.festival.feast).toBe(80);
    expect(screen.getByTestId('festival-score').textContent).toMatch(/\d+/);
  });
});

describe('FestivalPanel preparation choices', () => {
  it('lists the choices, takes one and undoes it', () => {
    const store = new GameStore(createFullVillage());
    store.state.festival.next = { id: 'harvest', day: store.state.day + 5 };
    renderWith(<FestivalPanel />, store);
    const wood = store.state.resources.wood;
    fireEvent.click(screen.getByRole('button', { name: /A longer table and garlands: 80 wood/ }));
    expect(store.state.resources.wood).toBe(wood - 80);
    expect(screen.getByRole('button', { name: /Undo: A longer table/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Undo: A longer table/ }));
    expect(store.state.resources.wood).toBe(wood);
  });
});

describe('FestivalPanel choice points', () => {
  it('names the part of the score in words, not by its id', () => {
    const store = new GameStore(createFullVillage());
    store.state.festival.next = { id: 'harvest', day: store.state.day + 5 };
    renderWith(<FestivalPanel />, store);
    const table = screen.getByRole('button', { name: /A longer table and garlands/ });
    expect(table.textContent).toMatch(/\(\+\d+ decorations\)/);
    expect(table.textContent).not.toMatch(/decor\)/);
  });
});

describe('FestivalPanel goods the stock bar does not show', () => {
  beforeEach(() => setFestivalCalendar(FESTIVALS));
  it('says how many are in store beside the choice that uses them up', () => {
    const store = new GameStore(createFullVillage());
    store.state.progression.taken.push('goosePen');
    store.state.products.geese = 3.7;
    store.state.day = 2 * 15 + 5;
    store.state.festival.next = { id: 'stMartin', day: 2 * 15 + 10 };
    renderWith(<FestivalPanel />, store);
    const own = screen.getByRole('button', { name: /Our own roast geese/ });
    expect(own.textContent).toContain('3 in store');
    expect(screen.getByRole('button', { name: /A longer table/ }).textContent).not.toContain('in store');
  });
});

describe('FestivalPanel choices follow the next festival', () => {
  it('shows no choices before a next festival is known, and greys out what cannot be afforded', () => {
    const store = new GameStore(createFullVillage());
    store.state.festival.next = undefined;
    renderWith(<FestivalPanel />, store);
    expect(screen.queryByRole('button', { name: /wood/ })).toBeNull();
    cleanup();
    store.state.festival.next = { id: 'harvest', day: store.state.day + 5 };
    store.state.resources.wood = 10;
    renderWith(<FestivalPanel />, store);
    expect((screen.getByRole('button', { name: /A longer table and garlands: 80 wood/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('FestivalPanel preparations for a later festival', () => {
  it('lists what was made ready for it, and takes it back', () => {
    setFestivalCalendar(FESTIVALS.filter((d) => d.id === 'harvest' || d.id === 'midsummer'));
    const store = new GameStore(createFullVillage());
    store.state.festival.next = { id: 'harvest', day: store.state.day + 5 };
    const wood = store.state.resources.wood;
    store.dispatch({ type: 'prepareFestival', festival: 'harvest', choice: 'table' });
    store.state.festival.next = { id: 'midsummer', day: store.state.day + 2 };
    renderWith(<FestivalPanel />, store);
    const later = screen.getByRole('group', { name: /Put by for the harvest/i });
    fireEvent.click(within(later).getByRole('button', { name: /Undo: A longer table/ }));
    expect(store.state.resources.wood).toBe(wood);
    expect(screen.queryByRole('group', { name: /Put by for/ })).toBeNull();
  });
});

describe('FestivalPanel for another festival', () => {
  it('shows the next festival\'s own needs, heading and days left', () => {
    setFestivalCalendar([
      ...FESTIVALS.filter((d) => d.id === 'harvest'),
      { id: 'carol', season: 'winter', day: 3, minFamilies: 1, requirements: [], score: {}, newcomers: [0, 0, 0, 0], names: { default: 'carolling' }, checked: false },
    ]);
    const store = new GameStore(createFullVillage());
    store.state.festival.next = { id: 'carol', day: store.state.day + 12 };
    renderWith(<FestivalPanel />, store);
    expect(screen.getByRole('heading', { name: /carolling/i })).toBeTruthy();
    expect(screen.getByText(/In 12 days/)).toBeTruthy();
    expect(screen.queryByText('Set food aside for the feast')).toBeNull();
  });
});

describe('FestivalPanel winter warning', () => {
  it('cautions when the feast would leave too little food for winter', () => {
    const store = new GameStore(createFullVillage());
    store.state.resources.food = 120;
    store.state.festival.feast = 100;
    renderWith(<FestivalPanel />, store);
    expect(screen.getByText(/After the feast 20 food is left/)).toBeTruthy();
  });
});

describe('FestivalResult', () => {
  it('names the score tier', () => {
    const store = new GameStore(createFullVillage());
    store.state.festival.result = { held: true, score: 120, problems: [], parts: { feast: 60, music: 40, houses: 20 }, tier: 2 };
    renderWith(<FestivalResult />, store);
    expect(screen.getByText(/great festival/i)).toBeTruthy();
  });

  it('shows the score and lets you welcome a family', () => {
    const store = new GameStore(createFullVillage());
    addBuilding(store.state, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
    store.state.festival.feast = 60;
    while (store.state.day < 60) advanceDay(store.state);
    store.state.summary = undefined;
    renderWith(<FestivalResult />, store);
    expect(screen.getByRole('dialog').textContent).toMatch(/Score 130/); // 60 food counts as 75 with the Roma musician
    const first = store.state.festival.offer!.candidates[0];
    fireEvent.click(screen.getByLabelText(new RegExp(`The ${first.surname} family`)));
    fireEvent.click(screen.getByRole('button', { name: 'Welcome' }));
    expect(store.state.families.some((f) => f.surname === first.surname)).toBe(true);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('modal order', () => {
  it('the season summary waits until the festival card is closed', async () => {
    const { SeasonSummary } = await import('./SeasonSummary');
    const store = new GameStore(createFullVillage());
    while (store.state.day < 60) advanceDay(store.state);
    renderWith(<SeasonSummary />, store);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('FestivalPanel calendar strip and readiness', () => {
  it('shows the coming festivals with days left, the next one marked', () => {
    setFestivalCalendar([
      ...FESTIVALS.filter((f) => f.id === 'harvest'),
      { id: 'carol', season: 'winter', day: 3, minFamilies: 1, requirements: [], score: { houses: 1 }, newcomers: [0, 0, 0, 0], names: { default: 'carolling' }, checked: false },
    ]);
    const store = new GameStore(createFullVillage());
    store.state.festival.next = { id: 'harvest', day: store.state.day + 5 };
    renderWith(<FestivalPanel />, store);
    const strip = screen.getByRole('list', { name: 'Festival calendar' });
    const items = strip.querySelectorAll('li');
    expect(items.length).toBeGreaterThanOrEqual(2);
    expect(items[0].textContent).toMatch(/harvest festival/i);
    expect(items[0].getAttribute('aria-current')).toBe('true');
    expect(items[0].textContent).toMatch(/\d+ days?/);
  });

  it('marks what is met and what is missing', () => {
    const store = new GameStore(createFullVillage());
    addBuilding(store.state, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
    store.state.festival.feast = 0;
    renderWith(<FestivalPanel />, store);
    expect(screen.getByText('A village green').closest('li')!.getAttribute('data-met')).toBe('true');
    expect(screen.getByText('Food set aside for the feast').closest('li')!.getAttribute('data-met')).toBe('false');
  });

  it('names the expected tier and what the next one asks', () => {
    const store = new GameStore(createFullVillage());
    store.state.buildings.forEach((b) => (b.familyId = undefined));
    store.state.festival.feast = 0;
    renderWith(<FestivalPanel />, store);
    expect(screen.getByTestId('festival-tier').textContent).toMatch(/poor/i);
    expect(screen.getByTestId('festival-tier').textContent).toMatch(/\d+ more for good/);
  });

  it('shows the score by part for the choices made', () => {
    const store = new GameStore(createFullVillage());
    store.state.festival.next = { id: 'harvest', day: store.state.day + 5 };
    renderWith(<FestivalPanel />, store);
    fireEvent.click(screen.getByRole('button', { name: /A longer table and garlands/ }));
    expect(screen.getByTestId('festival-parts').textContent).toMatch(/decorations 30/);
  });

  it('keeps the score breakdown folded away until asked for', () => {
    const store = new GameStore(createFullVillage());
    store.state.festival.next = { id: 'harvest', day: store.state.day + 5 };
    renderWith(<FestivalPanel />, store);
    expect(screen.getByTestId('festival-parts').closest('details')?.hasAttribute('open')).toBe(false);
  });
});

describe('FestivalResult breakdown and rewards', () => {
  it('is titled by the name the festival was held under', () => {
    const store = new GameStore(createFullVillage());
    store.state.festival.result = { name: 'Aratóünnep', held: true, score: 80, problems: [], parts: { feast: 60, music: 20, houses: 0 } };
    renderWith(<FestivalResult />, store);
    expect(screen.getByRole('dialog', { name: /Aratóünnep/ })).toBeTruthy();
  });

  it('is titled by the festival and lists the breakdown, Renown and joy', () => {
    setFestivalCalendar([
      ...FESTIVALS.filter((d) => d.id === 'harvest'),
      { id: 'carol', season: 'winter', day: 3, minFamilies: 1, requirements: [], score: { houses: 1 }, newcomers: [0, 0, 0, 0], names: { default: 'carolling' }, checked: false },
    ]);
    const store = new GameStore(createFullVillage());
    store.state.festival.result = { held: true, score: 80, problems: [], parts: { feast: 0, music: 0, houses: 70, decor: 10 }, tier: 1, id: 'carol', renown: 5, joyDays: 10 };
    renderWith(<FestivalResult />, store);
    expect(screen.getByRole('dialog', { name: /carolling/i })).toBeTruthy();
    expect(screen.getByTestId('festival-breakdown').textContent).toMatch(/houses 70/);
    expect(screen.getByTestId('festival-breakdown').textContent).toMatch(/decorations 10/);
    expect(screen.getByTestId('festival-rewards').textContent).toMatch(/Renown \+5/);
    expect(screen.getByTestId('festival-rewards').textContent).toMatch(/10 days/);
  });

  it('shows no feast for a festival without one, and keeps an empty feast that could have counted', () => {
    setFestivalCalendar(FESTIVALS);
    const store = new GameStore(createFullVillage());
    const parts = { feast: 0, music: 5, houses: 3, decor: 60 };
    store.state.festival.result = { held: true, score: 68, problems: [], parts, tier: 1, id: 'midsummer' };
    renderWith(<FestivalResult />, store);
    expect(screen.getByTestId('festival-breakdown').textContent).toBe('music 5 · houses 3 · decorations 60');
    cleanup();
    store.state.festival.result = { held: true, score: 8, problems: [], parts: { feast: 0, music: 5, houses: 3 }, tier: 0, id: 'harvest' };
    renderWith(<FestivalResult />, store);
    expect(screen.getByTestId('festival-breakdown').textContent).toBe('Feast 0 · music 5 · houses 3');
  });

  it('says nothing was earned for a poor festival', () => {
    const store = new GameStore(createFullVillage());
    store.state.festival.result = { held: true, score: 10, problems: [], parts: { feast: 10, music: 0, houses: 0 }, tier: 0, id: 'harvest', renown: 0, joyDays: 0 };
    renderWith(<FestivalResult />, store);
    expect(screen.getByTestId('festival-rewards').textContent).toMatch(/nothing/i);
  });
});

describe('festival ids that are no longer in the data', () => {
  it('fall back to the harvest festival instead of crashing', () => {
    const store = new GameStore(createFullVillage());
    store.state.festival.next = { id: 'gone', day: store.state.day + 5 };
    store.state.festival.result = { held: true, score: 80, problems: [], parts: { feast: 0, music: 0, houses: 80 }, tier: 1, id: 'gone' };
    renderWith(
      <>
        <FestivalPanel />
        <FestivalResult />
      </>,
      store,
    );
    expect(screen.getAllByText(/harvest festival/i).length).toBeGreaterThan(0);
  });
});

describe('FestivalPanel product choices', () => {
  it('greys out the cheese board when the village has no cheese, and takes cheese when it has some', () => {
    setFestivalCalendar(FESTIVALS);
    const store = new GameStore(createFullVillage());
    addBuilding(store.state, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
    store.state.day = 2 * 15 + 5;
    store.state.festival.next = { id: 'stMartin', day: 2 * 15 + 10 };
    store.state.progression.taken.push('dairy');
    renderWith(<FestivalPanel />, store);
    const button = () => screen.getByRole('button', { name: /board of cheese/ }) as HTMLButtonElement;
    expect(button().disabled).toBe(true);
    cleanup();
    store.state.products.cheese = 10;
    renderWith(<FestivalPanel />, store);
    expect(button().disabled).toBe(false);
  });
});

describe('FestivalPanel choices that cost a product', () => {
  beforeEach(() => setFestivalCalendar(FESTIVALS));

  it('leaves out the cheese board until the dairy is learned', () => {
    const store = new GameStore(createFullVillage());
    store.state.day = 2 * 15 + 5;
    store.state.festival.next = { id: 'stMartin', day: 2 * 15 + 10 };
    renderWith(<FestivalPanel />, store);
    expect(screen.getByRole('button', { name: /Roast geese/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /board of cheese/ })).toBeNull();
    cleanup();
    store.state.progression.taken.push('dairy');
    renderWith(<FestivalPanel />, store);
    expect(screen.getByRole('button', { name: /board of cheese/ })).toBeTruthy();
  });
});

describe('FestivalResult with a later festival waiting', () => {
  const held = (id: string, offered?: boolean) => ({ held: true, score: 50, problems: [], parts: { feast: 0, music: 0, houses: 0 }, tier: 1, id, offered });
  const offer = { picks: 1, candidates: [{ surname: 'Nagy', culture: 'hungarian' as const, trade: ['farmer' as const], tradeSkill: 0.1, color: '#fff', members: [] }] };

  it('shows the newcomer offer on the result of the festival that brought it', () => {
    const store = new GameStore(createFullVillage());
    store.state.festival.result = held('harvest');
    store.state.festival.later = [held('stMartin', true)];
    store.state.festival.offer = offer;
    renderWith(<FestivalResult />, store);
    expect(screen.queryByLabelText('The Nagy family')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(store.state.festival.offer).toBeDefined();
    expect(screen.getByLabelText('The Nagy family')).toBeTruthy();
  });
});

describe('the festival stories in view', () => {
  const card = (stories?: string[]) => {
    const store = new GameStore(createFullVillage());
    store.state.festival.result = { held: true, score: 50, problems: [], parts: { feast: 0, music: 0, houses: 0 }, id: 'harvest', ...(stories ? { stories } : {}) };
    renderWith(<FestivalResult />, store);
    return [...document.querySelectorAll('.story')].map((p) => p.textContent);
  };

  it('shows each story of the card', () => {
    expect(card(['One story.', 'Another.'])).toEqual(['One story.', 'Another.']);
  });

  it('keeps a plain line for a card saved before the stories', () => {
    expect(card()).toEqual(['The village kept the day together.']);
  });

  it('names the festival as the other culture calls it in a mixed village', () => {
    setFestivalCalendar(FESTIVALS.filter((d) => d.id === 'midsummer'));
    const store = new GameStore(createFullVillage());
    store.state.families.forEach((f, i) => (f.culture = i === 0 ? 'romanian' : 'hungarian'));
    store.state.festival.next = { id: 'midsummer', day: store.state.day + 5 };
    renderWith(<FestivalPanel />, store);
    expect(screen.getByRole('heading', { name: 'Szent Iván night' })).toBeTruthy();
    expect(screen.getByText('Also called Sânziene.')).toBeTruthy();
  });
});
