// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup, act, within } from '@testing-library/react';
import { useEffect } from 'react';
import { createFullVillage } from '../sim/state';
import { GameStore } from '../sim/store';
import { GameProvider } from './useGame';
import { UiProvider, useUi, type Selection } from './uiState';
import { BuildMenu } from './BuildMenu';
import { UnlockCelebration } from './UnlockCelebration';
import { Inspector } from './Inspector';
import { checkUnlocks, unlockAll } from '../sim/unlocks';

afterEach(cleanup);

function ToolProbe() {
  const { tool } = useUi();
  return <output data-testid="tool">{tool ? JSON.stringify(tool) : 'none'}</output>;
}

function Select({ sel }: { sel: Selection }) {
  const { select } = useUi();
  useEffect(() => select(sel), [sel, select]);
  return null;
}

function renderWith(ui: React.ReactNode, store = new GameStore(createFullVillage())) {
  render(
    <GameProvider store={store}>
      <UiProvider>
        {ui}
        <ToolProbe />
      </UiProvider>
    </GameProvider>,
  );
  return store;
}

describe('BuildMenu', () => {
  it('shows what each building costs', () => {
    renderWith(<BuildMenu />);
    expect(screen.getByTestId('build-house').textContent).toMatch(/40 wood, 30 reed, 30 clay/);
  });

  it('shows whether a building has room to go up', () => {
    renderWith(<BuildMenu />);
    expect(screen.getByTestId('build-clayPit').textContent).toMatch(/room to build/);
  });

  it('choosing a building picks it as the tool', () => {
    const store = new GameStore(createFullVillage());
    unlockAll(store.state);
    renderWith(<BuildMenu />, store);
    fireEvent.click(screen.getByRole('button', { name: /Storehouse/ }));
    expect(screen.getByTestId('tool').textContent).toMatch(/storehouse/);
  });

  it('greys out locked buildings with what unlocks them and how far along the village is', () => {
    const store = new GameStore(createFullVillage());
    store.state.unlocked = [];
    store.state.gathered = { stone: 12 };
    renderWith(<BuildMenu />, store);
    const quarry = screen.getByTestId('build-quarry');
    expect(quarry.textContent).toMatch(/Gather 30 stone: 12\/30/);
    expect(within(quarry).getByRole('button').hasAttribute('disabled')).toBe(true);
    expect(quarry.className).toMatch(/locked/);
    expect(screen.getByTestId('build-gatherersHut').textContent).toMatch(/Pick 40 berries: 0\/40/);
    expect(screen.getByTestId('build-storehouse').textContent).toMatch(/Build a new house: 0\/1/);
    expect(screen.getByRole('button', { name: /^Path/ }).hasAttribute('disabled')).toBe(true);
    // Unlocked buildings stay as they were.
    expect(within(screen.getByTestId('build-house')).getByRole('button').hasAttribute('disabled')).toBe(false);
  });

  it('opens a building up once it is unlocked', () => {
    const store = new GameStore(createFullVillage());
    store.state.unlocked = [];
    renderWith(<BuildMenu />, store);
    expect(screen.getByTestId('build-quarry').className).toMatch(/locked/);
    act(() => {
      store.state.gathered.stone = 30;
      checkUnlocks(store.state);
      store.dispatch({ type: 'setFeast', amount: 0 }); // any command makes the store announce a change
    });
    expect(screen.getByTestId('build-quarry').className).not.toMatch(/locked/);
  });

  it('house choices change the cost shown', () => {
    renderWith(<BuildMenu />);
    fireEvent.change(screen.getByLabelText('Roof'), { target: { value: 'shingle' } });
    expect(screen.getByTestId('build-house').textContent).toMatch(/70 wood, 30 clay/);
  });

  it('changing house choices updates a house tool that is already picked', () => {
    renderWith(<BuildMenu />);
    fireEvent.click(screen.getByRole('button', { name: /^House$/ }));
    fireEvent.change(screen.getByLabelText('Roof'), { target: { value: 'shingle' } });
    expect(screen.getByTestId('tool').textContent).toMatch(/"roof":"shingle"/);
  });

  it('a picked building can still be unpicked when it becomes too dear', () => {
    const store = renderWith(<BuildMenu />);
    fireEvent.click(screen.getByRole('button', { name: /Storehouse/ }));
    act(() => {
      store.state.resources.wood = 0;
      store.dispatch({ type: 'setJob', villagerId: -1, job: 'idle' });
    });
    fireEvent.click(screen.getByRole('button', { name: /Storehouse/ }));
    expect(screen.getByTestId('tool').textContent).toBe('none');
  });

  it('has path and plot tools', () => {
    const store = new GameStore(createFullVillage());
    unlockAll(store.state);
    renderWith(<BuildMenu />, store);
    fireEvent.click(screen.getByRole('button', { name: /^Path/ }));
    expect(JSON.parse(screen.getByTestId('tool').textContent!)).toEqual({ type: 'path' });
    fireEvent.click(screen.getByRole('button', { name: /^Path/ }));
    expect(screen.getByTestId('tool').textContent).toBe('none');
    fireEvent.click(screen.getByRole('button', { name: /House plot/ }));
    expect(JSON.parse(screen.getByTestId('tool').textContent!)).toEqual({ type: 'plot' });
  });

  it('tells you to drag when the path tool is picked', () => {
    const store = new GameStore(createFullVillage());
    unlockAll(store.state);
    renderWith(<BuildMenu />, store);
    fireEvent.click(screen.getByRole('button', { name: /^Path/ }));
    expect(screen.getByText(/Drag to draw a path/)).toBeTruthy();
  });

  it('keeps the path tool locked until the village has learned paths', () => {
    const store = new GameStore(createFullVillage());
    store.state.unlocked = store.state.unlocked.filter((u) => u !== 'street');
    renderWith(<BuildMenu />, store);
    const button = screen.getByRole('button', { name: /^Path/ });
    expect(button.hasAttribute('disabled')).toBe(true);
    expect(screen.getByText(/Paths: Build a new house/)).toBeTruthy();
    fireEvent.click(button);
    expect(screen.getByTestId('tool').textContent).toBe('none');
  });
});

