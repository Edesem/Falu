// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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

const card = (id: string) => screen.getByTestId(`node-${id}`);

describe('KnowHow panel', () => {
  it('lays the tree out with branches as columns and tiers as rows', () => {
    setup();
    const table = screen.getByRole('table', { name: /Village Know-how/ });
    const heads = within(table).getAllByRole('columnheader').map((h) => h.textContent);
    expect(heads).toEqual(expect.arrayContaining(['Fields & herds', 'Forest & stone', 'Hearth & festivals']));
    expect(within(table).getByRole('rowheader', { name: /Homestead/ })).toBeTruthy();
    expect(within(card('woodcutterHut').closest('td')!.parentElement!).getByRole('rowheader').textContent).toMatch(/Homestead/);
  });

  it('shows a locked node with its deed progress, cost and no Learn button', () => {
    setup((s) => (s.state.gathered.wood = 32));
    const c = card('woodcutterHut');
    expect(c.textContent).toContain('Chop 50 wood: 32/50');
    expect(c.textContent).toContain('2 Renown');
    expect(within(c).queryByRole('button', { name: /Learn/ })).toBeNull();
  });

  it('shows prerequisites a node still needs', () => {
    setup((s) => {
      s.state.progression.tier = 1;
    });
    expect(card('sawpit').textContent).toMatch(/Needs.*Woodcutter/);
  });

  it('makes a node whose deed is done stand out and learnable', () => {
    setup((s) => {
      s.state.gathered.wood = 50;
      s.state.renown = 5;
    });
    const c = card('woodcutterHut');
    expect(c.className).toContain('available');
    fireEvent.click(within(c).getByRole('button', { name: /Learn Woodcutter/ }));
    expect(card('woodcutterHut').className).toContain('taken');
    expect(card('woodcutterHut').textContent).toContain('Learned');
  });

  it('says why a node cannot be taken yet, as a notice', () => {
    const store = setup((s) => {
      s.state.gathered.wood = 50;
      s.state.renown = 0;
    });
    fireEvent.click(within(card('woodcutterHut')).getByRole('button', { name: /Learn Woodcutter/ }));
    expect(screen.getByTestId('notice').textContent).toBe('Needs 2 Renown');
    expect(store.state.progression.taken).toEqual([]);
  });

  it('shows hidden tiers as a locked band with their requirements, and no cards', () => {
    setup();
    const band = screen.getByTestId('tier-band-1');
    expect(band.textContent).toContain(TIERS[1].name.en);
    expect(band.textContent).toMatch(/2 families/);
    expect(within(band).queryByTestId('node-spinningHouse')).toBeNull();
    expect(screen.queryByTestId('node-spinningHouse')).toBeNull();
  });

  it('shows a tier’s cards once the village has reached it', () => {
    setup((s) => (s.state.progression.tier = 1));
    expect(screen.queryByTestId('tier-band-1')).toBeNull();
    expect(card('spinningHouse')).toBeTruthy();
  });

  it('shows placeholders for systems that do not exist yet as not possible', () => {
    setup();
    expect(card('dryingRack').textContent).toMatch(/Not possible yet/);
    expect(within(card('dryingRack')).queryByRole('button', { name: /Learn/ })).toBeNull();
  });

  it('shows the Renown the village holds', () => {
    setup((s) => (s.state.renown = 7));
    expect(screen.getByTestId('knowhow-renown').textContent).toContain('7');
  });
});
