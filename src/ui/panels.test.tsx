// @vitest-environment jsdom
import balance from '../sim/balance.json';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { createFullVillage } from '../sim/state';
import { GameStore } from '../sim/store';
import { GameProvider } from './useGame';
import { TopBar } from './TopBar';
import { JobBoard } from './JobBoard';
import { Settlers } from './Settlers';
import { askToSettle } from '../sim/festival';
import { UiProvider, useUi } from './uiState';
import { applyCommand } from '../sim/commands';
import { JOBS, type WorkJob } from '../sim/state';
import { JOB_LABELS } from './labels';

function NoticeProbe() {
  return <div data-testid="notice">{useUi().notice ?? ''}</div>;
}

afterEach(cleanup);

function renderWith(ui: React.ReactNode, store = new GameStore(createFullVillage())) {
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
  it('shows the date and the stock of each resource', () => {
    renderWith(<TopBar />);
    expect(screen.getByText('Year 1, Spring, day 1')).toBeTruthy();
    expect(screen.getByTestId('res-food').textContent).toMatch(/300/);
  });

  it('shows a rate only when a stock is shrinking, with how long it lasts', () => {
    const store = new GameStore();
    store.state.resources.food = 40;
    store.state.villagers.forEach((v) => (v.job = 'idle')); // nobody works, everybody eats
    renderWith(<TopBar />, store);
    const food = screen.getByTestId('res-food');
    expect(food.textContent).toMatch(/−[\d.]+\/day/);
    expect(food.textContent).toMatch(/days? left/);
  });

  it('keeps quiet about a stock that will last a long while', () => {
    const store = new GameStore();
    store.state.resources.wood = 80;
    renderWith(<TopBar />, store);
    expect(screen.getByTestId('res-wood').textContent).not.toMatch(/\/day/);
  });

  it('keeps showing a resource that has run out, so the player sees it is gone', () => {
    const store = new GameStore();
    store.state.resources.clay = 30;
    renderWith(<TopBar />, store);
    expect(screen.getByTestId('res-clay')).toBeTruthy();
    act(() => {
      store.state.resources.clay = 0;
      store.dispatch({ type: 'setFeast', amount: 0 });
    });
    expect(screen.getByTestId('res-clay').textContent).toMatch(/0/);
  });

  it('leaves out a resource the village has none of and makes none of', () => {
    renderWith(<TopBar />);
    expect(screen.queryByTestId('res-cloth')).toBeNull();
  });

  it('has only pause and normal speed buttons', () => {
    const store = renderWith(<TopBar />);
    expect(screen.queryByRole('button', { name: 'Fast' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Fastest' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Normal' }));
    expect(store.speed).toBe('normal');
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(store.speed).toBe('paused');
  });
});

