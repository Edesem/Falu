// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { addFame } from '../sim/fame';
import { TIERS } from '../sim/progression';
import { unlockBuilding } from '../sim/unlocks';
import { createFullVillage, createInitialState, type GameState } from '../sim/state';
import { GameStore } from '../sim/store';
import { addFinishedChurch, addHeldFestival } from '../sim/testing/identity';
import { Dock } from './Dock';
import { openVillageTab } from './testing/villageTab';
import { GameProvider } from './useGame';
import { UiProvider } from './uiState';
import { VillagePanel } from './VillagePanel';

afterEach(cleanup);

function setup(change: (s: GameState) => void = () => {}, state = createFullVillage()) {
  change(state);
  const store = new GameStore(state);
  const { container } = render(
    <GameProvider store={store}>
      <UiProvider>
        <VillagePanel />
      </UiProvider>
    </GameProvider>,
  );
  return { store, container };
}
const EMOJI = /[\p{Extended_Pictographic}✓✦✕]/u;

describe('Village menu tabs', () => {
  it('opens on growth and shows one tab at a time', () => {
    setup();
    expect(screen.getAllByRole('tab').map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false', 'false', 'false']);
    expect(screen.getByTestId('tier-progress')).toBeTruthy();
    expect(screen.queryByTestId('beauty')).toBeNull();
    openVillageTab('Reputation');
    expect(screen.queryByTestId('tier-progress')).toBeNull();
    expect(within(screen.getByRole('tabpanel', { name: 'Reputation' })).getByTestId('beauty')).toBeTruthy();
  });

  it('moves with the arrow, Home and End keys, with one tab stop', () => {
    setup();
    const tab = (name: string) => screen.getByRole('tab', { name: new RegExp(`^${name}`) });
    fireEvent.keyDown(tab('Growth'), { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(tab('Ambitions'));
    expect(tab('Ambitions').getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(tab('Ambitions'), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(tab('Growth'));
    fireEvent.keyDown(tab('Growth'), { key: 'End' });
    expect(document.activeElement).toBe(tab('Ambitions'));
    expect(screen.getAllByRole('tab').filter((t) => t.tabIndex === 0)).toEqual([tab('Ambitions')]);
  });

  it('remembers its tab when the panel is closed and opened again', () => {
    render(
      <GameProvider store={new GameStore(createFullVillage())}>
        <UiProvider>
          <Dock />
        </UiProvider>
      </GameProvider>,
    );
    const key = () => screen.getByRole('button', { name: /^Village/ });
    fireEvent.click(key());
    openVillageTab('Ambitions');
    fireEvent.click(key());
    expect(screen.queryByTestId('ambitions')).toBeNull();
    fireEvent.click(key());
    expect(screen.getByTestId('ambitions')).toBeTruthy();
  });

  it('keeps the scroll keys to itself while its contents scroll, and leaves them to the map when they fit', () => {
    setup();
    const body = screen.getByRole('tabpanel');
    const heard: string[] = [];
    const listen = (e: KeyboardEvent) => void heard.push(e.key);
    window.addEventListener('keydown', listen);
    const size = (scrollHeight: number) => Object.defineProperties(body, { clientHeight: { value: 300, configurable: true }, scrollHeight: { value: scrollHeight, configurable: true } });
    size(300);
    fireEvent.keyDown(body, { key: 'ArrowDown' });
    size(500);
    for (const key of ['ArrowDown', 'ArrowUp', ' ', '5']) fireEvent.keyDown(body, { key });
    fireEvent.keyDown(within(body).getAllByRole('listitem')[0], { key: ' ' }); // Space scrolls only when the contents themselves have focus
    window.removeEventListener('keydown', listen);
    expect(heard).toEqual(['ArrowDown', '5', ' ']);
  });

  it('has no emoji on any tab', () => {
    const { container } = setup((s) => {
      s.progression.taken.push('bakery');
      s.goals.ambitions.completed.push('fiveGenerations');
      s.goals.ambitions.pinned = 'hundredVillagers';
      s.villagers[0].job = 'smith';
    });
    for (const name of ['Growth', 'People', 'Products', 'Reputation', 'Ambitions'] as const) {
      openVillageTab(name);
      expect(container.textContent).not.toMatch(EMOJI);
    }
  });
});

describe('Growth tab', () => {
  it('shows every tier in both languages and marks the one the village is at', () => {
    setup((s) => void (s.progression.tier = 1));
    const steps = within(screen.getByRole('list', { name: 'Village tiers' })).getAllByRole('listitem');
    expect(steps).toHaveLength(TIERS.length);
    TIERS.forEach((t, i) => {
      expect(steps[i].textContent).toContain(t.name.en);
      expect(steps[i].textContent).toContain(t.name.hu);
    });
    expect(steps.map((el) => el.getAttribute('aria-current'))).toEqual([null, 'step', null, null]);
  });

  it('gives each requirement of the next tier a meter, and the Renown it brings', () => {
    setup((s) => void (s.progression.tier = 0), createInitialState(1));
    const box = screen.getByTestId('tier-progress');
    expect(box.textContent).toMatch(/Become a village/);
    expect(box.textContent).toContain(`+${TIERS[1].reward} Renown`);
    expect(within(box).getByRole('progressbar', { name: 'Families' }).getAttribute('aria-valuetext')).toBe('1/2');
    expect(within(box).getByRole('progressbar', { name: 'Houses' })).toBeTruthy();
    expect(within(box).getByRole('progressbar', { name: 'Village green' })).toBeTruthy();
  });

  it('marks a requirement that is met in words as well as with a tick', () => {
    setup((s) => void (s.progression.tier = 0));
    const row = screen.getByRole('progressbar', { name: 'Families' }).closest('li')!;
    expect(row.textContent).toMatch(/Done/);
    const open = screen.getByRole('progressbar', { name: 'Village green' }).closest('li')!;
    expect(open.textContent).not.toMatch(/Done/);
  });

  it('says so when the village has grown as far as it can', () => {
    setup((s) => void (s.progression.tier = TIERS.length - 1));
    expect(screen.getByTestId('tier-progress').textContent).toMatch(/as far as it can/);
  });
});

describe('People tab', () => {
  it('says what kind of village it is, and lets the player know an identity can be claimed', () => {
    const ready = (s: GameState) => {
      s.families[0].culture = 'romanian';
      addFinishedChurch(s, 'orthodoxChurch');
      addHeldFestival(s);
    };
    const { store } = setup(ready, createInitialState(1)); // one family, so one culture
    expect(screen.getByRole('tab', { name: /^People/ }).textContent).toMatch(/identity to claim/);
    openVillageTab('People');
    expect(screen.getByRole('heading', { name: 'Ready for an identity' })).toBeTruthy(); // one culture is not a mixed village
    fireEvent.click(screen.getByRole('button', { name: /^Claim (Hungarian|Romanian|Roma|Saxon) identity$/ }));
    expect(store.state.identity).toBeTruthy();
    expect(screen.getByRole('heading', { name: /^\w+ village$/ })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /^People/ }).textContent).not.toMatch(/identity to claim/);
  });

  it('offers a Hungarian village its regional identity, and shows the craft it brings', () => {
    const { store } = setup((s) => {
      s.location = 'Székelyföld';
      for (const f of s.families) f.culture = 'hungarian';
      addFinishedChurch(s, 'reformedChurch');
      addHeldFestival(s);
    }, createInitialState(1));
    openVillageTab('People');
    expect(screen.getByRole('list', { name: 'Hungarian styles' }).textContent).toContain('Székely100%');
    fireEvent.click(screen.getByRole('button', { name: 'Claim Székely identity' }));
    expect(store.state.identityStyle).toBe('szekely');
    expect(screen.getByRole('heading', { name: 'Székely village' })).toBeTruthy();
    const perks = screen.getByRole('list', { name: 'Perks' }).textContent;
    expect(perks).toContain('Woodcutter brings more');
    expect(perks).toContain('+15%');
    expect(screen.queryByRole('button', { name: 'Claim Székely identity' })).toBeNull();
  });

  it('says which people the village draws, and why', () => {
    setup((s) => addFinishedChurch(s, 'orthodoxChurch'));
    openVillageTab('People');
    expect(screen.getByRole('list', { name: 'Drawn to settle' }).textContent).toBe('Romaniantheir church');
  });

  it('flags a regional style to a village that has only the plain Hungarian identity', () => {
    const { store } = setup((s) => {
      s.location = 'Székelyföld';
      for (const f of s.families) f.culture = 'hungarian';
      addFinishedChurch(s, 'reformedChurch');
      addHeldFestival(s);
      s.identity = 'hungarian';
    }, createInitialState(1));
    const tab = () => screen.getByRole('tab', { name: /^People/ }).textContent;
    expect(tab()).toMatch(/identity to claim/);
    openVillageTab('People');
    fireEvent.click(screen.getByRole('button', { name: 'Claim Székely identity' }));
    expect(store.state.identityStyle).toBe('szekely');
    expect(tab()).not.toMatch(/identity to claim/);
  });

  it('does not call a village of one people mixed', () => {
    setup((s) => {
      for (const f of s.families) f.culture = 'saxon';
    }, createInitialState(1));
    openVillageTab('People');
    expect(screen.getByRole('heading', { name: 'No identity yet' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Mixed village' })).toBeNull();
  });

  it('tells a mixed village what it gets for being one', () => {
    setup((s) => {
      s.families[0].culture = 'romanian';
    });
    openVillageTab('People');
    expect(screen.getByRole('list', { name: 'Perks' }).textContent).toMatch(/Better selling prices with everyone.*\+5%/);
  });

  it('lists what a claim still needs, and offers none until all is there', () => {
    const { store } = setup((s) => void (s.families[0].culture = 'hungarian'), createInitialState(1));
    openVillageTab('People');
    const needs = () => within(screen.getByRole('list', { name: 'To claim Hungarian identity' })).getAllByRole('listitem').map((li) => li.textContent);
    expect(needs()).toEqual([
      'Done: 60% of the people are Hungarian',
      'Missing: A Hungarian church (Reformed, Roman Catholic or Unitarian)A Large village can learn Churches in Know-how',
      'Missing: A festival on their calendar held',
    ]);
    expect(screen.queryByRole('button', { name: /^Claim / })).toBeNull();
    expect(screen.queryByText('Claim at 60%')).toBeNull(); // the share is there; the list says what is not
    expect(screen.getByRole('heading', { name: 'No identity yet' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /^People/ }).textContent).not.toMatch(/identity to claim/);
    act(() => {
      addFinishedChurch(store.state, 'reformedChurch');
      addHeldFestival(store.state);
      store.dispatch({ type: 'claimIdentity', culture: 'hungarian' });
    });
    expect(screen.queryByRole('list', { name: /^To claim/ })).toBeNull();
  });

  it('says how churches are learned while the village cannot build one yet', () => {
    const { store } = setup((s) => void (s.progression.taken = []), createInitialState(1));
    openVillageTab('People');
    const list = () => screen.getByRole('list', { name: /^To claim/ }).textContent;
    expect(list()).toMatch(/Large village can learn Churches in Know-how/);
    cleanup();
    unlockBuilding(store.state, 'reformedChurch');
    setup(undefined, store.state);
    openVillageTab('People');
    expect(list()).not.toMatch(/Know-how/);
  });

  it('says what is still asked for churches once the village is large enough', () => {
    const { store } = setup((s) => void ((s.progression.taken = []), (s.progression.tier = 2), (s.built.house = 2)), createInitialState(1));
    openVillageTab('People');
    const list = () => screen.getByRole('list', { name: /^To claim/ }).textContent;
    expect(list()).toMatch(/To learn Churches in Know-how: build 5 new houses \(2\/5\)/);
    expect(list()).not.toMatch(/Large village/);
    cleanup();
    store.state.built.house = 5;
    setup(undefined, store.state);
    openVillageTab('People');
    expect(list()).toMatch(/Churches are ready to learn in Know-how \(8 Renown\)/);
    expect(list()).not.toMatch(/Large village/);
  });

  it('says what share the leading culture needs while none has it', () => {
    setup();
    openVillageTab('People');
    expect(screen.getByRole('heading', { name: 'No identity yet' })).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Hungarian' }).closest('li')!.textContent).toMatch(/Claim at 60%/);
    expect(screen.getAllByText('Claim at 60%')).toHaveLength(1);
  });

  it('lines the perks up with where each comes from and what it is worth', () => {
    setup((s) => {
      const roma = s.families.find((f) => f.culture === 'roma')!;
      s.villagers.find((v) => v.familyId === roma.id)!.job = 'clayDigger';
      s.identity = 'saxon';
      s.villagers[0].job = 'smith';
    });
    openVillageTab('People');
    const perks = screen.getByRole('list', { name: 'Perks' });
    expect(perks.textContent).toMatch(/Cheaper building.*Saxon.*−15%/);
    expect(perks.textContent).toMatch(/Food does not spoil.*Saxon/);
    expect(perks.textContent).toMatch(/Less clay for houses.*Roma.*−30%/);
    expect(perks.textContent).toMatch(/Faster work.*Smith.*\+10%/);
  });

  it('shows the half perks of one Saxon family and the recovery after a hard winter', () => {
    setup((s) => {
      s.families[1].culture = 'saxon';
      s.recoveryUntilDay = s.day + 1;
    });
    openVillageTab('People');
    const perks = screen.getByRole('list', { name: 'Perks' });
    expect(perks.textContent).toMatch(/Cheaper building.*one Saxon family.*−7\.5%/);
    expect(perks.textContent).toMatch(/Food spoils 50% less/);
    expect(perks.textContent).toMatch(/Faster work.*hard winter.*\+7\.5%/i);
  });

  it('keeps an explanation behind a help button that opens and shuts', () => {
    setup();
    openVillageTab('People');
    const help = screen.getByRole('button', { name: 'About identity' });
    expect(help.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText(/trades fairly with everyone/)).toBeNull();
    fireEvent.click(help);
    expect(help.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText(/trades fairly with everyone/)).toBeTruthy();
    fireEvent.click(help);
    expect(screen.queryByText(/trades fairly with everyone/)).toBeNull();
  });
});

describe('Reputation tab', () => {
  it('points to Know-how before any product can be famous', () => {
    setup();
    openVillageTab('Reputation');
    expect(screen.getByRole('button', { name: 'Open Know-how' })).toBeTruthy();
  });

  it('shows the top fame level as full, with nothing further to reach', () => {
    setup((s) => {
      s.progression.taken.push('bakery');
      addFame(s, 'bread', 150);
    });
    openVillageTab('Reputation');
    const bread = screen.getByTestId('fame-bread');
    expect(bread.textContent).toMatch(/Level 5, famous across Transylvania/);
    expect(within(bread).getByRole('progressbar').getAttribute('aria-valuetext')).toBe('Highest');
  });
});

describe('Ambitions tab', () => {
  it('counts the years without trade in years, with a meter that still creeps between them', () => {
    setup((s) => {
      s.day = 90;
      s.goals.ambitions.traded = false;
      s.goals.ambitions.marketSince = 0;
    });
    act(() => openVillageTab('Ambitions'));
    const bar = within(screen.getByTestId('ambition-neverTrade')).getByRole('progressbar');
    expect(bar.getAttribute('aria-valuetext')).toMatch(/^\d\/3 years$/);
    expect(Number(bar.getAttribute('aria-valuenow'))).toBe(90);
  });
});

describe('The region in the Village panel', () => {
  it('lists what the region changes in this village, and only the craft bonus for a save from before the rules', () => {
    const { store } = setup();
    act(() => {
      store.state.folkRegion = 'Székelyföld';
      store.dispatch({ type: 'renameVillage', name: 'Hills' });
    });
    expect(within(screen.getByRole('list', { name: 'What changes here' })).getByText('Winter fires: 20% more wood')).toBeTruthy();
    act(() => {
      store.state.folkRegion = undefined;
      store.state.location = 'Székelyföld';
      store.dispatch({ type: 'renameVillage', name: 'Old' });
    });
    const lines = within(screen.getByRole('list', { name: 'What changes here' })).getAllByRole('listitem');
    expect(lines.map((l) => l.textContent)).toEqual(['Cheese: 25% more from each batch', 'Carvings: 25% more from each batch']);
  });
});
