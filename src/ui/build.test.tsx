// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup, act, within, waitFor } from '@testing-library/react';
import { useEffect, useState } from 'react';
/** These tests place buildings anywhere on the map, so the fog is lifted. */
import { createOpenFullVillage as createFullVillage } from '../sim/testing/openMap';
import { GameStore } from '../sim/store';
import { GameProvider } from './useGame';
import { UiProvider, useUi, type Selection, type Tool } from './uiState';
import { BuildMenu } from './BuildMenu';
import { UnlockCelebration } from './UnlockCelebration';
import { Inspector } from './Inspector';
import { pickJob } from './testing/jobMenu';
import { pickOption } from './testing/pickOption';
import { lockAll, unlockAll } from '../sim/unlocks';
import { nodeById } from '../sim/progression';
import { addBuilding, markPlot } from '../sim/building';
import { useKeyboardControls } from './useKeyboardControls';
import { removeAt } from '../view/removeTarget';
import * as building from '../sim/building';
import { BUILDABLE_KINDS } from '../sim/map';
import { cachedBuildingPreview, requestBuildingPreview } from '../view/buildingPreview';

vi.mock('../view/buildingPreview', () => ({
  cachedBuildingPreview: vi.fn((): string | null | undefined => undefined),
  requestBuildingPreview: vi.fn(async (): Promise<string | null> => null),
}));
vi.mock('../sim/building', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../sim/building')>();
  return { ...actual, searchSpots: vi.fn(actual.searchSpots) };
});

afterEach(() => {
  cleanup();
  vi.mocked(cachedBuildingPreview).mockReturnValue(undefined);
  vi.mocked(requestBuildingPreview).mockResolvedValue(null);
});

function ToolProbe() {
  const { tool } = useUi();
  return <output data-testid="tool">{tool ? JSON.stringify(tool) : 'none'}</output>;
}

function Select({ sel }: { sel: Selection }) {
  const { select } = useUi();
  useEffect(() => select(sel), [sel, select]);
  return null;
}

const openTab = (name: RegExp | string) => fireEvent.click(screen.getByRole('tab', { name }));

/** A village that can pay for anything in the menu. */
function richStore() {
  const store = new GameStore(createFullVillage());
  Object.assign(store.state.resources, { wood: 400, reed: 400, clay: 400, stone: 400 });
  return store;
}