describe('JobBoard', () => {
  it('says when a hut job has nothing left in reach', () => {
    const state = createFullVillage();
    state.villagers.find((v) => v.job === 'idle' || v.job === 'fisher')!.job = 'miner';
    state.buildings.push({ id: 901, kind: 'quarry', x: 10, y: 10, w: 1, h: 1, rot: 0, done: true } as never);
    state.nodes = state.nodes.filter((n) => n.kind !== 'outcrop');
    renderWith(<JobBoard />, new GameStore(state));
    expect(screen.getByTestId('job-miner-empty').textContent).toMatch(/nothing left in reach/i);
    expect(screen.queryByTestId('job-fisher-empty')).toBeNull();
  });

  it('shows each job with its count, and + adds a worker', () => {
    const store = renderWith(<JobBoard />);
    const before = store.state.villagers.filter((v) => v.job === 'fisher').length;
    expect(screen.getByTestId('job-fisher-count').textContent).toBe(String(before));
    fireEvent.click(screen.getByRole('button', { name: 'Add fisher' }));
    expect(screen.getByTestId('job-fisher-count').textContent).toBe(String(before + 1));
  });

  it('does not count children as idle', () => {
    const state = createFullVillage();
    const [child, adult] = state.villagers;
    for (const v of state.villagers) v.job = 'fisher';
    child.age = 4;
    child.job = adult.job = 'idle';
    adult.age = 30;
    renderWith(<JobBoard />, new GameStore(state));
    expect(screen.getByTestId('job-idle-count').textContent).toBe('1');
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

describe('JobBoard out of season', () => {
  /** A full village on the first day of a season (0 is spring), with a clay digger in it. */
  function inSeason(season: number) {
    const state = createFullVillage();
    state.day = season * balance.daysPerSeason;
    Object.assign(state.villagers[0], { job: 'clayDigger', age: 30 });
    state.buildings.push({ ...state.buildings[0], id: 9999, kind: 'clayPit', done: true });
    return state;
  }

  it('says which jobs cannot be done in winter, and leaves the workers in them', () => {
    const state = inSeason(3);
    renderWith(<JobBoard />, new GameStore(state));
    expect(screen.getByTestId('job-clayDigger-offseason').textContent).toMatch(/cannot work in winter/i);
    expect(screen.queryByTestId('job-woodcutter-offseason')).toBeNull();
    expect(state.villagers[0].job).toBe('clayDigger');
  });

  it('says nothing of it in a season when the job works', () => {
    renderWith(<JobBoard />, new GameStore(inSeason(1)));
    expect(screen.queryByTestId('job-clayDigger-offseason')).toBeNull();
  });

  it('marks the row as stalled only while someone is in the job', () => {
    const state = inSeason(3);
    renderWith(<JobBoard />, new GameStore(state));
    const row = () => screen.getByTestId('job-clayDigger-count').closest('tr')!;
    expect(row().classList.contains('job-stalled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Remove clay digger' }));
    while (screen.getByTestId('job-clayDigger-count').textContent !== '0') fireEvent.click(screen.getByRole('button', { name: 'Remove clay digger' }));
    expect(row().classList.contains('job-stalled')).toBe(false);
    expect(screen.getByTestId('job-clayDigger-offseason')).toBeTruthy();
  });

  it('gives the season, not the nodes, as why gatherers bring nothing in winter', () => {
    const state = inSeason(3);
    state.villagers[0].job = 'gatherer';
    renderWith(<JobBoard />, new GameStore(state));
    expect(screen.getByTestId('job-gatherer-offseason')).toBeTruthy();
    expect(screen.queryByTestId('job-gatherer-empty')).toBeNull();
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
      store.state.buildings.push({ id: 700, kind: 'quarry', x: 1.5, y: 1.5, rot: 0, w: 1, h: 1, progress: 15, required: 15, done: true });
      store.dispatch({ type: 'setFeast', amount: 0 });
    });
    expect(screen.getByTestId('job-miner-count')).toBeTruthy();
  });
});

describe('Settlers', () => {
  it('shows a family asking to settle, and welcomes them', () => {
    const store = renderWith(<Settlers />, new GameStore());
    expect(screen.queryByText(/asks to settle/i)).toBeNull();
    act(() => {
      store.state.buildings.push({ id: 900, kind: 'house', x: 14.5, y: 12.5, rot: 0, w: 1, h: 1, progress: 40, required: 40, done: true });
      askToSettle(store.state);
      store.dispatch({ type: 'setFeast', amount: 0 });
    });
    const surname = store.state.settlers!.surname;
    expect(screen.getByText(`The ${surname} family`)).toBeTruthy();
    const before = store.state.families.length;
    fireEvent.click(screen.getByRole('button', { name: /welcome them/i }));
    expect(store.state.families.length).toBe(before + 1);
    expect(screen.queryByText(/asks to settle/i)).toBeNull();
  });

  it('says what a newcomer family brings from its field', () => {
    const store = renderWith(<Settlers />, new GameStore());
    act(() => {
      store.state.buildings.push({ id: 900, kind: 'house', x: 14.5, y: 12.5, rot: 0, w: 1, h: 1, progress: 40, required: 40, done: true });
      askToSettle(store.state);
      store.state.settlers!.culture = 'saxon';
      store.dispatch({ type: 'setFeast', amount: 0 });
    });
    expect(screen.getByText(/Brings 30 food from their field/)).toBeTruthy();
    act(() => {
      store.state.settlers!.culture = 'roma';
      store.dispatch({ type: 'setFeast', amount: 0 });
    });
    expect(screen.getByText(/Arrives without a field/)).toBeTruthy();
  });

  it('lets you turn them away', () => {
    const store = renderWith(<Settlers />, new GameStore());
    act(() => {
      store.state.buildings.push({ id: 900, kind: 'house', x: 14.5, y: 12.5, rot: 0, w: 1, h: 1, progress: 40, required: 40, done: true });
      askToSettle(store.state);
      store.dispatch({ type: 'setFeast', amount: 0 });
    });
    fireEvent.click(screen.getByRole('button', { name: /turn them away/i }));
    expect(store.state.settlers).toBeUndefined();
  });
});
