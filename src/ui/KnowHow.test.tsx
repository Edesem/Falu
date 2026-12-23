// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameStore } from '../sim/store';
import { lockAll } from '../sim/unlocks';
import { TIERS } from '../sim/progression';
import { KnowHow } from './KnowHow';
import { UiProvider, useUi } from './uiState';
import { GameProvider } from './useGame';

vi.mock('../view/buildingPreview', () => ({
  cachedBuildingPreview: vi.fn((): string | null | undefined => undefined),
  requestBuildingPreview: vi.fn(async (): Promise<string | null> => null),
}));

afterEach(cleanup);

function Notice() {
  return <output data-testid="notice">{useUi().notice ?? ''}</output>;
}

function setup(edit: (s: GameStore) => void = () => {}) {
  const store = new GameStore();
  lockAll(store.state);
  store.state.progression.tier = 0;
  store.state.renown = 0;
  edit(store);
  render(
    <GameProvider store={store}>
      <UiProvider>
        <KnowHow />
        <Notice />
      </UiProvider>
    </GameProvider>,
  );
  return store;
}

const tile = (id: string) => screen.getByTestId(`node-${id}`);
const details = () => screen.getByRole('region', { name: 'Details' });
const pick = (id: string) => {
  fireEvent.click(tile(id));
  return details();
};
const shelf = () => screen.getByRole('group', { name: 'You can learn now' });
/** Emoji and the symbols that look like them (arrows, ticks, stars, crosses). */
const EMOJI = /[\u2190-\u21ff\u2300-\u27bf\u2b00-\u2bff\u{1f000}-\u{1faff}]/u;

describe('KnowHow: what can be learned now', () => {
  it('shows the Renown the village holds', () => {
    setup((s) => (s.state.renown = 7));
    expect(screen.getByTestId('knowhow-renown').textContent).toMatch(/7.*Renown to spend/);
  });

  it('lists what can be learned now with its price, and a click shows it', () => {
    setup((s) => {
      s.state.built.house = 1;
      s.state.renown = 1;
    });
    const names = within(shelf()).getAllByRole('button').map((b) => b.textContent);
    expect(names).toEqual(expect.arrayContaining([expect.stringMatching(/Reed bed.*1/), expect.stringMatching(/Clay pit.*free/)]));
    fireEvent.click(within(shelf()).getByRole('button', { name: /Reed bed/ }));
    expect(within(details()).getByRole('heading', { name: 'Reed bed' })).toBeTruthy();
    expect(tile('reedBed').getAttribute('aria-pressed')).toBe('true');
  });

  it('counts what waits only for Renown', () => {
    setup((s) => {
      s.state.gathered = { wood: 50, stone: 30 };
    });
    expect(screen.getByText(/2 more wait for Renown/)).toBeTruthy();
  });

  it('explains how to learn when there is nothing yet', () => {
    setup();
    expect(screen.getByText(/Nothing to learn yet/).textContent).toMatch(/work.*Renown/);
  });

  it('opens on something to learn, so Learn is one click away', () => {
    const store = setup((s) => {
      s.state.gathered.wood = 50;
      s.state.renown = 5;
    });
    fireEvent.click(within(details()).getByRole('button', { name: /Learn Woodcutter/ }));
    expect(store.state.progression.taken).toEqual(['woodcutterHut']);
    expect(store.state.renown).toBe(3);
    // It stays on the skill just learned, and says so.
    expect(within(details()).getByRole('heading', { name: /Woodcutter/ })).toBeTruthy();
    expect(details().textContent).toContain('Learned');
    expect(within(details()).queryByRole('button', { name: /Learn / })).toBeNull();
    expect(tile('woodcutterHut').textContent).toContain('Learned');
  });
});

describe('KnowHow: the tree', () => {
  it('groups the skills by branch', () => {
    setup((s) => (s.state.progression.tier = 1));
    const fields = screen.getByRole('group', { name: 'Fields & herds' });
    expect(within(fields).getByTestId('node-gatherersHut')).toBeTruthy();
    expect(within(fields).queryByTestId('node-quarry')).toBeNull();
  });

  it('leaves out a branch with nothing in it yet', () => {
    setup();
    expect(screen.queryByRole('group', { name: 'Crafts & trade' })).toBeNull();
  });

  it('says on each tile where it stands, in words', () => {
    setup((s) => (s.state.gathered.wood = 32));
    expect(tile('woodcutterHut').textContent).toMatch(/Woodcutter’s hut.*To do: 32\/50/);
    expect(tile('dryingRack').textContent).toMatch(/Not possible yet/);
  });

  it('hides the skills of a stage not reached, and shows them once it is', () => {
    const store = setup();
    expect(screen.queryByTestId('node-spinningHouse')).toBeNull();
    act(() => store.setTier(1));
    expect(tile('spinningHouse')).toBeTruthy();
  });

  it('is one tab stop, and the arrow keys move inside it without moving the map', () => {
    setup();
    const tiles = screen.getAllByTestId(/^node-/);
    expect(tiles.filter((t) => t.tabIndex === 0)).toHaveLength(1);
    const heard = vi.fn();
    window.addEventListener('keydown', heard);
    tiles[0].focus();
    fireEvent.keyDown(tiles[0], { key: 'End', code: 'End' });
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft', code: 'ArrowLeft' });
    window.removeEventListener('keydown', heard);
    expect(document.activeElement).toBe(tiles[tiles.length - 2]);
    expect(tiles.filter((t) => t.tabIndex === 0)).toEqual([tiles[tiles.length - 2]]);
    expect(heard).not.toHaveBeenCalled();
  });

  it('keeps Space on a button from pausing the game', () => {
    setup();
    const heard = vi.fn();
    window.addEventListener('keydown', heard);
    fireEvent.keyDown(tile('quarry'), { key: ' ' });
    fireEvent.keyDown(tile('quarry'), { key: '1' });
    window.removeEventListener('keydown', heard);
    expect(heard).toHaveBeenCalledTimes(1);
  });
});

