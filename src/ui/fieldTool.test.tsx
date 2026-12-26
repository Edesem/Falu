// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { applyCommand } from '../sim/commands';
import type { Pt } from '../sim/geom';
import { finishSite } from '../sim/orders';
import { GameStore } from '../sim/store';
import { bareWorld } from '../sim/testing/testPose';
import { touchesFor } from '../view/cameraPan';
import { fieldTool } from '../view/fieldDraft';
import { BuildMenu } from './BuildMenu';
import { Dock } from './Dock';
import { FieldBar } from './FieldBar';
import { Inspector } from './Inspector';
import { UiProvider, useUi, type Tool } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

let tool: Tool | null = null;
function Setup({ start, selected }: { start?: Tool; selected?: number }) {
  const ui = useUi();
  const { setTool, select } = ui;
  tool = ui.tool;
  useEffect(() => {
    if (start) setTool(start);
    if (selected !== undefined) select({ type: 'building', id: selected });
  }, [start, selected, setTool, select]);
  return null;
}

function village() {
  const s = bareWorld();
  s.resources.wood = 1000;
  return s;
}

function sown() {
  const s = village();
  expect(applyCommand(s, { type: 'drawField', points: [[10, 10], [14, 10], [14, 13], [10, 13]] })).toBeNull();
  finishSite(s, s.buildings[0].id, () => [0, 0]);
  return s;
}

function show(s: ReturnType<typeof village>, ui: React.ReactNode, setup: Parameters<typeof Setup>[0] = {}) {
  const store = new GameStore(s);
  render(
    <GameProvider store={store}>
      <UiProvider>
        <Setup {...setup} />
        {ui}
      </UiProvider>
    </GameProvider>,
  );
  return store;
}

const square: Pt[] = [[10, 10], [13, 10], [13, 13], [10, 13]];

describe('the field card in the Build menu', () => {
  it('takes up the drawing tool', () => {
    show(village(), <BuildMenu />);
    fireEvent.click(screen.getByRole('tab', { name: 'Jobs' }));
    fireEvent.click(screen.getByRole('button', { name: /^Field/ }));
    expect(tool).toEqual(fieldTool());
  });
});

