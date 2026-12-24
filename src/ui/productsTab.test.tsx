// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import balance from '../sim/balance.json';
import { createFullVillage, createInitialState, type GameState } from '../sim/state';
import { GameStore } from '../sim/store';
import { openVillageTab } from './testing/villageTab';
import { UiProvider, useUi } from './uiState';
import { GameProvider } from './useGame';
import { VillagePanel } from './VillagePanel';

afterEach(cleanup);

let requested: ReturnType<typeof useUi>['panelRequest'];
function Requests() {
  requested = useUi().panelRequest;
  return null;
}

function open(state: GameState) {
  render(
    <GameProvider store={new GameStore(state)}>
      <UiProvider>
        <Requests />
        <VillagePanel />
      </UiProvider>
    </GameProvider>,
  );
  openVillageTab('Products');
}
const row = (id: string) => screen.getByTestId(`product-${id}`);

describe('the Products tab', () => {
  it('lists all eight products of a new village as not yet learned, each with a way to Know-how', () => {
    open(createInitialState(1, 'x'));
    expect(screen.getAllByTestId(/^product-/)).toHaveLength(8);
    expect(row('salt').textContent).toContain('Salt works');
    expect(row('salt').textContent).toContain('Mezőség');
    // Vineyard belongs to a stage the village has not reached, so the panel hides it: the button shows the stage.
    fireEvent.click(within(row('wine')).getByRole('button', { name: /Know-how: Vineyard \(Village\)/ }));
    expect(requested).toMatchObject({ id: 'knowhow', about: 'stage-1' });
  });

  it('opens the skill itself once the village has reached its stage', () => {
    const s = createInitialState(1, 'x');
    s.progression.tier = 1;
    open(s);
    fireEvent.click(within(row('wine')).getByRole('button', { name: /Know-how: Vineyard/ }));
    expect(requested).toMatchObject({ id: 'knowhow', about: 'vineyard' });
  });

  it('shows the chain of a learned product with the state of each step', () => {
    const s = createFullVillage();
    s.progression.taken.push('bakery', 'mill');
    s.products.bread = 4;
    open(s);
    const bread = row('bread');
    expect(bread.textContent).toContain('4 in store');
    const steps = within(bread).getAllByRole('listitem').map((li) => li.textContent);
    expect(steps).toHaveLength(3);
    expect(steps[0]).toContain('grain');
    expect(steps[2]).toContain('bread');
    expect(steps[2]).toContain('Not built');
  });

  it('shows everything once all is learned, in words and pictures without emoji', () => {
    const s = createFullVillage();
    s.progression.taken.push(...Object.values(balance.products).flatMap((p) => ('learnedWith' in p ? [p.learnedWith] : [])), 'sheepfold', 'spinningHouse', 'cowshed', 'vineyard', 'orchard', 'mill');
    open(s);
    for (const card of screen.getAllByTestId(/^product-/)) expect(within(card).queryByRole('button', { name: /Know-how/ })).toBeNull();
    expect(screen.getByRole('tabpanel').textContent).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});