function renderWith(ui: React.ReactNode, store = richStore()) {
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
  it('groups what can be built under tabs and shows one group at a time', () => {
    renderWith(<BuildMenu />);
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Homes', 'Jobs', 'Village', 'Churches', 'Land']);
    expect(screen.getByRole('tab', { name: 'Homes' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByTestId('build-field')).toBeNull();
    openTab('Jobs');
    expect(screen.getByTestId('build-field')).toBeTruthy();
    expect(screen.getByTestId('build-woodcutterHut')).toBeTruthy();
    expect(screen.getByTestId('build-reedBed')).toBeTruthy();
    expect(screen.queryByTestId('build-house')).toBeNull();
  });

  it('shows the icon at first, then the picture once it is drawn, outside the render', async () => {
    vi.mocked(requestBuildingPreview).mockResolvedValue('data:image/png;base64,AAAA');
    renderWith(<BuildMenu />);
    openTab('Jobs');
    expect(within(screen.getByTestId('build-field')).getByTestId('thumb-field').tagName).toBe('SPAN');
    const img = (await waitFor(() => {
      const el = within(screen.getByTestId('build-field')).getByTestId('thumb-field');
      expect(el.tagName).toBe('IMG');
      return el;
    })) as HTMLImageElement;
    expect(img.tagName).toBe('IMG');
    expect(img.getAttribute('src')).toBe('data:image/png;base64,AAAA');
  });

  it('falls back to a pixel icon when no picture can be drawn', () => {
    renderWith(<BuildMenu />);
    openTab('Jobs');
    const thumb = within(screen.getByTestId('build-field')).getByTestId('thumb-field');
    expect(thumb.tagName).not.toBe('IMG');
    expect(thumb.textContent).toBe('');
    expect(thumb.querySelector('svg')?.getAttribute('shape-rendering')).toBe('crispEdges');
  });

  it('draws the tools (plot, path, plant, remove) as pixel icons, not emoji', () => {
    renderWith(<BuildMenu />);
    const pixel = (id: string) => {
      const thumb = screen.getByTestId(`thumb-${id}`);
      expect(thumb.textContent).toBe('');
      expect(thumb.querySelector('svg')?.getAttribute('shape-rendering')).toBe('crispEdges');
    };
    pixel('plot');
    openTab('Land');
    for (const id of ['path', 'plant', 'remove']) pixel(id);
  });

  it('shows the house choices only under Homes', () => {
    renderWith(<BuildMenu />);
    expect(screen.getByLabelText('Roof')).toBeTruthy();
    openTab('Jobs');
    expect(screen.queryByLabelText('Roof')).toBeNull();
  });

  it('shows what each building costs', () => {
    renderWith(<BuildMenu />);
    expect(screen.getByTestId('build-house').textContent).toMatch(/120 wood, 40 reed, 40 clay/);
  });

  it('shows whether a building has room to go up', () => {
    const store = new GameStore(createFullVillage());
    unlockAll(store.state);
    vi.useFakeTimers();
    try {
      renderWith(<BuildMenu />, store);
      openTab('Jobs');
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.getByTestId('build-clayPit').textContent).not.toMatch(/no room/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('says the plot is not built yet, rather than no room, while the only free plot is being built', async () => {
    const store = new GameStore(createFullVillage());
    unlockAll(store.state);
    const s = store.state;
    // Only a marked plot is free.
    s.plots = s.plots.filter((p) => s.buildings.some((b) => Math.hypot(b.x - p.x, b.y - p.y) < 2));
    expect(building.startPlot(s, 24.5, 14.5)).toBeNull();
    renderWith(<BuildMenu />, store);
    openTab('Homes');
    await waitFor(() => expect(screen.getByTestId('build-house').textContent).toMatch(/plot not built yet/));
    expect(screen.getByTestId('build-house').textContent).not.toMatch(/no room/);
  });

  it('says there is no room yet when nothing fits', async () => {
    const store = new GameStore(createFullVillage());
    unlockAll(store.state);
    store.state.map.regions = store.state.map.regions.filter((r) => r.kind !== 'clay');
    renderWith(<BuildMenu />, store);
    openTab('Jobs');
    await waitFor(() => expect(screen.getByTestId('build-clayPit').textContent).toMatch(/no room yet/));
    expect(screen.getByTestId('build-field').textContent).not.toMatch(/no room/);
  });

  it('opens before it looks for room, and then looks for every kind', () => {
    vi.useFakeTimers();
    try {
      const spy = vi.mocked(building.searchSpots);
      spy.mockClear();
      renderWith(<BuildMenu />);
      // The search is slow in a big village: it must not hold up the panel.
      expect(spy).not.toHaveBeenCalled();
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(spy.mock.calls.map(([, kinds]) => kinds)).toEqual([BUILDABLE_KINDS]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('asks where there is room after the store settles, not during the render that follows each change', () => {
    vi.useFakeTimers();
    try {
      const store = renderWith(<BuildMenu />);
      const spy = vi.mocked(building.searchSpots);
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      spy.mockClear();
      // A burst of changes (villagers picking berries at fast speed) costs one scan, and not inside the render.
      act(() => {
        store.dispatch({ type: 'setFeast', amount: 0 });
        store.dispatch({ type: 'setFeast', amount: 1 });
        store.dispatch({ type: 'setFeast', amount: 0 });
      });
      expect(spy).not.toHaveBeenCalled();
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(spy).toHaveBeenCalledTimes(1);
      spy.mockClear();
      // Picking a house option re-renders the menu but is no change to the village.
      pickOption('Roof', 'Shingle');
      fireEvent.click(screen.getByLabelText('Porch'));
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(spy).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('still refreshes where there is room while the store keeps changing', () => {
    vi.useFakeTimers();
    try {
      const store = richStore();
      unlockAll(store.state);
      renderWith(<BuildMenu />, store);
      openTab('Jobs');
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.getByTestId('build-clayPit').textContent).not.toMatch(/no room/);
      store.state.map.regions = store.state.map.regions.filter((r) => r.kind !== 'clay');
      store.state.nextId++; // the memo's key
      // A change every 100 ms for two seconds never lets a debounce settle.
      for (let i = 0; i < 20; i++)
        act(() => {
          store.dispatch({ type: 'setFeast', amount: i % 2 });
          vi.advanceTimersByTime(100);
        });
      expect(screen.getByTestId('build-clayPit').textContent).toMatch(/no room yet/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('looks for room in short turns, so the search never holds up a frame', () => {
    vi.useFakeTimers();
    // Every glance at the clock finds 100 ms gone: each turn may take only one step.
    let clock = 0;
    const now = vi.spyOn(performance, 'now').mockImplementation(() => (clock += 100));
    let steps = 0;
    vi.mocked(building.searchSpots).mockImplementationOnce(function* () {
      for (; steps < 5; steps++) yield;
      return { house: false };
    });
    try {
      renderWith(<BuildMenu />);
      for (let turn = 0; turn < 5; turn++) {
        act(() => {
          vi.advanceTimersToNextTimer();
        });
        expect(steps).toBe(turn);
        expect(screen.getByTestId('build-house').textContent).not.toMatch(/no room/);
      }
      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(screen.getByTestId('build-house').textContent).toMatch(/no room yet/);
    } finally {
      now.mockRestore();
      vi.useRealTimers();
    }
  });

  it('stops looking for room when the panel closes', () => {
    vi.useFakeTimers();
    try {
      const spy = vi.mocked(building.searchSpots);
      renderWith(<BuildMenu />);
      cleanup();
      spy.mockClear();
      vi.advanceTimersByTime(1000);
      expect(spy).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('choosing a building picks it as the tool', () => {
    const store = richStore();
    unlockAll(store.state);
    renderWith(<BuildMenu />, store);
    openTab('Village');
    fireEvent.click(screen.getByRole('button', { name: /Storehouse/ }));
    expect(screen.getByTestId('tool').textContent).toMatch(/storehouse/);
  });

  it('greys out locked buildings with what unlocks them and how far along the village is', () => {
    const store = richStore();
    lockAll(store.state);
    store.state.gathered = { stone: 12 };
    renderWith(<BuildMenu />, store);
    openTab('Jobs');
    const quarry = screen.getByTestId('build-quarry');
    expect(quarry.textContent).toMatch(/Gather 30 stone: 12\/30/);
    expect(within(quarry).getAllByRole('button')[0].hasAttribute('disabled')).toBe(true);
    expect(quarry.className).toMatch(/locked/);
    expect(screen.getByTestId('build-gatherersHut').textContent).toMatch(/Pick 40 berries: 0\/40/);
    openTab('Village');
    expect(screen.getByTestId('build-storehouse').textContent).toMatch(/Build a new house: 0\/1/);
    openTab('Land');
    expect(screen.getByRole('button', { name: /^Path/ }).hasAttribute('disabled')).toBe(true);
    // Unlocked buildings stay as they were.
    openTab('Homes');
    expect(within(screen.getByTestId('build-house')).getByRole('button').hasAttribute('disabled')).toBe(false);
  });

  it('opens a building up once it is unlocked', () => {
    const store = new GameStore(createFullVillage());
    lockAll(store.state);
    renderWith(<BuildMenu />, store);
    openTab('Jobs');
    expect(screen.getByTestId('build-quarry').className).toMatch(/locked/);
    act(() => {
      store.state.gathered.stone = 30;
      store.state.renown += 5;
      store.dispatch({ type: 'learnNode', id: 'quarry' });
      store.dispatch({ type: 'setFeast', amount: 0 }); // any command makes the store announce a change
    });
    expect(screen.getByTestId('build-quarry').className).not.toMatch(/locked/);
  });

  it('says that houses cost more as the village grows, once they do', () => {
    const store = richStore();
    renderWith(<BuildMenu />, store);
    expect(screen.queryByText(/bigger village/)).toBeNull(); // four houses: still the plain price
    act(() => {
      for (let i = 0; i < 4; i++) addBuilding(store.state, 'house', { x: 0, y: 0, rot: 0 }, { done: true });
      store.dispatch({ type: 'setFeast', amount: 0 });
    });
    expect(screen.getByText('A bigger village: houses cost 20% more')).toBeTruthy();
    expect(screen.getByTestId('build-house').textContent).toMatch(/144 wood/);
  });

  it('house choices change the cost shown', () => {
    renderWith(<BuildMenu />);
    pickOption('Roof', 'Shingle');
    expect(screen.getByTestId('build-house').textContent).toMatch(/160 wood, 40 clay/);
  });

  it('the size menu changes the house', () => {
    renderWith(<BuildMenu />);
    fireEvent.click(screen.getByRole('button', { name: /^House$/ }));
    pickOption('Size', 'Large (8)');
    expect(screen.getByTestId('tool').textContent).toMatch(/"size":"large"/);
    expect(screen.getByRole('combobox', { name: 'Size' }).textContent).toBe('Large (8)');
  });

  it('changing house choices updates a house tool that is already picked', () => {
    renderWith(<BuildMenu />);
    fireEvent.click(screen.getByRole('button', { name: /^House$/ }));
    pickOption('Roof', 'Shingle');
    expect(screen.getByTestId('tool').textContent).toMatch(/"roof":"shingle"/);
  });

  it('a picked building can still be unpicked when it becomes too dear', () => {
    const store = renderWith(<BuildMenu />);
    openTab('Village');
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
    openTab('Land');
    fireEvent.click(screen.getByRole('button', { name: /^Path/ }));
    expect(JSON.parse(screen.getByTestId('tool').textContent!)).toEqual({ type: 'path' });
    fireEvent.click(screen.getByRole('button', { name: /^Path/ }));
    expect(screen.getByTestId('tool').textContent).toBe('none');
    openTab('Homes');
    fireEvent.click(screen.getByRole('button', { name: /House plot/ }));
    expect(JSON.parse(screen.getByTestId('tool').textContent!)).toEqual({ type: 'plot' });
  });

  it('tells you to drag when the path tool is picked', () => {
    const store = new GameStore(createFullVillage());
    unlockAll(store.state);
    renderWith(<BuildMenu />, store);
    openTab('Land');
    fireEvent.click(screen.getByRole('button', { name: /^Path/ }));
    expect(screen.getByText(/Drag to draw a path/)).toBeTruthy();
  });

  it('keeps the path tool locked until the village has learned paths', () => {
    const store = new GameStore(createFullVillage());
    store.state.progression.taken = store.state.progression.taken.filter((id) => id !== 'streets');
    renderWith(<BuildMenu />, store);
    openTab('Land');
    const button = screen.getByRole('button', { name: /^Path/ });
    expect(button.hasAttribute('disabled')).toBe(true);
    expect(screen.getByText(/Paths: Build a new house/)).toBeTruthy();
    fireEvent.click(button);
    expect(screen.getByTestId('tool').textContent).toBe('none');
  });
});

function Keys() {
  useKeyboardControls();
  return null;
}

function SetTool({ tool }: { tool: Tool }) {
  const { setTool } = useUi();
  useEffect(() => setTool(tool), [tool, setTool]);
  return null;
}

const STEP = (15 * Math.PI) / 180;
const currentTool = () => JSON.parse(screen.getByTestId('tool').textContent!);

describe('BuildMenu tabs', () => {
  function Toggle() {
    const [open, setOpen] = useState(true);
    return (
      <>
        <button onClick={() => setOpen(!open)}>toggle</button>
        {open && <BuildMenu />}
      </>
    );
  }

  it('remembers the chosen tab after the panel is closed and reopened', () => {
    renderWith(<Toggle />);
    openTab('Jobs');
    fireEvent.click(screen.getByText('toggle'));
    fireEvent.click(screen.getByText('toggle'));
    expect(screen.getByRole('tab', { name: 'Jobs' }).getAttribute('aria-selected')).toBe('true');
  });

  it('links each tab to the panel, and only the selected tab is in the tab order', () => {
    renderWith(<BuildMenu />);
    const tabs = screen.getAllByRole('tab');
    const panel = screen.getByRole('tabpanel');
    expect(tabs[0].getAttribute('aria-controls')).toBe(panel.id);
    expect(panel.getAttribute('aria-labelledby')).toBe(tabs[0].id);
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1, -1, -1, -1]);
  });

  it('moves between tabs with the arrow keys, wrapping round, and Home and End', () => {
    renderWith(<BuildMenu />);
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Homes' }), { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Jobs' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Jobs' }), { key: 'ArrowLeft' });
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Homes' }), { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: 'Land' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Land' }), { key: 'Home' });
    expect(screen.getByRole('tab', { name: 'Homes' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Homes' }), { key: 'End' });
    expect(screen.getByRole('tab', { name: 'Land' }).getAttribute('aria-selected')).toBe('true');
  });
});

describe('rotating a building tool', () => {
  const house: Tool = { type: 'building', kind: 'storehouse', rot: 0 };

  it('R and E turn it clockwise by the placement step and Q turns it back', () => {
    renderWith(
      <>
        <Keys />
        <SetTool tool={house} />
      </>,
    );
    fireEvent.keyDown(window, { key: 'r' });
    expect(currentTool().rot).toBeCloseTo(STEP);
    fireEvent.keyDown(window, { key: 'E' });
    expect(currentTool().rot).toBeCloseTo(2 * STEP);
    fireEvent.keyDown(window, { key: 'q' });
    expect(currentTool().rot).toBeCloseTo(STEP);
  });

  it('leaves other tools alone', () => {
    renderWith(
      <>
        <Keys />
        <SetTool tool={{ type: 'plot' }} />
      </>,
    );
    fireEvent.keyDown(window, { key: 'r' });
    expect(currentTool()).toEqual({ type: 'plot' });
  });

  it('does not repeat while the key is held, nor turn under an open dialog', () => {
    renderWith(
      <>
        <Keys />
        <SetTool tool={house} />
      </>,
    );
    fireEvent.keyDown(window, { key: 'r', repeat: true });
    expect(currentTool().rot).toBe(0);
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    document.body.appendChild(backdrop);
    fireEvent.keyDown(window, { key: 'e' });
    expect(currentTool().rot).toBe(0);
    backdrop.remove();
    fireEvent.keyDown(window, { key: 'e' });
    expect(currentTool().rot).toBeCloseTo(STEP);
  });

  it('does not rotate while typing in a field', () => {
    renderWith(
      <>
        <Keys />
        <SetTool tool={house} />
        <input aria-label="name" />
      </>,
    );
    fireEvent.keyDown(screen.getByLabelText('name'), { key: 'r' });
    expect(currentTool().rot).toBe(0);
  });

  it('keeps the turn when the house choices change', () => {
    renderWith(
      <>
        <Keys />
        <BuildMenu />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: /^House$/ }));
    fireEvent.keyDown(window, { key: 'r' });
    pickOption('Roof', 'Shingle');
    expect(currentTool().rot).toBeCloseTo(STEP);
  });
});

describe('the remove tool', () => {
  it('is a button in the build menu', () => {
    renderWith(<BuildMenu />);
    openTab('Land');
    fireEvent.click(screen.getByRole('button', { name: /^Remove/ }));
    expect(currentTool()).toEqual({ type: 'remove' });
    expect(screen.getByText(/to remove it/)).toBeTruthy();
  });

  const villageWithExtras = () => {
    const store = new GameStore(createFullVillage());
    const s = store.state;
    expect(markPlot(s, 21.5, 12.9)).toBeNull();
    const plot = s.plots[s.plots.length - 1];
    const site = addBuilding(s, 'storehouse', { x: 20, y: 20, rot: 0.5 });
    return { store, plot, site, path: s.map.paths[0] };
  };

  it('removes an empty plot', () => {
    const { store, plot } = villageWithExtras();
    expect(removeAt(store, plot.x, plot.y)).toBeNull();
    expect(store.state.plots.some((p) => p.id === plot.id)).toBe(false);
  });

  it('cancels an unfinished site', () => {
    const { store, site } = villageWithExtras();
    expect(removeAt(store, site.x, site.y)).toBeNull();
    expect(store.state.buildings.some((b) => b.id === site.id)).toBe(false);
  });

  it('removes a path that no plot needs, and says why when one does', () => {
    const { store, plot, path } = villageWithExtras();
    expect(removeAt(store, 24.4, 13.5)).toMatch(/plot depends on this path/);
    expect(store.state.map.paths).toHaveLength(1);
    store.state.plots = store.state.plots.filter((p) => p.id !== plot.id);
    store.state.plots = [];
    expect(removeAt(store, 24.4, 13.5)).toBeNull();
    expect(store.state.map.paths.some((p) => p.id === path.id)).toBe(false);
  });

  it('shows the sim’s refusal for a plot with a house on it', () => {
    const { store } = villageWithExtras();
    const home = store.state.plots[0];
    expect(removeAt(store, home.x, home.y)).toBe('A house stands on this plot');
  });

  it('says so when there is nothing there', () => {
    const { store } = villageWithExtras();
    expect(removeAt(store, 3, 3)).toBe('Nothing to remove here');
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
    pickJob('Woodcutter');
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

describe('the build menu link to Know-how', () => {
  it('tells a locked building which node to learn and opens the panel', () => {
    const store = new GameStore(createFullVillage());
    lockAll(store.state);
    let opened = '';
    function Spy() {
      const { panelRequest } = useUi();
      opened = `${panelRequest?.id} ${panelRequest?.about}`;
      return null;
    }
    renderWith(
      <>
        <BuildMenu />
        <Spy />
      </>,
      store,
    );
    openTab('Jobs');
    const quarry = screen.getByTestId('build-quarry');
    fireEvent.click(within(quarry).getByRole('button', { name: /Learn .* in Know-how/ }));
    expect(opened).toBe('knowhow quarry');
  });
});

describe('the build menu link to Know-how (hidden tiers)', () => {
  it('does not link to a node the panel hides behind a locked tier', () => {
    const store = new GameStore(createFullVillage());
    lockAll(store.state);
    store.state.progression.tier = 0;
    renderWith(<BuildMenu />, store);
    openTab('Jobs');
    expect(within(screen.getByTestId('build-spinningHouse')).queryByRole('button', { name: /in Know-how/ })).toBeNull();
    expect(within(screen.getByTestId('build-quarry')).getByRole('button', { name: /in Know-how/ })).toBeTruthy();
  });
});

describe('the build menu on a node ready to learn', () => {
  it('shows the Learn button and no second link to Know-how', () => {
    const store = new GameStore(createFullVillage());
    lockAll(store.state);
    store.state.progression.tier = 0;
    store.state.gathered = { food: 40 };
    renderWith(<BuildMenu />, store);
    openTab('Jobs');
    const card = within(screen.getByTestId('build-gatherersHut'));
    expect(card.getByRole('button', { name: /^Learn(?! .* in Know-how)/ })).toBeTruthy();
    expect(card.queryByRole('button', { name: /in Know-how/ })).toBeNull();
  });
});

describe('the unlock celebration', () => {
  it('does not offer to learn what the village lacks the Renown for', () => {
    const store = new GameStore(createFullVillage());
    lockAll(store.state);
    store.state.renown = 0;
    renderWith(<UnlockCelebration />, store);
    act(() => {
      store.state.gathered.wood = 50;
      store.dispatch({ type: 'setFeast', amount: 0 });
    });
    const text = screen.getByTestId('celebration').textContent;
    expect(text).not.toMatch(/You can now learn/);
    expect(text).toMatch(/woodcutter.* needs 2 Renown/i);
  });

  it('does not promise both of two nodes when the Renown covers only one', () => {
    const store = new GameStore(createFullVillage());
    lockAll(store.state);
    store.state.renown = Math.max(nodeById('woodcutterHut').renownCost, nodeById('quarry').renownCost);
    renderWith(<UnlockCelebration />, store);
    act(() => {
      Object.assign(store.state.gathered, { wood: 50, stone: 30 });
      store.dispatch({ type: 'setFeast', amount: 0 });
    });
    const text = screen.getByTestId('celebration').textContent;
    expect(text).not.toMatch(/You can now learn .* and /);
    expect(text).toMatch(/not enough Renown for both/i);
  });

  it('does not announce a node again when its deed is undone and redone', () => {
    const store = new GameStore(createFullVillage());
    lockAll(store.state);
    renderWith(<UnlockCelebration />, store);
    const food = (n: number) =>
      act(() => {
        store.state.gathered.food = n;
        store.dispatch({ type: 'setFeast', amount: 0 });
      });
    food(40);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss celebration' }));
    food(0);
    food(40);
    expect(screen.queryByTestId('celebration')).toBeNull();
  });

  it('sums up a long list of nodes that became available at once', () => {
    const store = new GameStore(createFullVillage());
    lockAll(store.state);
    store.state.progression.tier = 0;
    renderWith(<UnlockCelebration />, store);
    act(() => {
      store.state.gathered = { wood: 50, stone: 30, food: 40 };
      store.dispatch({ type: 'setFeast', amount: 0 });
    });
    expect(screen.getByTestId('celebration').textContent).toMatch(/\d+ new nodes? in Know-how/);
  });

  it('tells the player when a node becomes available, once', () => {
    const store = new GameStore(createFullVillage());
    lockAll(store.state);
    renderWith(<UnlockCelebration />, store);
    expect(screen.queryByTestId('celebration')).toBeNull();
    act(() => {
      store.state.gathered.food = 40;
      store.dispatch({ type: 'setFeast', amount: 0 });
    });
    expect(screen.getByTestId('celebration').textContent).toMatch(/gatherer’s hut.*Know-how/i);
  });

  it('congratulates the village when a building is unlocked', () => {
    const store = new GameStore(createFullVillage());
    lockAll(store.state);
    renderWith(<UnlockCelebration />, store);
    expect(screen.queryByTestId('celebration')).toBeNull();
    act(() => {
      store.state.gathered.food = 40;
      store.state.renown += 5;
      store.dispatch({ type: 'learnNode', id: 'gatherersHut' });
    });
    expect(screen.getByTestId('celebration').textContent).toMatch(/learned to build a gatherer’s hut/i);
  });

  it('stays quiet for a game that is just loaded', () => {
    const store = new GameStore(createFullVillage());
    renderWith(<UnlockCelebration />, store);
    expect(screen.queryByTestId('celebration')).toBeNull();
  });
});

describe('the build menu of a Saxon village', () => {
  it('lays only shingle roofs', () => {
    const store = richStore();
    store.state.identity = 'saxon';
    renderWith(<BuildMenu />, store);
    expect(screen.getByLabelText('Roof').textContent).toContain('Shingle');
    expect(screen.getByTestId('build-house').textContent).toMatch(/wood/);
    expect(screen.getByTestId('build-house').textContent).not.toMatch(/reed/);
  });
});
