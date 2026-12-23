import balance from '../sim/balance.json';
// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { createFullVillage } from '../sim/state';
import { GameStore } from '../sim/store';
import { advanceDay } from '../sim/tick';
import { GameProvider } from './useGame';
import { SeasonSummary } from './SeasonSummary';
import { Decisions } from './Decisions';
import { VillageLog } from './VillageLog';
import { FamilyRoster } from './FamilyRoster';
import { TopBar } from './TopBar';
import { UiProvider } from './uiState';
import { FESTIVALS, setFestivalCalendar } from '../sim/festival';

/** These tests are about something other than the spring festivals, which would stop the clock and cover the screen: leave Easter out. */
const HARVEST_ONLY = FESTIVALS.filter((f) => f.id === 'harvest');
beforeEach(() => setFestivalCalendar(HARVEST_ONLY));
afterEach(() => setFestivalCalendar(FESTIVALS));


afterEach(cleanup);

function renderWith(ui: React.ReactNode, store = new GameStore(createFullVillage())) {
  render(<GameProvider store={store}>{ui}</GameProvider>);
  return store;
}

describe('SeasonSummary', () => {
  it('shows at a season change and continues the game when closed', () => {
    const store = new GameStore(createFullVillage());
    for (let i = 0; i < balance.daysPerSeason; i++) advanceDay(store.state);
    store.state.events.pending = undefined; // a card opened on the way
    renderWith(<SeasonSummary />, store);
    expect(screen.getByRole('dialog').textContent).toMatch(/Summer, Year 1/);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(store.state.summary).toBeUndefined();
    expect(store.speed).toBe('normal');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('tells how the winter evenings at the fonó went', () => {
    const store = new GameStore(createFullVillage());
    store.state.summary = { year: 2, season: 'spring', food: 1, wood: 1, stone: 0, people: 4, peopleChange: 0, next: 'Next', story: 'A story.', fono: 'The fonó saw 30 evenings this winter.' };
    renderWith(<SeasonSummary />, store);
    expect(screen.getByRole('dialog').textContent).toMatch(/The fonó saw 30 evenings/);
  });

  it('continues at the speed the game had before the season ended', () => {
    const store = new GameStore(createFullVillage());
    store.setSpeed('normal');
    for (let i = 0; i < 1000 && !store.state.summary; i++) {
      store.elapse(60_000);
      if (store.state.events.pending) {
        store.dispatch({ type: 'answerEvent', option: 1 }); // so does an event card
        store.resume();
      }
      if (store.speed === 'paused' && store.state.market?.open) {
        store.dispatch({ type: 'closeMarket' }); // market day pauses too; carry on as the player would
        store.resume();
      }
    }
    expect(store.speed).toBe('paused');
    renderWith(<SeasonSummary />, store);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(store.speed).toBe('normal');
  });
});

describe('Decisions', () => {
  it('asks about a child’s wish and resolves it', () => {
    const store = new GameStore(createFullVillage());
    const v = store.state.villagers.find((x) => x.name === 'Márton')!;
    v.age = 15;
    store.state.decisions.push({ id: 99, type: 'comingOfAge', villagerId: v.id, wish: 'fisher' });
    renderWith(<Decisions />, store);
    expect(screen.getByText(/Szántó Márton wants to become a fisher/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Let them' }));
    expect(v.job).toBe('fisher');
  });
});

describe('VillageLog', () => {
  it('shows recent messages', () => {
    const store = new GameStore(createFullVillage());
    store.state.log.push({ day: 3, text: 'The Halász family caught enough fish for the winter.' });
    renderWith(<VillageLog />, store);
    expect(screen.getByText(/caught enough fish/)).toBeTruthy();
  });
});

describe('FamilyRoster moods', () => {
  it('shows each family’s mood and greys out families who left', () => {
    const store = new GameStore(createFullVillage());
    const f = store.state.families[0];
    f.leftOnDay = 6 * balance.daysPerSeason + 3; // year 2, autumn
    store.state.villagers = store.state.villagers.filter((v) => v.familyId !== f.id);
    renderWith(<FamilyRoster />, store);
    expect(screen.getByText(/Left in Year 2, autumn, for a neighbouring village/)).toBeTruthy();
    expect(screen.getAllByText(/content/).length).toBeGreaterThan(0);
  });
});

describe('Cozy setting', () => {
  it('can be switched on from the top bar menu', () => {
    const store = renderWith(<UiProvider><TopBar /></UiProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(screen.getByLabelText('Cozy'));
    expect(store.state.settings.cozy).toBe(true);
  });
});
