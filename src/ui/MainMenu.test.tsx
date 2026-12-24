// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, createEvent, fireEvent, render, screen, within } from '@testing-library/react';
import { GameStore } from '../sim/store';
import { createInitialState } from '../sim/state';
import { GameProvider } from './useGame';
import { MainMenu, seedFromText } from './MainMenu';
import { memoryStorage } from '../sim/testing/memoryStorage';
import { AudioProvider, type GameAudio } from './audio';
import { REGIONS } from '../sim/newGame';
import { graphics } from '../view/graphics';

// jsdom has no canvas; the map component skips drawing when there is no 2d context.
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** The menu over a storage holding one saved village for each name, founded in that order. */
function renderMenu(props: { villages?: string[]; ready?: boolean; onStart?: () => void } = {}) {
  const storage = memoryStorage();
  const store = new GameStore(undefined, storage);
  props.villages?.forEach((name, i) => {
    store.newGame(name, i + 1);
    store.save();
  });
  const onStart = props.onStart ?? vi.fn();
  render(
    <GameProvider store={store}>
      <MainMenu ready={props.ready} onStart={onStart} />
    </GameProvider>,
  );
  return { store, onStart, storage };
}

describe('MainMenu', () => {
  it('shows only the title and menu buttons, with Continue disabled when there is no save', () => {
    renderMenu();
    expect(screen.getByRole('heading', { name: 'Falu' })).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Continue' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'New Game' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Settings' })).toBeTruthy();
    expect(screen.queryByLabelText('Village name')).toBeNull();
  });

  it('New Game asks for a village name, then founds the village', () => {
    const { store, onStart } = renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    fireEvent.change(screen.getByLabelText('Village name'), { target: { value: 'Fenyves' } });
    fireEvent.click(screen.getByRole('button', { name: 'Found the village' }));
    expect(store.state.villageName).toBe('Fenyves');
    expect(onStart).toHaveBeenCalled();
  });

  it('falls back to the default name when the name is blank, and Back returns to the menu', () => {
    const { store } = renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('button', { name: 'Settings' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    fireEvent.change(screen.getByLabelText('Village name'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Found the village' }));
    expect(store.state.villageName).toBe('Újfalu');
  });

  it('Continue says which village is the latest, and opens it', () => {
    const { store, onStart } = renderMenu({ villages: ['Fenyves', 'Almás'] });
    const resume = screen.getByRole('button', { name: /^Continue/ });
    expect(resume.textContent).toContain('Almás');
    expect(resume.textContent).toContain('Year 1, Spring, day 1');
    store.newGame('Elsewhere', 9);
    fireEvent.click(resume);
    expect(store.state.villageName).toBe('Almás');
    expect(onStart).toHaveBeenCalled();
  });

  it('stays on the menu and says so when the save cannot be loaded', () => {
    const { store, onStart } = renderMenu({ villages: ['Fenyves'] });
    vi.spyOn(store, 'load').mockImplementation(() => {
      throw new Error('corrupt');
    });
    fireEvent.click(screen.getByRole('button', { name: /^Continue/ }));
    expect(onStart).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/could not be loaded/i);
  });

  it('cannot Continue or load before there is a save, or while the saves are still being read', () => {
    renderMenu({ villages: ['Fenyves'], ready: false });
    for (const name of ['Continue', 'Load Game']) {
      expect(screen.getByRole<HTMLButtonElement>('button', { name }).disabled).toBe(true);
    }
    cleanup();
    renderMenu();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Load Game' }).disabled).toBe(true);
  });

  it('Settings shows the graphics options and goes back', () => {
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getByRole('button', { name: 'Lighting effects' })).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: 'Resolution' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('button', { name: 'New Game' })).toBeTruthy();
  });

  it('Settings opens the audio window', () => {
    const audio = { current: { on: true, music: 1, sfx: 1, ambience: 1 } } as GameAudio;
    render(
      <GameProvider store={new GameStore(undefined, memoryStorage())}>
        <AudioProvider audio={audio}>
          <MainMenu onStart={() => {}} />
        </AudioProvider>
      </GameProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.click(screen.getByRole('button', { name: /Audio settings/ }));
    expect(screen.getByRole('dialog', { name: 'Audio' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Settings switches the pixel look', () => {
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    const pixel = screen.getByRole('button', { name: 'Pixel look' });
    fireEvent.click(pixel);
    expect(graphics.settings.pixelLook).toBe(true);
    fireEvent.click(pixel);
    expect(graphics.settings.pixelLook).toBe(false);
  });

  it('Settings shows every choice with its effect spelled out, and changes resolution and grass by picking', () => {
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeTruthy();
    expect(screen.getByText(/under a third of the blades/i)).toBeTruthy();
    pick('Resolution', 'Fast');
    expect(graphics.settings.resolution).toBe('fast');
    pick('Grass', 'Reduced');
    expect(graphics.settings.grass).toBe('reduced');
    expect(within(screen.getByRole('radiogroup', { name: 'Grass' })).getByRole('radio', { name: 'Reduced' }).getAttribute('aria-checked')).toBe('true');
  });

  it('gives New Game and Settings the same header: a Back button and the screen title', () => {
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    expect(screen.getByRole('heading', { name: 'New village' })).toBeTruthy();
    expect(document.querySelector('.screen-head button')?.textContent).toContain('Back');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(document.querySelector('.screen-head button')?.textContent).toContain('Back');
  });

  it('explains Cozy mode in a visible line and ends the New Game form with the Found button', () => {
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    expect(screen.getByText(/shortages only slow things down/i)).toBeTruthy();
    const form = screen.getByRole('form', { name: 'New village' });
    const buttons = within(form).getAllByRole('button');
    expect(buttons[buttons.length - 1].textContent).toBe('Found the village');
  });

  const pick = (group: string, option: string | RegExp) =>
    fireEvent.click(within(screen.getByRole('radiogroup', { name: group })).getByRole('radio', { name: option }));

  it('says what the picked location changes, and nothing for Random', () => {
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    expect(screen.queryByRole('list', { name: 'What changes here' })).toBeNull();
    pick('Location', 'Székelyföld');
    const lines = within(screen.getByRole('list', { name: 'What changes here' })).getAllByRole('listitem');
    expect(lines.map((l) => l.textContent)).toContain('Winter fires: 20% more wood');
    // Hovering another pin names it but leaves the list alone, so nothing under the pointer moves.
    fireEvent.pointerEnter(screen.getByRole('radio', { name: 'Kalotaszeg' }), { pointerType: 'mouse' });
    expect(screen.getByRole('list', { name: 'What changes here' }).textContent).toContain('Winter fires');
    pick('Location', /Random/);
    expect(screen.queryByRole('list', { name: 'What changes here' })).toBeNull();
  });

  it('New Game offers culture, location, land, woods, cozy and seed choices as buttons', () => {
    const { store } = renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    expect(document.querySelector('select')).toBeNull();
    pick('Founding family', 'Saxon');
    pick('Location', REGIONS[2]);
    pick('Land', 'Flat');
    pick('Woods', 'Thick');
    fireEvent.click(screen.getByLabelText('Cozy mode'));
    fireEvent.change(screen.getByLabelText('Map seed'), { target: { value: '42' } });
    fireEvent.click(screen.getByRole('button', { name: 'Found the village' }));
    expect(store.state.families[0].culture).toBe('saxon');
    expect(store.state.location).toBe(REGIONS[2]);
    expect(store.state.settings.cozy).toBe(true);
    expect(store.state.rngSeed).toBe(42);
  });

  it('New Game offers the competition setting, friendly unless changed, with a line on it', () => {
    const { store } = renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    const chosen = () => within(screen.getByRole('radiogroup', { name: 'Competition' })).getByRole('radio', { checked: true }).textContent;
    expect(chosen()).toBe('Friendly');
    expect(screen.getByText(/losing costs nothing/i)).toBeTruthy();
    pick('Competition', 'Off');
    expect(screen.getByText(/nobody judges/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Found the village' }));
    expect(store.state.settings.competition).toBe('off');
  });

  it('keeps the world generation details in a collapsed Advanced section', () => {
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    const advanced = screen.getByText('Advanced').closest('details') as HTMLDetailsElement;
    expect(advanced.open).toBe(false);
    for (const group of ['Land', 'Woods', 'Lake', 'Rivers', 'Creeks']) {
      expect(advanced.contains(screen.getByRole('radiogroup', { name: group }))).toBe(true);
    }
    expect(advanced.contains(screen.getByLabelText('Map seed'))).toBe(true);
    for (const group of ['Founding family', 'Location', 'Map size']) {
      expect(advanced.contains(screen.getByRole('radiogroup', { name: group }))).toBe(false);
    }
  });

  it('shows the Map size choice right below the location map, outside Advanced', () => {
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    const location = screen.getByRole('radiogroup', { name: 'Location' });
    const size = screen.getByRole('radiogroup', { name: 'Map size' });
    const advanced = screen.getByText('Advanced').closest('details') as HTMLDetailsElement;
    expect(location.compareDocumentPosition(size) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(size.compareDocumentPosition(advanced) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('marks the chosen button and defaults each group to Random', () => {
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    const land = within(screen.getByRole('radiogroup', { name: 'Land' }));
    expect(land.getByRole('radio', { name: 'Random' }).getAttribute('aria-checked')).toBe('true');
    pick('Land', 'Rolling');
    expect(land.getByRole('radio', { name: 'Rolling' }).getAttribute('aria-checked')).toBe('true');
    expect(land.getByRole('radio', { name: 'Random' }).getAttribute('aria-checked')).toBe('false');
  });

  it('gives each choice group one tab stop and moves the choice with the arrow keys', () => {
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    const land = within(screen.getByRole('radiogroup', { name: 'Land' }));
    const tabStops = () => land.getAllByRole('radio').filter((r) => r.tabIndex === 0).map((r) => r.textContent);
    expect(tabStops()).toEqual(['Random']);
    fireEvent.keyDown(land.getByRole('radio', { name: 'Random' }), { key: 'ArrowRight' });
    expect(land.getByRole('radio', { name: 'Flat' }).getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(land.getByRole('radio', { name: 'Flat' }));
    expect(tabStops()).toEqual(['Flat']);
    fireEvent.keyDown(land.getByRole('radio', { name: 'Flat' }), { key: 'ArrowLeft' });
    fireEvent.keyDown(land.getByRole('radio', { name: 'Random' }), { key: 'ArrowLeft' });
    expect(land.getByRole('radio', { name: 'Very hilly' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(land.getByRole('radio', { name: 'Very hilly' }), { key: 'Home' });
    expect(land.getByRole('radio', { name: 'Random' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(land.getByRole('radio', { name: 'Random' }), { key: 'End' });
    expect(land.getByRole('radio', { name: 'Very hilly' }).getAttribute('aria-checked')).toBe('true');
  });

  it("passes 'Very hilly' and the picked region index on to the new game", () => {
    const { store } = renderMenu();
    const newGame = vi.spyOn(store, 'newGame');
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    pick('Land', 'Very hilly');
    pick('Location', REGIONS[3]);
    fireEvent.click(screen.getByRole('button', { name: 'Found the village' }));
    expect(newGame.mock.calls[0][2]).toMatchObject({ terrain: 'hilly', region: 3 });
  });

  it('leaves the water to the seed when the choices stay random', () => {
    const { store } = renderMenu();
    const newGame = vi.spyOn(store, 'newGame');
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    fireEvent.click(screen.getByRole('button', { name: 'Found the village' }));
    for (const k of ['lake', 'rivers', 'creeks']) expect(newGame.mock.calls[0][2]).not.toHaveProperty(k);
  });

  it('passes the water choices on to the new game', () => {
    const { store } = renderMenu();
    const newGame = vi.spyOn(store, 'newGame');
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    pick('Lake', 'Large');
    pick('Rivers', /^Two/);
    pick('Creeks', 'None');
    fireEvent.click(screen.getByRole('button', { name: 'Found the village' }));
    expect(newGame.mock.calls[0][2]).toMatchObject({ lake: 'large', rivers: 'two', creeks: 'none' });
  });

  it('says on the Two rivers choice that a small map has room for only one (#377)', () => {
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    const rivers = within(screen.getByRole('radiogroup', { name: 'Rivers' }));
    expect(rivers.getByRole('radio', { name: 'Two (one on this size)' })).toBeDefined();
    for (const size of [/Medium/, /Large/]) {
      pick('Map size', size);
      expect(rivers.getByRole('radio', { name: 'Two' })).toBeDefined();
    }
  });

  it('has a unique label for every region, so each Location choice can be named', () => {
    expect(new Set(REGIONS).size).toBe(REGIONS.length);
  });

  it('New Game lets you pick the map size, small by default', () => {
    const { store } = renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    const size = within(screen.getByRole('radiogroup', { name: 'Map size' }));
    expect(size.getByRole('radio', { name: /Small/ }).getAttribute('aria-checked')).toBe('true');
    expect(size.getAllByRole('radio')).toHaveLength(3);
    pick('Map size', /Large/);
    fireEvent.click(screen.getByRole('button', { name: 'Found the village' }));
    expect([store.state.map.width, store.state.map.height]).toEqual([180, 135]);
  });

  it('leaves everything random by default', () => {
    const { store } = renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    fireEvent.click(screen.getByRole('button', { name: 'Found the village' }));
    expect(store.state.settings.cozy).toBe(false);
    expect(store.state.families).toHaveLength(1);
    const plain = createInitialState(store.state.rngSeed, 'Újfalu');
    expect(store.state.map.heights).toEqual(plain.map.heights);
    expect(store.state.location).toBe(plain.location);
    expect(store.state.families[0].culture).toBe(plain.families[0].culture);
  });

  it('turns seed text into a stable seed', () => {
    expect(seedFromText('')).toBeUndefined();
    expect(seedFromText('123')).toBe(123);
    expect(seedFromText('Falu')).toBe(seedFromText(' Falu '));
    expect(seedFromText('Falu')).not.toBe(seedFromText('Fala'));
  });
});

describe('Load Game', () => {
  const open = (villages = ['Fenyves', 'Almás']) => {
    const ctx = renderMenu({ villages });
    fireEvent.click(screen.getByRole('button', { name: 'Load Game' }));
    return ctx;
  };
  const rows = () => within(screen.getByRole('list', { name: 'Saved villages' })).getAllByRole('listitem');

  it('lists every village, the latest first, with its date, place and people', () => {
    const { store } = open();
    expect(rows().map((r) => r.querySelector('b')?.textContent)).toEqual(['Almás', 'Fenyves']);
    const latest = store.saves()[0];
    for (const text of ['Year 1, Spring, day 1', latest.location, `${latest.people} people`, 'Latest']) {
      expect(rows()[0].textContent).toContain(text);
    }
    expect(rows()[1].textContent).not.toContain('Latest');
  });

  it('opens the village that is picked', () => {
    const { store, onStart } = open();
    fireEvent.click(screen.getByRole('button', { name: /^Load Fenyves/ }));
    expect(store.state.villageName).toBe('Fenyves');
    expect(onStart).toHaveBeenCalled();
  });

  it('deletes a village only after being told twice', () => {
    const { store } = open();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Almás' }));
    expect(screen.getByText(/delete almás for good\?/i)).toBeTruthy();
    expect(document.activeElement?.textContent).toBe('Keep it');
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(store.saves()).toHaveLength(2);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Delete Almás' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete Almás' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete for good' }));
    expect(store.saves().map((s) => s.name)).toEqual(['Fenyves']);
    expect(rows()).toHaveLength(1);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Load Fenyves/ }));
  });

  it('tells apart the delete buttons of two villages with one name', () => {
    open(['Újfalu', 'Újfalu']);
    for (const b of screen.getAllByRole('button', { name: 'Delete Újfalu' })) {
      const described = document.getElementById(b.getAttribute('aria-describedby') ?? '');
      expect(described?.textContent).toContain('Year 1');
      expect(b.closest('li')?.contains(described)).toBe(true);
    }
  });

  it('says there is nothing to load once the last village is deleted, and goes back', () => {
    open(['Fenyves']);
    fireEvent.click(screen.getByRole('button', { name: 'Delete Fenyves' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete for good' }));
    expect(screen.getByText(/no saved villages/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Continue' }).disabled).toBe(true);
  });
});

describe('MainMenu location map', () => {
  const openNewGame = () => {
    const ctx = renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    return { ...ctx, group: within(screen.getByRole('radiogroup', { name: 'Location' })) };
  };

  it('has Random checked by default and one red circle per region', () => {
    const { group } = openNewGame();
    expect(group.getByRole('radio', { name: 'Random' }).getAttribute('aria-checked')).toBe('true');
    for (const r of REGIONS) expect(group.getByRole('radio', { name: r }).getAttribute('aria-checked')).toBe('false');
    expect(group.getAllByRole('radio').length).toBe(REGIONS.length + 1);
  });

  it('clicking a circle checks it and founds the village there', () => {
    const { group, store } = openNewGame();
    fireEvent.click(group.getByRole('radio', { name: REGIONS[1] }));
    expect(group.getByRole('radio', { name: REGIONS[1] }).getAttribute('aria-checked')).toBe('true');
    expect(group.getByRole('radio', { name: 'Random' }).getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Found the village' }));
    expect(store.state.location).toBe(REGIONS[1]);
  });

  it('follows the visual order with the arrow, Home and End keys: the circles, then Random below the map', () => {
    const { group } = openNewGame();
    const last = REGIONS[REGIONS.length - 1];
    const checked = (name: string) => group.getByRole('radio', { name }).getAttribute('aria-checked');
    fireEvent.keyDown(group.getByRole('radio', { name: 'Random' }), { key: 'ArrowRight' });
    expect(checked(REGIONS[0])).toBe('true');
    expect(document.activeElement).toBe(group.getByRole('radio', { name: REGIONS[0] }));
    fireEvent.keyDown(group.getByRole('radio', { name: REGIONS[0] }), { key: 'ArrowLeft' });
    expect(checked('Random')).toBe('true');
    fireEvent.keyDown(group.getByRole('radio', { name: 'Random' }), { key: 'Home' });
    expect(checked(REGIONS[0])).toBe('true');
    fireEvent.keyDown(group.getByRole('radio', { name: REGIONS[0] }), { key: 'End' });
    expect(checked('Random')).toBe('true');
    fireEvent.keyDown(group.getByRole('radio', { name: 'Random' }), { key: 'ArrowLeft' });
    expect(checked(last)).toBe('true');
  });

  it('shows the hovered or chosen location in the caption', () => {
    const { group } = openNewGame();
    expect(screen.getByText('Random: the seed picks a spot')).toBeTruthy();
    fireEvent.pointerEnter(group.getByRole('radio', { name: REGIONS[0] }));
    expect(screen.getByText(REGIONS[0], { selector: '.map-caption' })).toBeTruthy();
    fireEvent.pointerLeave(group.getByRole('radio', { name: REGIONS[0] }));
    fireEvent.click(group.getByRole('radio', { name: REGIONS[2] }));
    expect(screen.getByText(REGIONS[2], { selector: '.map-caption' })).toBeTruthy();
  });

  it('does not announce the caption: the radio already says its own name (#415)', () => {
    openNewGame();
    expect(document.querySelector('.map-caption')!.closest('[aria-live]')).toBeNull();
  });

  it('keeps the caption on the focused place after the mouse passes over another (#416)', () => {
    const { group } = openNewGame();
    const caption = () => document.querySelector('.map-caption')!.textContent;
    const dot = (i: number) => group.getByRole('radio', { name: REGIONS[i] });
    fireEvent.focus(dot(2));
    fireEvent.pointerEnter(dot(0));
    expect(caption()).toBe(REGIONS[0]);
    fireEvent.pointerLeave(dot(0));
    expect(caption()).toBe(REGIONS[2]);
    fireEvent.pointerEnter(dot(0));
    fireEvent.blur(dot(2));
    expect(caption()).toBe(REGIONS[0]);
  });

  it('takes no hover from a touch, so a tap cannot pin the caption (#416)', () => {
    const { group } = openNewGame();
    const dot = group.getByRole('radio', { name: REGIONS[0] });
    const touch = createEvent.pointerOver(dot);
    Object.defineProperty(touch, 'pointerType', { value: 'touch' });
    fireEvent(dot, touch);
    expect(document.querySelector('.map-caption')!.textContent).toBe('Random: the seed picks a spot');
  });

  it('names every location next to its circle, in HTML, and draws no region names over the map', () => {
    const { group } = openNewGame();
    const shown = Array.from(document.querySelectorAll('.location-name')).map((n) => n.textContent);
    expect(shown).toEqual(REGIONS);
    for (const r of REGIONS) expect(group.getByRole('radio', { name: r }).querySelector('.location-name')?.textContent).toBe(r);
    expect(document.querySelector('.region-label')).toBeNull();
  });

  it('marks the chosen location name', () => {
    const { group } = openNewGame();
    fireEvent.click(group.getByRole('radio', { name: REGIONS[2] }));
    expect(document.querySelectorAll('.location-dot[aria-checked="true"] .location-name').length).toBe(1);
  });

  it('draws a thin outline for every region and highlights the chosen one', () => {
    const { group } = openNewGame();
    expect(document.querySelectorAll('.region-outline').length).toBe(REGIONS.length);
    expect(document.querySelectorAll('.region-outline.active').length).toBe(0);
    fireEvent.click(group.getByRole('radio', { name: REGIONS[3] }));
    const active = document.querySelectorAll('.region-outline.active');
    expect(active.length).toBe(1);
    expect(active[0].getAttribute('data-region')).toBe(REGIONS[3]);
    fireEvent.pointerEnter(group.getByRole('radio', { name: REGIONS[1] }));
    expect(document.querySelector('.region-outline.active')?.getAttribute('data-region')).toBe(REGIONS[1]);
  });

  it('widens the card only on the New Game screen', () => {
    renderMenu();
    const card = document.querySelector('.main-menu-card')!;
    expect(card.classList.contains('wide')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    expect(card.classList.contains('wide')).toBe(true);
  });
});

describe('the title landscape', () => {
  const setUp = (reduced: boolean) => {
    vi.useFakeTimers();
    const put = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ putImageData: put } as never);
    vi.stubGlobal('ImageData', class { constructor(public data: Uint8ClampedArray) {} });
    vi.stubGlobal('matchMedia', () => ({ matches: reduced, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    renderMenu();
    const scenes = () => put.mock.calls.map(([img]) => img.data as Uint8ClampedArray).filter((d) => d.length === 480 * 270 * 4);
    return { scenes };
  };
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('moves while the menu is open and stops when it closes', () => {
    const { scenes } = setUp(false);
    vi.advanceTimersByTime(1000);
    expect(scenes().length).toBeGreaterThan(4);
    expect(scenes()[1]).not.toEqual(scenes()[0]);
    cleanup();
    const n = scenes().length;
    vi.advanceTimersByTime(1000);
    expect(scenes()).toHaveLength(n);
  });

  it('is a still picture for a player who asks for reduced motion', () => {
    const { scenes } = setUp(true);
    vi.advanceTimersByTime(1000);
    expect(scenes()).toHaveLength(1);
  });
});

describe('the controls told on the New village screen', () => {
  it('say how the map is really moved: left-drag draws a selection box (#887)', () => {
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    const told = screen.getByText(/Space pauses/).textContent!;
    expect(told).not.toMatch(/or left-drag/);
    expect(told).toContain('middle-drag');
    expect(told).toContain('touch screen');
  });
});