describe('KnowHow: the details of one skill', () => {
  it('shows what it gives, the deed with its progress, and the cost', () => {
    setup((s) => (s.state.gathered.wood = 32));
    const d = pick('woodcutterHut');
    expect(d.textContent).toContain('Build: Woodcutter’s hut');
    expect(d.textContent).toContain('Chop 50 wood');
    expect(d.textContent).toContain('32/50');
    expect(d.textContent).toMatch(/Costs.*2 Renown/);
    expect(d.textContent).toContain('Forest & stone');
    expect(d.textContent).toContain('Homestead (tanya)');
    expect(within(d).queryByRole('button', { name: /Learn/ })).toBeNull();
  });

  it('goes to the skill it needs first, and back to what that leads to', () => {
    setup((s) => (s.state.progression.tier = 2));
    const d = pick('dairy');
    fireEvent.click(within(d).getByRole('button', { name: /Cowshed/ }));
    expect(within(details()).getByRole('heading', { name: 'Cowshed' })).toBeTruthy();
    fireEvent.click(within(details()).getByRole('button', { name: /Dairy/ }));
    expect(within(details()).getByRole('heading', { name: 'Dairy' })).toBeTruthy();
  });

  it('says how much Renown is missing, and where it comes from', () => {
    setup((s) => {
      s.state.gathered.wood = 50;
      s.state.renown = 1;
    });
    const d = pick('woodcutterHut');
    expect((within(d).getByRole('button', { name: /Learn Woodcutter/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(d.textContent).toMatch(/1 more Renown/);
    expect(d.textContent).toMatch(/festivals/i);
  });

  it('says that a placeholder is not possible yet', () => {
    setup();
    const d = pick('dryingRack');
    expect(d.textContent).toMatch(/Not possible yet/);
    expect(d.textContent).toMatch(/Food spoils 20% slower/);
    expect(d.textContent).toMatch(/3 Renown/);
    expect(within(d).queryByRole('button', { name: /Learn/ })).toBeNull();
  });
});

describe('KnowHow: changing what is picked', () => {
  it('shows the details of the next skill from the top', () => {
    setup();
    pick('quarry');
    const read = () => document.querySelector('.kh-read')!;
    read().scrollTop = 80;
    details().scrollTop = 80;
    pick('woodcutterHut');
    expect(read().scrollTop).toBe(0);
    expect(details().scrollTop).toBe(0);
  });

  it('settles on one skill when a game is loaded in which the picked one is hidden', () => {
    const store = setup((s) => {
      s.state.progression.tier = 1;
      s.state.built.house = 1;
      s.state.renown = 9;
    });
    pick('spinningHouse');
    act(() => store.setTier(0));
    const learn = within(details()).getByRole('button', { name: /^Learn / });
    const name = learn.getAttribute('aria-label')!.replace('Learn ', '');
    fireEvent.click(learn);
    expect(within(details()).getByRole('heading', { name })).toBeTruthy();
    expect(details().textContent).toContain('Learned');
    expect(store.state.progression.taken).toHaveLength(1);
  });
});

describe('KnowHow: the stages of the village', () => {
  it('shows every stage, which one the village is at, and how far the locked ones are', () => {
    setup((s) => (s.state.progression.tier = 1));
    const stages = within(screen.getByRole('group', { name: 'Stages of the village' })).getAllByRole('button').map((b) => b.textContent);
    expect(stages).toHaveLength(TIERS.length);
    expect(stages[0]).toMatch(/Homestead.*Reached/);
    expect(stages[1]).toMatch(/Village.*You are here/);
    expect(stages[2]).toMatch(/Large village.*\d of 5 done/);
  });

  it('shows what a locked stage needs, with progress and reward', () => {
    setup();
    fireEvent.click(screen.getByTestId('stage-1'));
    const d = details();
    expect(within(d).getByRole('heading', { name: 'Village (falu)' })).toBeTruthy();
    expect(d.textContent).toContain('2 families');
    expect(d.textContent).toContain('A village green');
    expect(d.textContent).toMatch(/1\/3/);
    expect(d.textContent).toContain('5 Renown');
    expect(d.textContent).toContain('New skills to learn');
  });

  it('promises no new skills for a stage that brings none', () => {
    setup();
    fireEvent.click(screen.getByTestId('stage-3'));
    expect(details().textContent).toContain('20 Renown');
    expect(details().textContent).not.toContain('New skills');
  });
});

it('KnowHow on a narrow screen moves the focus to the details, and back to the tile', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  setup();
  fireEvent.click(tile('quarry'));
  expect(document.activeElement).toBe(within(details()).getByRole('heading', { name: 'Stone quarry' }));
  fireEvent.click(within(details()).getByRole('button', { name: 'All skills' }));
  expect(document.activeElement).toBe(tile('quarry'));
  vi.unstubAllGlobals();
});

it('KnowHow has no emoji, whatever is picked', () => {
  setup((s) => {
    s.state.progression.tier = 2;
    s.state.built = { house: 3 };
    s.state.renown = 3;
    s.state.progression.taken = ['quarry'];
  });
  for (const el of [...screen.getAllByTestId(/^node-/), ...screen.getAllByTestId(/^stage-/)]) {
    fireEvent.click(el);
    expect(document.querySelector('.knowhow')!.textContent).not.toMatch(EMOJI);
  }
});
