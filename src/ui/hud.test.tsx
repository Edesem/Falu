// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { vi } from 'vitest';
import { useEffect } from 'react';
import { GameStore } from '../sim/store';
import { unlockAll } from '../sim/unlocks';
import { Dock } from './Dock';
import { Inspector } from './Inspector';
import { Notice } from './Notice';
import { TopBar } from './TopBar';
import { UiProvider, useUi, type Selection } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

let ui: ReturnType<typeof useUi>;
function UiProbe() {
  ui = useUi();
  return null;
}

function Select({ sel }: { sel: Selection }) {
  const { select } = useUi();
  useEffect(() => select(sel), [sel, select]);
  return null;
}

function renderWith(node: React.ReactNode, store = new GameStore()) {
  render(
    <GameProvider store={store}>
      <UiProvider>
        {node}
        <UiProbe />
      </UiProvider>
    </GameProvider>,
  );
  return store;
}

const heading = (name: string) => screen.queryByRole('heading', { name });

describe('Dock: the bottom toolbar', () => {
  it('starts with every panel closed, so the village fills the screen', () => {
    renderWith(<Dock />);
    expect(screen.getByRole('toolbar', { name: 'Village tools' })).toBeTruthy();
    for (const name of ['Build', 'Jobs', 'Harvest festival', 'Families', 'News']) expect(heading(name)).toBeNull();
  });

  it('opens one panel at a time from its button, and the same button closes it', () => {
    renderWith(<Dock />);
    const jobs = screen.getByRole('button', { name: /Jobs/ });
    fireEvent.click(jobs);
    expect(heading('Jobs')).toBeTruthy();
    expect(jobs.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /Build/ }));
    expect(heading('Build')).toBeTruthy();
    expect(heading('Jobs')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Build/ }));
    expect(heading('Build')).toBeNull();
  });

  it('opens panels with number keys 1-6 and closes them with Esc, but not while typing', () => {
    renderWith(<Dock />);
    fireEvent.keyDown(window, { key: '2' });
    expect(heading('Jobs')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(heading('Jobs')).toBeNull();
    fireEvent.keyDown(window, { key: '3' });
    const feast = screen.getByLabelText('Feast food');
    fireEvent.keyDown(feast, { key: '1' });
    expect(heading('Build')).toBeNull();
    expect(screen.getByLabelText('Feast food')).toBeTruthy(); // whichever festival comes next, its panel stays
  });

  it('numbers the dock buttons 1 to 6 and ignores the old letter keys', () => {
    renderWith(<Dock />);
    const names = ['Build', 'Jobs', 'Festival', 'Village', 'Families', 'News'];
    names.forEach((name, i) => {
      expect(screen.getByRole('button', { name: new RegExp(name) }).textContent).toContain(String(i + 1));
    });
    fireEvent.keyDown(window, { key: '6' });
    expect(screen.getByRole('button', { name: /News/ }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.keyDown(window, { key: '6' });
    for (const k of ['b', 'j', 'f', 'v', 'h', 'l']) fireEvent.keyDown(window, { key: k });
    expect(document.querySelector('.dock-panel')).toBeNull();
  });

  it('marks the Region button while a neighbour asks for hands', () => {
    const store = new GameStore();
    store.state.regional = { ask: { neighbour: 0, what: 'mill', until: 15 } };
    renderWith(<Dock />, store);
    expect(screen.getByTestId('badge-region')).toBeTruthy();
  });

  it('opens the Region panel with key 8', () => {
    renderWith(<Dock />);
    fireEvent.keyDown(window, { key: '8' });
    expect(heading('Region')).toBeTruthy();
  });

  it('opens the Know-how panel with key 7 and from a panel request', () => {
    renderWith(<Dock />);
    expect(screen.getByRole('button', { name: /Know-how/ }).textContent).toContain('7');
    fireEvent.keyDown(window, { key: '7' });
    expect(heading('Know-how')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(heading('Know-how')).toBeNull();
    act(() => ui.openPanel('knowhow'));
    expect(heading('Know-how')).toBeTruthy();
    act(() => ui.openPanel('village'));
    expect(heading('Know-how')).toBeNull();
  });

  it('opens Know-how on the skill a request is about, and forgets it when opened by hand', () => {
    renderWith(<Dock />);
    act(() => ui.openPanel('knowhow', 'quarry'));
    expect(heading('Stone quarry')).toBeTruthy();
    act(() => ui.openPanel('knowhow', 'stage-1'));
    expect(heading('Village (falu)')).toBeTruthy();
    fireEvent.keyDown(window, { key: '7' });
    fireEvent.keyDown(window, { key: '7' });
    expect(heading('Know-how')).toBeTruthy();
    expect(heading('Village (falu)')).toBeNull();
  });

  it('closes a panel with a pixel cross, not a symbol from the font', () => {
    renderWith(<Dock />);
    fireEvent.keyDown(window, { key: '7' });
    const close = screen.getByRole('button', { name: 'Close panel' });
    expect(close.textContent).toBe('');
    expect(close.querySelector('svg')).toBeTruthy();
    fireEvent.click(close);
    expect(heading('Know-how')).toBeNull();
  });

  it('ignores a held key, so the panel does not flicker', () => {
    renderWith(<Dock />);
    fireEvent.keyDown(window, { key: '2' });
    fireEvent.keyDown(window, { key: '2', repeat: true });
    expect(heading('Jobs')).toBeTruthy();
  });

  it('leaves panels alone while a dialog such as market day is open', () => {
    renderWith(
      <>
        <div className="modal-backdrop" />
        <Dock />
      </>,
    );
    fireEvent.keyDown(window, { key: '2' });
    expect(heading('Jobs')).toBeNull();
  });

  it('puts the building tool away when the build panel closes', () => {
    const store = new GameStore();
    unlockAll(store.state);
    renderWith(<Dock />, store);
    fireEvent.keyDown(window, { key: '1' });
    fireEvent.click(screen.getByRole('tab', { name: 'Land' }));
    fireEvent.click(screen.getByRole('button', { name: 'Path' }));
    expect(ui.tool).toEqual({ type: 'path' });
    fireEvent.keyDown(window, { key: '1' });
    expect(ui.tool).toBeNull();
    // Opening the build panel scans for a spot for every building kind, which takes seconds with everything unlocked on a slow runner.
  }, 30_000);
});

describe('Notice: refusals float over the village', () => {
  it('shows the latest notice and can be dismissed', () => {
    renderWith(<Notice />);
    expect(screen.queryByRole('status')).toBeNull();
    act(() => ui.notify('Paths need free open land'));
    expect(screen.getByRole('status').textContent).toMatch(/Paths need free open land/);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('Inspector: a card only while something is picked', () => {
  it('closes with its close button', () => {
    const store = new GameStore();
    renderWith(
      <>
        <Select sel={{ type: 'villager', id: store.state.villagers[0].id }} />
        <Inspector />
      </>,
      store,
    );
    expect(screen.getByLabelText('Job')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(ui.selection).toBeNull();
    expect(screen.queryByLabelText('Job')).toBeNull();
  });
});

describe('TopBar: settings tucked into a menu', () => {
  it('keeps sound, cozy and save controls behind the menu button', () => {
    renderWith(<TopBar onNewGame={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.queryByLabelText('Cozy')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
    expect(screen.getByLabelText('Cozy')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('changes the competition setting from the menu', () => {
    const store = renderWith(<TopBar onNewGame={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    expect(screen.queryByText(/losing costs nothing/i)).toBeNull();
    expect(screen.getByTitle(/losing costs nothing/i)).toBeTruthy();
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Competition' })).getByRole('radio', { name: 'Ambitious' }));
    expect(store.state.settings.competition).toBe('ambitious');
  });

  it('opens the menu with Esc when nothing else is open to close', () => {
    renderWith(<TopBar onNewGame={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('leaves Esc to a dock panel, a build tool, a dialog or a text field', () => {
    renderWith(<><TopBar onNewGame={() => {}} /><Dock /></>);
    const menuShown = () => !!screen.queryByRole('button', { name: 'Save' });
    fireEvent.keyDown(window, { key: '2' });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(heading('Jobs')).toBeNull();
    expect(menuShown()).toBe(false);
    act(() => ui.setTool({ type: 'path' } as never));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(menuShown()).toBe(false);
    act(() => ui.setTool(null));
    const modal = document.body.appendChild(document.createElement('div'));
    modal.className = 'modal-backdrop';
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(menuShown()).toBe(false);
    modal.remove();
    const input = document.body.appendChild(document.createElement('input'));
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(menuShown()).toBe(false);
    input.remove();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(menuShown()).toBe(true);
  });

  it('closes the menu with Esc or a click elsewhere', () => {
    renderWith(<TopBar onNewGame={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Load' }));
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
  });
});

describe('Renown on the Know-how button', () => {
  it('is not in the top bar, which keeps to what the village runs on', () => {
    renderWith(<TopBar />);
    expect(screen.queryByTestId('renown')).toBeNull();
  });

  it('shows the count on the Know-how button, with a tooltip on where it comes from', () => {
    const store = new GameStore();
    store.state.renown = 7;
    renderWith(<Dock />, store);
    const el = screen.getByTestId('renown');
    expect(el.textContent).toContain('7');
    expect(screen.getByRole('button', { name: /Know-how/ }).getAttribute('title')).toMatch(/festival/i);
  });
});

describe('Dock badges', () => {
  it('shows the countdown only within 20 days, and says today on the day', () => {
    const store = new GameStore();
    store.state.festival.next = { id: 'harvest', day: store.state.day + 21 };
    renderWith(<Dock />, store);
    expect(screen.queryByTestId('badge-festival')).toBeNull();
    cleanup();
    store.state.festival.next = { id: 'harvest', day: store.state.day + 20 };
    renderWith(<Dock />, store);
    expect(screen.getByTestId('badge-festival').textContent).toBe('20d');
    cleanup();
    store.state.festival.next = { id: 'harvest', day: store.state.day };
    renderWith(<Dock />, store);
    expect(screen.getByTestId('badge-festival').textContent).toBe('today');
  });

  it('counts down to the next festival on the Festival button', () => {
    const store = new GameStore();
    store.state.festival.next = { id: 'harvest', day: store.state.day + 5 };
    renderWith(<Dock />, store);
    expect(screen.getByTestId('badge-festival').textContent).toMatch(/5/);
  });
});

describe('renaming the village', () => {
  it('clicking the name opens a text box; Enter saves the new name', () => {
    const store = renderWith(<TopBar />);
    fireEvent.click(screen.getByRole('button', { name: /rename village/i }));
    const input = screen.getByRole('textbox', { name: /village name/i });
    fireEvent.change(input, { target: { value: 'Kisfalu' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(store.state.villageName).toBe('Kisfalu');
    expect(screen.getByRole('button', { name: /rename village/i }).textContent).toContain('Kisfalu');
  });

  it('Escape cancels and keeps the old name', () => {
    const store = renderWith(<TopBar />);
    const old = store.state.villageName;
    fireEvent.click(screen.getByRole('button', { name: /rename village/i }));
    const input = screen.getByRole('textbox', { name: /village name/i });
    fireEvent.change(input, { target: { value: 'Nope' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(store.state.villageName).toBe(old);
  });

  it('Escape then the blur that follows still keeps the old name', () => {
    const store = renderWith(<TopBar />);
    const old = store.state.villageName;
    fireEvent.click(screen.getByRole('button', { name: /rename village/i }));
    const input = screen.getByRole('textbox', { name: /village name/i });
    fireEvent.change(input, { target: { value: 'Nope' } });
    act(() => {
      fireEvent.keyDown(input, { key: 'Escape' });
      fireEvent.blur(input); // a real browser blurs the input as it is removed
    });
    expect(store.state.villageName).toBe(old);
  });

  it('an empty name is not saved', () => {
    const store = renderWith(<TopBar />);
    const old = store.state.villageName;
    fireEvent.click(screen.getByRole('button', { name: /rename village/i }));
    const input = screen.getByRole('textbox', { name: /village name/i });
    fireEvent.change(input, { target: { value: '  ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(store.state.villageName).toBe(old);
  });
});

describe('TopBar: the menu on a short screen', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('is no taller than the room under its button, so what is at its foot can be scrolled to (#886)', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ x: 0, y: 125, width: 180, height: 475 }));
    vi.stubGlobal('innerHeight', 390);
    renderWith(<TopBar />);
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    expect(document.querySelector<HTMLElement>('.menu-popup')!.style.maxHeight).toBe('253px');
    // A turned phone changes the room there is.
    vi.stubGlobal('innerHeight', 600);
    fireEvent(window, new Event('resize'));
    expect(document.querySelector<HTMLElement>('.menu-popup')!.style.maxHeight).toBe('463px');
  });

  it('is fitted again when the bar grows under it while it is open', () => {
    let top = 125;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => DOMRect.fromRect({ x: 0, y: top, width: 180, height: 475 }));
    vi.stubGlobal('innerHeight', 390);
    const store = renderWith(<TopBar />);
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    top = 155;
    act(() => void store.dispatch({ type: 'setCozy', cozy: true }));
    expect(document.querySelector<HTMLElement>('.menu-popup')!.style.maxHeight).toBe('223px');
  });
});

describe('TopBar: resources and products apart', () => {
  const withBread = () => {
    const store = new GameStore();
    unlockAll(store.state);
    store.state.products.bread = 12;
    return store;
  };

  it('keeps the main resources and the products in two named rows', () => {
    renderWith(<TopBar />, withBread());
    const resources = within(screen.getByRole('group', { name: 'Resources' }));
    const products = within(screen.getByRole('group', { name: 'Products' }));
    expect(resources.getByTestId('res-food')).toBeTruthy();
    expect(resources.queryByTestId('res-bread')).toBeNull();
    expect(products.getByTestId('res-bread').textContent).toContain('Bread');
    expect(products.queryByTestId('res-food')).toBeNull();
  });

  it('has no products row until there is a product', () => {
    renderWith(<TopBar />);
    expect(screen.queryByRole('group', { name: 'Products' })).toBeNull();
  });

  it('puts a picture beside every stock', () => {
    const store = withBread();
    store.state.resources.coins = 5;
    renderWith(<TopBar />, store);
    expect(screen.getByTestId('res-food').querySelector('.good-icon[data-good="food"] svg')).toBeTruthy();
    expect(screen.getByTestId('res-bread').querySelector('.good-icon[data-good="bread"] svg')).toBeTruthy();
    expect(screen.getByTestId('res-coins').querySelector('svg.coin')).toBeTruthy();
  });

  it('keeps the daily loss apart from the days left, so a narrow screen can drop it', () => {
    const store = new GameStore();
    store.state.resources.food = 5;
    renderWith(<TopBar />, store);
    const food = screen.getByTestId('res-food');
    expect(food.querySelector('.rate')!.textContent).toMatch(/\/day/);
    expect(food.querySelector('.rate')!.textContent).not.toMatch(/left/);
    expect(food.getAttribute('title')).toMatch(/\/day/);
  });

  it('never lets a narrow screen drop the daily loss when there is no days-left text to stand in for it', () => {
    const store = new GameStore();
    store.state.resources.food = 0;
    renderWith(<TopBar />, store);
    const food = screen.getByTestId('res-food');
    expect(food.textContent).toMatch(/\/day/);
    expect(food.querySelector('.rate')).toBeNull();
  });

  it('keeps idle villagers and the menu on the first row, above the stocks', () => {
    renderWith(<TopBar />);
    const menu = screen.getByRole('button', { name: 'Menu' });
    const food = screen.getByTestId('res-food');
    expect(menu.compareDocumentPosition(food) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
