// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { GameStore } from '../sim/store';
import { GameProvider } from './useGame';
import { TopBar } from './TopBar';
import { JobBoard } from './JobBoard';
import { FamilyRoster } from './FamilyRoster';

afterEach(cleanup);

function renderWith(ui: React.ReactNode, store = new GameStore()) {
  render(<GameProvider store={store}>{ui}</GameProvider>);
  return store;
}

describe('TopBar', () => {
  it('shows the date and each resource with its change per day', () => {
    renderWith(<TopBar />);
    expect(screen.getByText('Year 1, Spring, day 1')).toBeTruthy();
    expect(screen.getByTestId('res-food').textContent).toMatch(/300/);
    expect(screen.getByTestId('res-food').textContent).toMatch(/\/day/);
  });

  it('speed buttons change the store speed', () => {
    const store = renderWith(<TopBar />);
    fireEvent.click(screen.getByRole('button', { name: 'Fast' }));
    expect(store.speed).toBe('fast');
  });
});

describe('JobBoard', () => {
  it('shows each job with its count, and + adds a worker', () => {
    const store = renderWith(<JobBoard />);
    const before = store.state.villagers.filter((v) => v.job === 'fisher').length;
    expect(screen.getByTestId('job-fisher-count').textContent).toBe(String(before));
    fireEvent.click(screen.getByRole('button', { name: 'Add fisher' }));
    expect(screen.getByTestId('job-fisher-count').textContent).toBe(String(before + 1));
  });
});

describe('FamilyRoster', () => {
  it('lists every family with its trade and members', () => {
    renderWith(<FamilyRoster />);
    expect(screen.getByText('Szántó', { selector: 'b' })).toBeTruthy();
    expect(screen.getByText(/Ács János/)).toBeTruthy();
    expect(screen.getByText(/Ion Pădurariu/)).toBeTruthy();
  });
});
