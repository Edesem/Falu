// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import balance from '../sim/balance.json';
import { fullName } from '../sim/names';
import { createFullVillage } from '../sim/state';
import { GameStore } from '../sim/store';
import { Dock } from './Dock';
import { Notice } from './Notice';
import { UiProvider, useUi } from './uiState';
import { GameProvider } from './useGame';
import { villagerDrag } from './villagerDrag';
import { VillagerDragLayer } from './VillagerDragLayer';

let ui: ReturnType<typeof useUi>;
function Probe() {
  ui = useUi();
  return null;
}

/** What the pointer is over: jsdom lays nothing out, so each test says. */
let under: Element | null = null;
beforeAll(() => {
  document.elementFromPoint = () => under;
});
beforeEach(() => {
  under = null;
});
afterEach(() => {
  villagerDrag.reset();
  villagerDrag.map = null;
  cleanup();
});

function show() {
  const store = new GameStore(createFullVillage());
  for (const v of store.state.villagers) v.job = 'idle';
  render(
    <GameProvider store={store}>
      <UiProvider>
        <Probe />
        <Notice />
        <Dock />
        <VillagerDragLayer />
      </UiProvider>
    </GameProvider>,
  );
  const v = store.state.villagers.find((x) => x.age >= balance.work.minWorkingAge && x.age < 60)!;
  return { store, v, name: fullName(store.state, v) };
}

const panel = (label: string) => screen.getByRole('button', { name: new RegExp(`^${label}`) });
function openFamilies(store: GameStore, familyId: number) {
  fireEvent.click(panel('Families'));
  const surname = store.state.families.find((f) => f.id === familyId)!.surname;
  fireEvent.click(screen.getByText(surname, { selector: '.family-row b' }).closest('button')!);
}
const member = (name: string) => within(document.querySelector<HTMLElement>('.roster')!).getByRole('button', { name: new RegExp(`^${name}`) });
const grip = (name: string) => member(name).parentElement!.querySelector<HTMLElement>('.drag-grip')!;
const jobRow = (job: string) => document.querySelector(`[data-drop-job="${job}"]`)!;

const press = (el: Element, pointerType = 'mouse', pointerId = 1) => fireEvent.pointerDown(el, { pointerId, pointerType, button: 0, clientX: 10, clientY: 10 });
const move = (over: Element | null, pointerId = 1) => {
  under = over;
  fireEvent.pointerMove(window, { pointerId, buttons: 1, clientX: 200, clientY: 200 });
};
const release = (pointerId = 1) => fireEvent.pointerUp(window, { pointerId, clientX: 200, clientY: 200 });

/** Picks the villager up off the roster and carries them over the Jobs button, which opens the board. */
function carryToBoard(name: string, pointerType = 'mouse') {
  press(pointerType === 'touch' ? grip(name) : member(name), pointerType);
  move(panel('Jobs'));
}