describe('Inspector', () => {
  it('shows a selected villager and lets you set their job', () => {
    const store = new GameStore(createFullVillage());
    const maria = store.state.villagers.find((v) => v.name === 'Maria')!;
    renderWith(
      <>
        <Select sel={{ type: 'villager', id: maria.id }} />
        <Inspector />
      </>,
      store,
    );
    expect(screen.getByText('Maria Pădurariu')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Job'), { target: { value: 'woodcutter' } });
    expect(maria.job).toBe('woodcutter');
  });

  it('says who a villager is married to', () => {
    const store = new GameStore(createFullVillage());
    const maria = store.state.villagers.find((v) => v.name === 'Maria')!;
    renderWith(
      <>
        <Select sel={{ type: 'villager', id: maria.id }} />
        <Inspector />
      </>,
      store,
    );
    expect(screen.getByText(/Married to Ion Pădurariu/)).toBeTruthy();
  });

  it('shows a courtship even if a stale spouse id is left over', () => {
    const store = new GameStore(createFullVillage());
    const s = store.state;
    const maria = s.villagers.find((v) => v.name === 'Maria')!;
    const peter = s.villagers.find((v) => v.name === 'Péter')!;
    maria.spouseId = 9999;
    maria.betrothedId = peter.id;
    renderWith(
      <>
        <Select sel={{ type: 'villager', id: maria.id }} />
        <Inspector />
      </>,
      store,
    );
    expect(screen.getByText(/Courting Ács Péter/)).toBeTruthy();
  });

  it('shows a selected building with its stage', () => {
    const store = new GameStore(createFullVillage());
    const house = store.state.buildings.find((b) => b.kind === 'house')!;
    renderWith(
      <>
        <Select sel={{ type: 'building', id: house.id }} />
        <Inspector />
      </>,
      store,
    );
    expect(screen.getByText(/House/)).toBeTruthy();
    expect(screen.getByText(/Szántó/)).toBeTruthy();
  });
});

describe('the unlock celebration', () => {
  it('congratulates the village when a building is unlocked', () => {
    const store = new GameStore(createFullVillage());
    store.state.unlocked = [];
    renderWith(<UnlockCelebration />, store);
    expect(screen.queryByTestId('celebration')).toBeNull();
    act(() => {
      store.state.gathered.food = 40;
      checkUnlocks(store.state);
      store.dispatch({ type: 'setFeast', amount: 0 });
    });
    expect(screen.getByTestId('celebration').textContent).toMatch(/learned to build a gatherer’s hut/i);
  });

  it('stays quiet for a game that is just loaded', () => {
    const store = new GameStore(createFullVillage());
    renderWith(<UnlockCelebration />, store);
    expect(screen.queryByTestId('celebration')).toBeNull();
  });
});
