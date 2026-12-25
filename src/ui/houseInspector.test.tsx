// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useEffect } from 'react';
import balance from '../sim/balance.json';
import { houseRoom } from '../sim/life';
import { GameStore } from '../sim/store';
import { createFullVillage } from '../sim/state';
import { lockAll, unlockAll } from '../sim/unlocks';
import { Inspector } from './Inspector';
import { pickOption } from './testing/pickOption';
import { UiProvider, useUi } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

function Select({ id }: { id: number }) {
  const { select } = useUi();
  useEffect(() => select({ type: 'building', id }), [id, select]);
  return null;
}

function setup(prepare: (s: ReturnType<typeof createFullVillage>) => void = () => {}) {
  const s = createFullVillage(1);
  unlockAll(s);
  Object.assign(s.resources, { wood: 500, reed: 500, clay: 500, stone: 500, coins: 500 });
  const house = s.buildings.find((b) => b.kind === 'house' && b.done)!;
  house.house = { ...house.house!, roof: 'shingle' };
  prepare(s);
  const store = new GameStore(s);
  render(
    <GameProvider store={store}>
      <UiProvider>
        <Select id={house.id} />
        <Inspector />
      </UiProvider>
    </GameProvider>,
  );
  return Object.assign(s, { store });
}

const button = (name: RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });

const queryButton = (name: RegExp) => screen.queryByRole('button', { name });
const card = () => screen.getByRole('heading', { name: 'House' }).closest('section')!;
const houseOf = (s: ReturnType<typeof createFullVillage>) => s.buildings.find((b) => b.kind === 'house' && b.done)!;

describe('what a house card says about the house', () => {
  it('says who lives there, how much room there is and what the house has', () => {
    const s = setup();
    const familyId = houseOf(s).familyId!;
    const people = s.villagers.filter((v) => v.familyId === familyId).length;
    expect(card().textContent).toContain(`${people} people · room for ${houseRoom(s, familyId)}`);
    expect(card().textContent).toContain('Small house · Shingle roof');
    expect(card().textContent).not.toContain('Finished');
  });
});

