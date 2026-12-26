// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { addBridge, planBridge } from '../sim/bridges';
import type { Stream } from '../sim/map';
import { GameStore } from '../sim/store';
import { finishedBridge } from '../sim/testing/bridge';
import { bareWorld } from '../sim/testing/testPose';
import { BuildMenu } from './BuildMenu';
import { Inspector } from './Inspector';
import { MoveBar } from './MoveBar';
import { stagesOnTap } from './placing';
import { UiProvider, useUi, type Selection, type Tool } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

function world() {
  const s = bareWorld();
  const points = Array.from({ length: 81 }, (_, i): [number, number] => [40, i / 2]);
  const river: Stream = { kind: 'river', points, widths: points.map(() => 5), levels: points.map((_, i) => -0.2 - i * 0.001) };
  s.map.streams = [river];
  Object.assign(s.resources, { wood: 2000, stone: 2000 });
  return s;
}

function Hold({ tool, selection }: { tool?: Tool; selection?: Selection }) {
  const { setTool, select } = useUi();
  useEffect(() => {
    if (tool) setTool(tool);
    if (selection) select(selection);
  }, [tool, setTool, selection, select]);
  return null;
}
function ToolProbe() {
  return <output data-testid="tool">{JSON.stringify(useUi().tool)}</output>;
}
function show(store: GameStore, hold: { tool?: Tool; selection?: Selection }) {
  render(
    <GameProvider store={store}>
      <UiProvider>
        <Hold {...hold} />
        <MoveBar />
        <Inspector />
        <BuildMenu />
        <ToolProbe />
      </UiProvider>
    </GameProvider>,
  );
}
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('setting out a bridge', () => {
  const tool: Tool = { type: 'building', kind: 'bridge', rot: 0, at: { x: 40, y: 20 } };

  it('stands first for a mouse too, so its size can be chosen before it is paid for', () => {
    expect(stagesOnTap({ type: 'building', kind: 'bridge', rot: 0 }, 'mouse')).toBe(true);
  });

  it('is made wider and longer, says its size and price, and is built like that', () => {
    const store = new GameStore(world());
    show(store, { tool });
    const text = () => document.querySelector('.move-bar span')!.textContent!;
    expect(text()).toMatch(/m long.*7 m wide.*wood.*stone/);
    const before = text();
    press('Wider');
    press('Longer');
    expect(text()).toMatch(/9 m wide/);
    expect(text()).not.toBe(before);
    press('Place');
    const [b] = store.state.buildings.filter((o) => o.kind === 'bridge');
    expect(b.h).toBeCloseTo(1.8);
    expect(b.w).toBeCloseTo(planBridge(world(), 40, 20, 0, { width: 1.8 }).box.w + 0.5);
    expect(b.done).toBe(false);
    expect(screen.getByTestId('tool').textContent).toBe('null');
  });

  it('stops at the narrowest and the shortest', () => {
    const store = new GameStore(world());
    show(store, { tool });
    expect(screen.getByRole('button', { name: 'Shorter' })).toHaveProperty('disabled', true);
    press('Narrower');
    expect(screen.getByRole('button', { name: 'Narrower' })).toHaveProperty('disabled', true);
  });

  it('cannot be placed without the materials, and says so', () => {
    const store = new GameStore(world());
    store.state.resources.stone = 0;
    show(store, { tool });
    expect(document.querySelector('.move-bar')!.textContent).toMatch(/Not enough materials/);
    expect(screen.getByRole('button', { name: 'Place' })).toHaveProperty('disabled', true);
  });
});

describe('the bridge in the Build menu', () => {
  it('is there to pick from the start, priced by its size', () => {
    show(new GameStore(world()), { tool: { type: 'building', kind: 'bridge', rot: 0 } });
    fireEvent.click(screen.getByRole('tab', { name: 'Land' }));
    const card = screen.getByTestId('build-bridge');
    expect(card.textContent).toMatch(/wood.*stone.*by size/);
    expect(document.querySelector('.hint')!.textContent).toMatch(/river/);
  });
});

describe('the card of a bridge', () => {
  it('widens and lengthens a standing bridge for the difference in price, and has no turning or moving', () => {
    const s = world();
    const b = finishedBridge(s, 40, 20);
    const { w, h } = b;
    const wood = s.resources.wood;
    show(new GameStore(s), { selection: { type: 'building', id: b.id } });
    expect(screen.queryByRole('button', { name: 'Turn right' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Move/ })).toBeNull();
    press(/^Wider \(.*wood/);
    press(/^Longer \(.*wood/);
    expect(b.h).toBeCloseTo(h + 0.4);
    expect(b.w).toBeCloseTo(w + 0.5);
    expect(s.resources.wood).toBeLessThan(wood);
    press(/^Narrower \(.*back/);
    expect(b.h).toBeCloseTo(h);
  });

  it('takes a bridge down', () => {
    const s = world();
    const b = finishedBridge(s, 40, 20);
    const store = new GameStore(s);
    show(store, { selection: { type: 'building', id: b.id } });
    press('Remove');
    expect(store.state.buildings).not.toContain(b);
  });

  it('can be sized while it is still being built, but only cancelled with the Remove tool', () => {
    const s = world();
    const b = addBridge(s, planBridge(s, 40, 20, 0).box);
    const { h } = b;
    show(new GameStore(s), { selection: { type: 'building', id: b.id } });
    press(/^Wider/);
    expect(b.h).toBeGreaterThan(h);
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
  });
});
