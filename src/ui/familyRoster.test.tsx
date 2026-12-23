// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import balance from '../sim/balance.json';
import { deaths } from '../sim/life';
import { fullName } from '../sim/names';
import { createFullVillage } from '../sim/state';
import { GameStore } from '../sim/store';
import { FamilyRoster } from './FamilyRoster';
import { Inspector } from './Inspector';
import { JOB_LABELS } from './labels';
import { UiProvider, useUi } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

let ui: ReturnType<typeof useUi>;
function Probe() {
  ui = useUi();
  return null;
}

function show(setUp: (store: GameStore) => void = () => {}) {
  const store = new GameStore(createFullVillage());
  setUp(store);
  render(
    <GameProvider store={store}>
      <UiProvider>
        <Probe />
        <Inspector />
        <FamilyRoster />
      </UiProvider>
    </GameProvider>,
  );
  const family = store.state.families.find((f) => f.surname === 'Szántó')!;
  const members = store.state.villagers.filter((v) => v.familyId === family.id);
  return { store, family, members };
}

const row = (surname: string) => screen.getByText(surname, { selector: '.family-row b' }).closest('button')!;
const person = (name: string) => within(document.querySelector<HTMLElement>('.roster')!).getByRole('button', { name: new RegExp(`^${name}`) });

describe('the families panel', () => {
  it('lists every family shut, with how many people it has', () => {
    const { store, members } = show();
    const rows = [...document.querySelectorAll('.family-row')];
    expect(rows).toHaveLength(store.state.families.length);
    expect(rows.every((r) => r.getAttribute('aria-expanded') === 'false')).toBe(true);
    expect(row('Szántó').textContent).toContain(String(members.length));
    expect(screen.queryByText(/Szántó István/)).toBeNull();
  });

  it('opens a family on a click to show its people, and shuts it on the next', () => {
    const { store, members } = show();
    fireEvent.click(row('Szántó'));
    expect(row('Szántó').getAttribute('aria-expanded')).toBe('true');
    for (const v of members) expect(person(fullName(store.state, v))).toBeTruthy();
    expect(screen.queryByText(/Ion Pădurariu/)).toBeNull();
    expect(screen.getByText(/Hungarian/)).toBeTruthy();
    expect(screen.getByText('Content')).toBeTruthy();
    fireEvent.click(row('Szántó'));
    expect(screen.queryByText(/Szántó István/)).toBeNull();
  });

  it('draws each trade as a pixel icon, never an emoji', () => {
    const { family } = show();
    const icons = [...row('Szántó').querySelectorAll('.trade-icon')];
    expect(icons.map((i) => i.getAttribute('title'))).toEqual(family.trade.map((t) => JOB_LABELS[t]));
    expect(icons.every((i) => i.querySelector('svg.icon'))).toBe(true);
    fireEvent.click(row('Szántó'));
    expect(document.querySelector('.roster')!.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it('shows trouble on the shut row, and nothing when all is well', () => {
    show((store) => {
      store.state.families.find((f) => f.surname === 'Szántó')!.hardshipDays = balance.hardship.warnAfterDays;
    });
    expect(row('Szántó').textContent).toContain('Thinking of leaving');
    expect(row('Ács').textContent).not.toMatch(/content/i);
  });

  it('a click on a person opens their card and locks the camera onto them', () => {
    const { members } = show();
    fireEvent.click(row('Szántó'));
    fireEvent.click(person('Szántó István'));
    const istvan = members.find((v) => v.name === 'István')!;
    expect(ui.selection).toEqual({ type: 'villager', id: istvan.id });
    expect(ui.follow?.id).toBe(istvan.id);
    expect(person('Szántó István').getAttribute('aria-pressed')).toBe('true');
    expect(person('Szántó István').textContent).toContain('Following');
  });

  it('a second click lets the camera go but keeps the card', () => {
    const { members } = show();
    fireEvent.click(row('Szántó'));
    fireEvent.click(person('Szántó István'));
    fireEvent.click(person('Szántó István'));
    expect(ui.follow).toBeNull();
    expect(ui.selection).toEqual({ type: 'villager', id: members.find((v) => v.name === 'István')!.id });
  });

  it('opens at the family of the villager already selected', () => {
    const { store, members } = show();
    act(() => ui.select({ type: 'villager', id: members[0].id }));
    cleanupRosterAndReopen(store);
    expect(row('Szántó').getAttribute('aria-expanded')).toBe('true');
    expect(row('Ács').getAttribute('aria-expanded')).toBe('false');
  });

  it('lists families who left apart, with when they went', () => {
    show((store) => {
      const f = store.state.families[0];
      f.leftOnDay = 6 * balance.daysPerSeason + 3; // year 2, autumn
      store.state.villagers = store.state.villagers.filter((v) => v.familyId !== f.id);
    });
    expect(within(screen.getByRole('list', { name: 'No longer here' })).getByText(/Left in Year 2, autumn, for a neighbouring village/)).toBeTruthy();
  });

  it('a family whose line ended is not said to have moved away', () => {
    show((store) => {
      const pad = store.state.families.find((f) => f.surname === 'Pădurariu')!;
      for (const v of store.state.villagers) if (v.familyId === pad.id) v.age = 99;
      deaths(store.state, () => 0);
    });
    expect(screen.getByText(/The family line ended in Year 1/)).toBeTruthy();
    expect(screen.queryByText(/for a neighbouring village/)).toBeNull();
  });
});

/** Puts a second roster on the page inside a provider that already has someone selected. */
function cleanupRosterAndReopen(store: GameStore) {
  const selection = ui.selection;
  cleanup();
  function Late() {
    const at = useUi();
    if (!at.selection) return <button onClick={() => at.select(selection)}>go</button>;
    return <FamilyRoster />;
  }
  render(
    <GameProvider store={store}>
      <UiProvider>
        <Late />
      </UiProvider>
    </GameProvider>,
  );
  fireEvent.click(screen.getByText('go'));
}

describe('following a villager', () => {
  it('ends when the camera is sent elsewhere or something else is selected', () => {
    const { members } = show();
    const [a, b] = members;
    act(() => ui.followVillager(a.id));
    expect(ui.selection).toEqual({ type: 'villager', id: a.id });
    act(() => ui.focusOn(3, 4));
    expect(ui.follow).toBeNull();
    act(() => ui.followVillager(a.id));
    act(() => ui.select({ type: 'villager', id: a.id }));
    expect(ui.follow?.id).toBe(a.id);
    act(() => ui.select({ type: 'villager', id: b.id }));
    expect(ui.follow).toBeNull();
    act(() => ui.followVillager(a.id));
    act(() => ui.select(null));
    expect(ui.follow).toBeNull();
  });

  it('can be switched on and off from the villager card', () => {
    const { members } = show();
    act(() => ui.select({ type: 'villager', id: members[0].id }));
    const button = screen.getByRole('button', { name: 'Follow' });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(button);
    expect(ui.follow?.id).toBe(members[0].id);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button);
    expect(ui.follow).toBeNull();
  });
});
