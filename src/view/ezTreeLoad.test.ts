// @vitest-environment jsdom
import { startEzBushes, startEzTrees } from './ezTreeLoad';
import { plantedKey, setPlantedTreeLibrary } from './plantedTrees';
import { generateMap } from '../sim/map';
import { bushKey, setBushLibrary } from './bushes';
import type { BushLibrary, TreeLibrary } from './ezTreeLibrary';

const planted = { id: 1, kind: 'tree' as const, x: 1, y: 1, amount: 1, plantedOn: 0 };
const map = generateMap(5);
const bush = { id: 1, kind: 'bush' as const, x: 1, y: 1, amount: 1 };
const flush = () => new Promise((r) => setTimeout(r, 0));
const fakeTrees = () => ({ upgrade: vi.fn(), showToyTrees: vi.fn() });

afterEach(() => {
  setPlantedTreeLibrary(null);
  setBushLibrary(null, 1);
  vi.restoreAllMocks();
});

describe('startEzTrees', () => {
  it('upgrades the forest, hands the models to planted trees and redraws once they load', async () => {
    const lib = { spruce: {}, oak: {} } as TreeLibrary;
    const trees = fakeTrees();
    const refresh = vi.fn();
    startEzTrees(Promise.resolve(lib), trees, refresh);
    await flush();
    expect(trees.upgrade).toHaveBeenCalledWith(lib);
    expect(plantedKey(0, planted, map)).toMatch(/\|ez$/);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the view closed before the models arrived', async () => {
    const trees = fakeTrees();
    const refresh = vi.fn();
    const close = startEzTrees(Promise.resolve({ spruce: {}, oak: {} } as TreeLibrary), trees, refresh);
    close();
    await flush();
    expect(trees.upgrade).not.toHaveBeenCalled();
    expect(plantedKey(0, planted, map)).not.toMatch(/\|ez$/);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('falls back to the toy trees when the models fail to load, unless the view has closed', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const trees = fakeTrees();
    startEzTrees(Promise.reject(new Error('offline')), trees, vi.fn());
    await flush();
    expect(trees.showToyTrees).toHaveBeenCalledTimes(1);
    const closed = fakeTrees();
    startEzTrees(Promise.reject(new Error('offline')), closed, vi.fn())();
    await flush();
    expect(closed.showToyTrees).not.toHaveBeenCalled();
  });
});

describe('startEzBushes', () => {
  it('hands the bush models over and redraws, unless the view closed first', async () => {
    const lib = [] as BushLibrary;
    const refresh = vi.fn();
    startEzBushes(Promise.resolve(lib), 7, vi.fn())();
    await flush();
    expect(bushKey(0, bush)).not.toMatch(/\|ez\|/);
    startEzBushes(Promise.resolve(lib), 7, refresh);
    await flush();
    expect(bushKey(0, bush)).toMatch(/\|ez\|/);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