describe('the bar while drawing a field', () => {
  it('says what the drawing makes and finishes it, keeping the tool in hand', () => {
    const store = show(village(), <FieldBar />, { start: { ...fieldTool(), points: square } });
    expect(screen.getByRole('status').textContent).toContain('225 m² · 2 farmers · 30 wood');
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    expect(store.state.buildings.filter((b) => b.kind === 'field')).toHaveLength(1);
    expect(tool).toEqual(fieldTool());
  });

  it('takes a corner back, changes to cutting, and puts the tool away', () => {
    show(village(), <FieldBar />, { start: { ...fieldTool(), points: square } });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(tool).toMatchObject({ points: square.slice(0, 3) });
    fireEvent.click(screen.getByRole('button', { name: 'Cut away' }));
    expect(tool).toEqual(fieldTool('cut'));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(tool).toBeNull();
  });

  it('can finish its corners whatever the pointer last pointed at', () => {
    // The next corner under the pointer would make the edges cross.
    const hover: Pt[] = [...square, [14, 11]];
    const store = show(village(), <FieldBar />, { start: { ...fieldTool(), points: square, hover } });
    const finish = screen.getByRole('button', { name: 'Finish' }) as HTMLButtonElement;
    expect(finish.disabled).toBe(false);
    fireEvent.click(finish);
    expect(store.state.buildings.filter((b) => b.kind === 'field')).toHaveLength(1);
  });

  it('cannot finish what cannot be done', () => {
    show(village(), <FieldBar />, { start: fieldTool() });
    expect((screen.getByRole('button', { name: 'Finish' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('the card of a field', () => {
  it('shows its size and farmers, and no moving or turning', () => {
    const s = sown();
    show(s, <Inspector />, { selected: s.buildings[0].id });
    expect(screen.getByText(/300 m²/)).toBeTruthy();
    expect(screen.getByText(/0 of 3 farmers/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Move|Turn/ })).toBeNull();
  });

  it('extends and cuts with the tool', () => {
    const s = sown();
    show(s, <Inspector />, { selected: s.buildings[0].id });
    fireEvent.click(screen.getByRole('button', { name: 'Extend' }));
    expect(tool).toEqual(fieldTool('add'));
  });

  it('asks before removing the field', () => {
    const s = sown();
    const store = show(s, <Inspector />, { selected: s.buildings[0].id });
    fireEvent.click(screen.getByRole('button', { name: 'Remove field' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(store.state.buildings).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Remove field' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove for good' }));
    expect(store.state.buildings).toHaveLength(0);
  });
});

describe('Esc while drawing with the Build menu open', () => {
  it('leaves the menu and the tool alone when the drawing has taken the key', () => {
    show(village(), <Dock />);
    fireEvent.keyDown(window, { key: '1' });
    fireEvent.click(screen.getByRole('tab', { name: 'Jobs' }));
    fireEvent.click(screen.getByRole('button', { name: /^Field/ }));
    const take = (e: KeyboardEvent) => e.preventDefault();
    window.addEventListener('keydown', take, { capture: true });
    fireEvent.keyDown(window, { key: 'Escape' });
    window.removeEventListener('keydown', take, { capture: true });
    expect(tool).toEqual(fieldTool());
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(tool).toBeNull();
  });
});

describe('fingers while drawing a field', () => {
  it('one draws and two move the map', () => {
    expect(touchesFor('field').ONE).toBeNull();
    expect(touchesFor('field').TWO).toBe(touchesFor('path').TWO);
  });
});

describe.each([
  ['vineyard', 'Vineyard', '2 vintners'],
  ['orchard', 'Orchard', '2 fruit growers'],
  ['reedBed', 'Reed bed', '5 reed cutters'],
] as const)('drawing a %s', (kind, label, places) => {
  // Beside the lake, for the reeds.
  const ring: Pt[] = [[7, 2], [10, 2], [10, 5], [7, 5]];
  const rich = () => {
    const s = village();
    s.resources.reed = 1000;
    return s;
  };
  const made = () => {
    const s = rich();
    expect(applyCommand(s, { type: 'drawField', kind, points: ring })).toBeNull();
    finishSite(s, s.buildings[0].id, () => [0, 0]);
    return s;
  };

  it('takes up the drawing tool from the Build menu', () => {
    show(rich(), <BuildMenu />);
    fireEvent.click(screen.getByRole('tab', { name: 'Jobs' }));
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${label}`) }));
    expect(tool).toEqual(fieldTool('add', kind));
  });

  it('says what the drawing makes and builds it', () => {
    const store = show(rich(), <FieldBar />, { start: { ...fieldTool('add', kind), points: ring } });
    expect(screen.getByRole('status').textContent).toContain(`225 m² · ${places}`);
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    expect(store.state.buildings.map((b) => b.kind)).toEqual([kind]);
    expect(tool).toEqual(fieldTool('add', kind));
  });

  it('cuts its own kind', () => {
    const s = made();
    show(s, <FieldBar />, { start: { ...fieldTool('cut', kind), points: ring } });
    expect(screen.getByRole('status').textContent).toContain('Removes 225 m²');
  });

  it('has a card to extend, cut or remove it, not to move or turn it', () => {
    const s = made();
    const store = show(s, <Inspector />, { selected: s.buildings[0].id });
    expect(screen.getByText(/225 m²/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Move|Turn/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: `Remove ${label.toLowerCase()}` }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove for good' }));
    expect(store.state.buildings).toHaveLength(0);
  });

  it('is extended with its own tool', () => {
    const s = made();
    show(s, <Inspector />, { selected: s.buildings[0].id });
    fireEvent.click(screen.getByRole('button', { name: 'Extend' }));
    expect(tool).toEqual(fieldTool('add', kind));
  });
});
