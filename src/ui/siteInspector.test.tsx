// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { markPlot, placeBuilding, plotHousePose } from '../sim/building';
import { GameStore } from '../sim/store';
import { createFullVillage } from '../sim/state';
import { WITH_LAKE } from '../sim/testing/lakeGame';
import { unlockAll } from '../sim/unlocks';
import { Inspector } from './Inspector';
import { UiProvider, useUi } from './uiState';
import { GameProvider } from './useGame';
import { buildSpot } from '../sim/slots';

afterEach(cleanup);

function Select({ id }: { id: number }) {
  const { select } = useUi();
  useEffect(() => select({ type: 'building', id }), [id, select]);
  return null;
}

function setup() {
  const s = createFullVillage(1, 'T', WITH_LAKE);
  unlockAll(s);
  Object.assign(s.resources, { wood: 1000, reed: 1000, clay: 1000 });
  for (const v of s.villagers) v.job = 'idle';
  expect(markPlot(s, 24.5, 14.5)).toBeNull();
  const pose = plotHousePose(s.plots[s.plots.length - 1], 'house');
  expect(placeBuilding(s, 'house', pose.x, pose.y, pose.rot)).toBeNull();
  const site = s.buildings[s.buildings.length - 1];
  const store = new GameStore(s);
  const view = () =>
    render(
      <GameProvider store={store}>
        <UiProvider>
          <Select id={site.id} />
          <Inspector />
        </UiProvider>
      </GameProvider>,
    );
  return { s, site, store, view };
}

describe('the inspector on a construction site', () => {
  it('shows a progress bar at 0 the moment the site is placed', () => {
    const { view } = setup();
    view();
    const bar = screen.getByRole('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe('0');
    expect(bar.getAttribute('aria-valuemin')).toBe('0');
    expect(bar.getAttribute('aria-valuemax')).toBe('100');
    expect((bar.firstElementChild as HTMLElement).style.width).toBe('0%');
  });

  it('fills the bar with the share built and names the stage', () => {
    const { site, view } = setup();
    site.progress = site.required * 0.75;
    view();
    const bar = screen.getByRole('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe('75');
    expect((bar.firstElementChild as HTMLElement).style.width).toBe('75%');
    expect(screen.getByText(/Whitewash/)).toBeTruthy();
    expect(screen.getByText(/75%/)).toBeTruthy();
  });

  it('says plainly that nobody is building it, and what to do', () => {
    const { view } = setup();
    view();
    expect(screen.getByText(/Nobody is building this yet/)).toBeTruthy();
  });

  it('says how many are on it once someone is', () => {
    const { s, site, view } = setup();
    const builder = s.villagers.find((v) => v.age >= 20)!;
    builder.job = 'builder';
    const [x, y] = buildSpot(s, site, 0); // camped beside it: no walk
    builder.camp = { x, y };
    view();
    expect(screen.getByText(/1 builder is on it/)).toBeTruthy();
  });

  it('says they are on the way until they have walked there', () => {
    const { s, site, view } = setup();
    const builder = s.villagers.find((v) => v.age >= 20)!;
    builder.job = 'builder';
    builder.camp = { x: site.x + 60, y: site.y };
    view();
    expect(screen.getByText(/1 builder is on the way/)).toBeTruthy();
  });

  it('shows no progress bar for a finished building', () => {
    const { site, view } = setup();
    site.progress = site.required;
    site.done = true;
    view();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Upgrades' })).toBeTruthy();
  });
});
