// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { GameStore } from '../sim/store';
import { advanceDay } from '../sim/tick';
import { GameProvider } from './useGame';
import { SeasonSummary } from './SeasonSummary';
import { Decisions } from './Decisions';
import { VillageLog } from './VillageLog';

afterEach(cleanup);

function renderWith(ui: React.ReactNode, store = new GameStore()) {
  render(<GameProvider store={store}>{ui}</GameProvider>);
  return store;
}

describe('SeasonSummary', () => {
  it('shows at a season change and continues the game when closed', () => {
    const store = new GameStore();
    for (let i = 0; i < 30; i++) advanceDay(store.state);
    renderWith(<SeasonSummary />, store);
    expect(screen.getByRole('dialog').textContent).toMatch(/Summer, Year 1/);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(store.state.summary).toBeUndefined();
    expect(store.speed).toBe('normal');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('continues at the speed the game had before the season ended', () => {
    const store = new GameStore();
    store.setSpeed('fast');
    while (!store.state.summary) store.elapse(1000);
    expect(store.speed).toBe('paused');
    renderWith(<SeasonSummary />, store);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(store.speed).toBe('fast');
  });
});

describe('Decisions', () => {
  it('asks about a child’s wish and resolves it', () => {
    const store = new GameStore();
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
    const store = new GameStore();
    store.state.log.push({ day: 3, text: 'The Halász family caught enough fish for the winter.' });
    renderWith(<VillageLog />, store);
    expect(screen.getByText(/caught enough fish/)).toBeTruthy();
  });
});
