// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { GameStore } from '../sim/store';
import { GameProvider } from './useGame';
import { TopBar } from './TopBar';
import { JobBoard } from './JobBoard';
import { FamilyRoster } from './FamilyRoster';
import { deaths } from '../sim/life';
import { UiProvider, useUi } from './uiState';
import { applyCommand } from '../sim/commands';
import { JOBS, type WorkJob } from '../sim/state';
import { JOB_LABELS } from './labels';

function NoticeProbe() {
  return <div data-testid="notice">{useUi().notice ?? ''}</div>;
}

afterEach(cleanup);

function renderWith(ui: React.ReactNode, store = new GameStore()) {
  render(
    <GameProvider store={store}>
      <UiProvider>
        {ui}
        <NoticeProbe />
      </UiProvider>
    </GameProvider>,
  );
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
    fireEvent.click(screen.getByRole('button', { name: 'Fastest' }));
    expect(store.speed).toBe('fastest');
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

  it('shows the refusal when a job has no free places', () => {
    const store = renderWith(<JobBoard />);
    const job = JOBS.filter((j): j is WorkJob => j !== 'idle' && !!screen.queryByRole('button', { name: `Add ${JOB_LABELS[j].toLowerCase()}` })).find(
      (j) => applyCommand(structuredClone(store.state), { type: 'changeJobCount', job: j, delta: 1 }),
    );
    expect(job).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: `Add ${JOB_LABELS[job!].toLowerCase()}` }));
    expect(screen.getByTestId('notice').textContent).not.toBe('');
  });
});

describe('JobBoard and buildings', () => {
  it('lists only jobs whose building exists, or that someone already does', () => {
    renderWith(<JobBoard />);
    expect(screen.queryByTestId('job-miner-count')).toBeNull();
    expect(screen.queryByTestId('job-gatherer-count')).toBeNull();
    expect(screen.getByTestId('job-woodcutter-count')).toBeTruthy();
    expect(screen.getByTestId('job-builder-count')).toBeTruthy();
  });

  it('shows the miner once a quarry is built', () => {
    const store = renderWith(<JobBoard />);
    act(() => {
      store.state.buildings.push({ id: 700, kind: 'quarry', x: 1, y: 1, w: 1, h: 1, progress: 15, required: 15, done: true });
      store.dispatch({ type: 'setFeast', amount: 0 });
    });
    expect(screen.getByTestId('job-miner-count')).toBeTruthy();
  });
});

describe('FamilyRoster', () => {
  it('lists every family with its trade and members', () => {
    renderWith(<FamilyRoster />);
    expect(screen.getByText('Szántó', { selector: 'b' })).toBeTruthy();
    expect(screen.getByText(/Ács János/)).toBeTruthy();
    expect(screen.getByText(/Ion Pădurariu/)).toBeTruthy();
  });

  it('a family whose line ended is not said to have moved away', () => {
    const store = new GameStore();
    const pad = store.state.families.find((f) => f.surname === 'Pădurariu')!;
    for (const v of store.state.villagers) if (v.familyId === pad.id) v.age = 99;
    deaths(store.state, () => 0);
    renderWith(<FamilyRoster />, store);
    expect(screen.getByText(/The family line ended in Year 1/)).toBeTruthy();
    expect(screen.queryByText(/for a neighbouring village/)).toBeNull();
  });
});
