import type { BushLibrary, TreeLibrary } from './ezTreeLibrary';
import { setBushLibrary } from './bushes';
import { setPlantedTreeLibrary } from './plantedTrees';
import type { buildTrees } from './nature';

type Trees = ReturnType<typeof buildTrees>;

/**
 * Swaps the realistic tree models in once they load: the forest upgrades, planted trees get the models, and the
 * view redraws. If they fail to load, the toy trees show instead. Returns a function the view calls when it closes,
 * after which a late load or failure changes nothing.
 */
export function startEzTrees(load: Promise<TreeLibrary>, trees: Pick<Trees, 'upgrade' | 'showToyTrees'>, refresh: () => void): () => void {
  let closed = false;
  load.then(
    (lib) => {
      if (closed) return;
      trees.upgrade(lib);
      setPlantedTreeLibrary(lib);
      refresh();
    },
    (err) => {
      console.warn('EZ-Tree models did not load; drawing the simple trees.', err);
      if (!closed) trees.showToyTrees();
    },
  );
  return () => {
    closed = true;
  };
}

/** Hands the EZ-Tree bush models to the bushes once they load and redraws; the toy bushes stay if they fail. */
export function startEzBushes(load: Promise<BushLibrary>, gameSeed: number, refresh: () => void): () => void {
  let closed = false;
  load.then(
    (lib) => {
      if (closed) return;
      setBushLibrary(lib, gameSeed);
      refresh();
    },
    (err) => console.warn('EZ-Tree bushes did not load; keeping the simple bushes.', err),
  );
  return () => {
    closed = true;
  };
}
