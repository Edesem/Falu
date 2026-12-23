// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { createFullVillage } from '../sim/state';
import { GameStore } from '../sim/store';
import { GameProvider } from './useGame';
import { TopBar } from './TopBar';
import { JobBoard } from './JobBoard';
import { Settlers } from './Settlers';
import { askToSettle } from '../sim/festival';
import { FamilyRoster } from './FamilyRoster';
import { deaths } from '../sim/life';
import { UiProvider, useUi } from './uiState';
import { applyCommand } from '../sim/commands';
import { JOBS, type WorkJob } from '../sim/state';
import { JOB_ICONS, JOB_LABELS } from './labels';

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

describe('FamilyRoster', () => {
  it('lists every family with its trade and members', () => {
    renderWith(<FamilyRoster />);
    expect(screen.getByText('Szántó', { selector: 'b' })).toBeTruthy();
    expect(screen.getByText(/Ács János/)).toBeTruthy();
    expect(screen.getByText(/Ion Pădurariu/)).toBeTruthy();
  });

  it('shows each family\'s trade icon next to its colour', () => {
    const store = renderWith(<FamilyRoster />);
    const head = screen.getByText('Szántó', { selector: 'b' }).closest('.family-head')!;
    const trade = store.state.families.find((f) => f.surname === 'Szántó')!.trade;
    const icons = [...head.querySelectorAll('.trade-icon')];
    expect(icons.map((i) => i.textContent)).toEqual(trade.map((t) => JOB_ICONS[t]));
    expect(icons.map((i) => i.getAttribute('title'))).toEqual(trade.map((t) => JOB_LABELS[t]));
  });

  it('every job has its own icon', () => {
    const icons = Object.values(JOB_ICONS);
    expect(Object.keys(JOB_ICONS).sort()).toEqual(Object.keys(JOB_LABELS).sort());
    expect(new Set(icons).size).toBe(icons.length);
  });

  it('a family whose line ended is not said to have moved away', () => {
    const store = new GameStore(createFullVillage());
    const pad = store.state.families.find((f) => f.surname === 'Pădurariu')!;
    for (const v of store.state.villagers) if (v.familyId === pad.id) v.age = 99;
    deaths(store.state, () => 0);
    renderWith(<FamilyRoster />, store);
    expect(screen.getByText(/The family line ended in Year 1/)).toBeTruthy();
    expect(screen.queryByText(/for a neighbouring village/)).toBeNull();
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