describe('the upgrades on a house card', () => {
  it('offers only what the house does not have yet', () => {
    setup();
    expect(queryButton(/^Shingle roof/)).toBeNull();
    expect(button(/^Thatched roof/).disabled).toBe(false);
    expect(button(/^Porch/).textContent).toContain('60 wood');
  });

  it('says so when there is nothing left to add', () => {
    setup((s) => {
      houseOf(s).house = { size: 'large', roof: 'shingle', porch: true, gate: true, shutters: '#3b6ea5' };
      s.progression.taken = s.progression.taken.filter((id) => id !== 'whitewash' && id !== 'roofTypes');
    });
    expect(queryButton(/^(Porch|Larger house|Carved gate)/)).toBeNull();
    expect(button(/^Whitewash colour/).textContent).toMatch(/Learn/);
    expect(card().textContent).toContain('Large house · Shingle roof · Porch · Carved gate');
  });

  it('shows the carvings a carved gate will take when the village has them', () => {
    const s = setup();
    act(() => {
      s.progression.taken.push('carvedGate', 'carving');
      s.products.carving = 2;
      s.store.grantResources(0);
    });
    expect(button(/Carved gate/).textContent).toContain('2 carvings');
    expect(button(/Carved gate/).textContent).not.toContain('wood');
    expect(button(/Carved gate/).disabled).toBe(false);
  });

  it('names the carvings as the other price of a gate once the village can carve', () => {
    const s = setup();
    act(() => {
      s.progression.taken.push('carvedGate', 'carving');
      s.store.grantResources(0);
    });
    expect(button(/Carved gate/).textContent).toContain('70 wood or 2 carvings');
  });

  it('writes on the row why a locked upgrade cannot be ordered, and hides its options', () => {
    setup(lockAll);
    expect(button(/^Porch/).disabled).toBe(true);
    expect(button(/^Porch/).textContent).toMatch(/Learn Porches first/);
    expect(screen.queryByRole('textbox', { name: 'Gate inscription' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Whitewash colour' })).toBeNull();
  });

  it('writes on the row how much is missing', () => {
    setup((s) => Object.assign(s.resources, { wood: 45 }));
    expect(button(/^Porch/).disabled).toBe(true);
    expect(button(/^Porch/).textContent).toContain('Need 15 more wood');
  });

  it('keeps each choice with its own upgrade', () => {
    setup();
    const gate = screen.getByRole('group', { name: 'Carved gate' });
    expect(within(gate).getByRole('textbox', { name: 'Gate inscription' })).toBeTruthy();
    const wash = screen.getByRole('group', { name: 'Whitewash colour' });
    expect(within(wash).getByRole('combobox', { name: 'Whitewash colour' })).toBeTruthy();
  });

  it('starts the whitewash on a colour the house does not have', () => {
    setup((s) => (houseOf(s).house!.wash = 'white'));
    expect(screen.getByRole('combobox', { name: 'Whitewash colour' }).textContent).toContain('Cream');
    expect(button(/^Whitewash colour/).disabled).toBe(false);
  });

  it('moves the whitewash on once the house has the colour that was picked', () => {
    const s = setup();
    pickOption('Whitewash colour', 'Rose');
    act(() => {
      houseOf(s).house!.wash = 'rose';
      s.store.dispatch({ type: 'cancelHouseUpgrade', buildingId: houseOf(s).id });
    });
    expect(screen.getByRole('combobox', { name: 'Whitewash colour' }).textContent).not.toContain('Rose');
    expect(button(/^Whitewash colour/).disabled).toBe(false);
  });

  it('keeps the upgrades a list for screen readers', () => {
    setup();
    const items = within(screen.getByRole('list', { name: 'Upgrades' })).getAllByRole('listitem');
    expect(items.length).toBe(screen.getAllByRole('group').length);
  });

  it('shows how far the builders are, and lets the order be called off', () => {
    const s = setup();
    fireEvent.click(button(/^Porch/));
    expect(screen.getByRole('progressbar', { name: 'Porch' }).getAttribute('aria-valuetext')).toBe('0%');
    expect(queryButton(/^Carved gate/)).toBeNull();
    fireEvent.click(button(/^Call off/));
    expect(houseOf(s).upgrade).toBeUndefined();
  });

  it('takes the inscription limit from the balance data', () => {
    const before = balance.houseUpgrades.maxInscription;
    balance.houseUpgrades.maxInscription = 60;
    try {
      setup();
      expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Gate inscription' }).maxLength).toBe(60);
    } finally {
      balance.houseUpgrades.maxInscription = before;
    }
  });
});

describe('a worn house on its card', () => {
  const worn = (s: ReturnType<typeof createFullVillage>) => {
    houseOf(s).repairedOn = -10_000;
  };

  it('says nothing about repair while the house is sound', () => {
    setup();
    expect(queryButton(/^Repair/)).toBeNull();
    expect(card().textContent).not.toContain('Worn');
  });

  it('says what it costs and orders the builders', () => {
    const s = setup(worn);
    expect(card().textContent).toContain('Worn: burns 1 more wood on a winter day');
    const wood = s.resources.wood;
    fireEvent.click(button(/^Repair/));
    expect(houseOf(s).upgrade?.id).toBe('repair');
    expect(s.resources.wood).toBe(wood - balance.upkeep.repair.cost.wood);
    expect(card().textContent).toContain('Being built');
    fireEvent.click(button(/Call off/));
    expect(houseOf(s).upgrade).toBeUndefined();
  });

  it('says what is missing when the stores are short', () => {
    setup((s) => {
      worn(s);
      s.resources.wood = 0;
    });
    expect(button(/^Repair/).disabled).toBe(true);
    expect(button(/^Repair/).textContent).toContain(`Need ${balance.upkeep.repair.cost.wood} more wood`);
  });

  it('still warns, without the button, while a porch is being built', () => {
    setup((s) => {
      worn(s);
      houseOf(s).upgrade = { id: 'porch', progress: 0, required: 100 };
    });
    expect(card().textContent).toContain('Worn: burns 1 more wood on a winter day');
    expect(queryButton(/^Repair/)).toBeNull();
  });

  it('drops the warning while the work on order renews the house', () => {
    setup((s) => {
      worn(s);
      houseOf(s).upgrade = { id: 'shingleRoof', progress: 0, required: 100 };
    });
    expect(card().textContent).not.toContain('Worn');
  });

  it('says nothing about wood for an empty house', () => {
    setup((s) => {
      worn(s);
      delete houseOf(s).familyId;
    });
    expect(card().textContent).toContain('Worn: spoils the village');
    expect(card().textContent).not.toContain('more wood on a winter day');
    expect(button(/^Repair/).disabled).toBe(false);
  });
});

describe('the card of a Saxon house', () => {
  const saxon = () =>
    setup((s) => {
      s.identity = 'saxon';
      houseOf(s).house = { ...houseOf(s).house!, roof: 'thatch' };
    });

  it('says its roof is shingled and sells no other', () => {
    saxon();
    expect(card().textContent).toContain('Small house · Shingle roof');
    expect(queryButton(/^(Thatched|Shingle) roof/)).toBeNull();
    expect(button(/^Porch/)).toBeTruthy();
  });
});