describe('dragging a villager from the roster', () => {
  it('opens the job board when held over its button, and gives the job of the row they are dropped on', () => {
    const { store, v, name } = show();
    openFamilies(store, v.familyId);
    carryToBoard(name);
    expect(jobRow('farmer')).toBeTruthy();
    move(jobRow('farmer'));
    expect(screen.getByTestId('drag-chip').textContent).toBe(`${name} to Farmer`);
    release();
    expect(v.job).toBe('farmer');
    expect(screen.queryByTestId('drag-chip')).toBeNull();
  });

  it('works with a finger, by the grip beside the name', () => {
    const { store, v, name } = show();
    openFamilies(store, v.familyId);
    carryToBoard(name, 'touch');
    move(jobRow('farmer'));
    release();
    expect(v.job).toBe('farmer');
  });

  it('leaves a finger on the name itself to scroll the list', () => {
    const { store, v, name } = show();
    openFamilies(store, v.familyId);
    press(member(name), 'touch');
    move(panel('Jobs'));
    expect(screen.queryByTestId('drag-chip')).toBeNull();
  });

  it('puts them on the building they are dropped on in the village', () => {
    const { store, v, name } = show();
    openFamilies(store, v.familyId);
    const field = store.state.buildings.find((b) => b.kind === 'field' && b.done)!;
    const canvas = document.body.appendChild(document.createElement('canvas'));
    villagerDrag.map = { element: canvas, buildingAt: () => field.id };
    press(member(name));
    move(canvas);
    expect(screen.getByTestId('drag-chip').textContent).toBe(`${name} to Field`);
    release();
    canvas.remove();
    expect(v.job).toBe('farmer');
    expect(screen.getByText(`New job for ${name}: Farmer`)).toBeTruthy();
  });

  it('says why a building will not have them', () => {
    const { store, v, name } = show();
    openFamilies(store, v.familyId);
    const house = store.state.buildings.find((b) => b.kind === 'house' && b.done)!;
    const canvas = document.body.appendChild(document.createElement('canvas'));
    villagerDrag.map = { element: canvas, buildingAt: () => house.id };
    press(member(name));
    move(canvas);
    release();
    canvas.remove();
    expect(screen.getByText('Nobody works there')).toBeTruthy();
  });

  it('does nothing when let go anywhere else', () => {
    const { store, v, name } = show();
    openFamilies(store, v.familyId);
    press(member(name));
    move(document.body);
    release();
    expect(v.job).toBe('idle');
    expect(screen.queryByTestId('drag-chip')).toBeNull();
  });

  it.each([
    ['Escape', () => fireEvent.keyDown(window, { key: 'Escape' })],
    ['a cancelled pointer', () => fireEvent.pointerCancel(window, { pointerId: 1 })],
    ['a second finger', () => fireEvent.pointerDown(document.body, { pointerId: 2, pointerType: 'touch' })],
  ])('is given up on %s', (_, interrupt) => {
    const { store, v, name } = show();
    openFamilies(store, v.familyId);
    carryToBoard(name);
    move(jobRow('farmer'));
    act(() => void interrupt());
    release();
    expect(v.job).toBe('idle');
    expect(screen.queryByTestId('drag-chip')).toBeNull();
    expect(jobRow('farmer')).toBeTruthy(); // Escape ends the drag, not the panel under it
  });

  it('still follows them on a plain click, but not after a drag', () => {
    const { store, v, name } = show();
    openFamilies(store, v.familyId);
    press(member(name));
    release();
    fireEvent.click(member(name));
    expect(ui.follow?.id).toBe(v.id);
    fireEvent.click(member(name));
    // Carried off and brought back: the browser still reports a click on the row they started from.
    press(member(name));
    move(document.body);
    release();
    fireEvent.click(member(name));
    expect(ui.follow).toBeNull();
  });

  it('counts the left button let go while another is held as the release', () => {
    const { store, v, name } = show();
    openFamilies(store, v.familyId);
    carryToBoard(name);
    under = jobRow('farmer');
    // A chorded release comes as a move with the left button no longer among those down.
    fireEvent.pointerMove(window, { pointerId: 1, buttons: 2, clientX: 200, clientY: 200 });
    expect(v.job).toBe('farmer');
    expect(screen.queryByTestId('drag-chip')).toBeNull();
  });

  it('does not count a click when the button comes up after Escape', async () => {
    const { store, v, name } = show();
    openFamilies(store, v.familyId);
    press(member(name));
    move(document.body);
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }));
    await act(() => new Promise((done) => setTimeout(done, 5))); // the button is still down a while
    release();
    fireEvent.click(member(name));
    expect(ui.follow).toBeNull();
  });

  it('says so when they work there already', () => {
    const { store, v, name } = show();
    openFamilies(store, v.familyId);
    const field = store.state.buildings.find((b) => b.kind === 'field' && b.done)!;
    v.job = 'farmer';
    const canvas = document.body.appendChild(document.createElement('canvas'));
    villagerDrag.map = { element: canvas, buildingAt: () => field.id };
    press(member(name));
    move(canvas);
    release();
    canvas.remove();
    expect(screen.getByText(`${name} already works there`)).toBeTruthy();
  });

  it('keeps the names of those who cannot be dragged in line with the rest', () => {
    const { store, v, name } = show();
    v.age = 3;
    openFamilies(store, v.familyId);
    expect(member(name).parentElement!.querySelector('.drag-spacer')).toBeTruthy();
  });

  it('gives a child nothing to drag by', () => {
    const { store, v, name } = show();
    v.age = 3;
    openFamilies(store, v.familyId);
    expect(grip(name)).toBeNull();
    press(member(name));
    move(panel('Jobs'));
    expect(screen.queryByTestId('drag-chip')).toBeNull();
  });
});
