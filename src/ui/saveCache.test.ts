// @vitest-environment jsdom
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it } from 'vitest';
import { listSaves } from '../sim/saves';
import { GameStore } from '../sim/store';
import { memoryStorage } from '../sim/testing/memoryStorage';
import { openSaveStorage } from './saveCache';

afterEach(() => localStorage.clear());

const names = (s: Parameters<typeof listSaves>[0]) => listSaves(s).map((x) => x.name);

async function found(name: string, idb: IDBFactory, local = memoryStorage()) {
  const storage = await openSaveStorage(idb, local);
  const store = new GameStore(undefined, storage);
  store.newGame(name, 1);
  store.save();
  await storage.flush();
  return { store, storage, local };
}

describe('saves in the browser database', () => {
  it('are there the next time the game opens', async () => {
    const idb = new IDBFactory();
    await found('Fenyves', idb);
    await found('Almás', idb);
    expect(names(await openSaveStorage(idb, memoryStorage()))).toEqual(['Almás', 'Fenyves']);
  });

  it('stay deleted', async () => {
    const idb = new IDBFactory();
    const { store, storage, local } = await found('Fenyves', idb);
    store.save(local); // the copy written as the page hides
    store.deleteSave(store.saves()[0].id);
    await storage.flush();
    expect(names(await openSaveStorage(idb, local))).toEqual([]);
  });

  it("take in the browser storage's saves, old and last-moment ones, and empty it", async () => {
    const idb = new IDBFactory();
    const { store, local } = await found('Fenyves', idb);
    store.dispatch({ type: 'renameVillage', name: 'Bükkös' });
    store.save(local); // written as the page hid, too late for the database
    local.setItem('falu-save', 'from the version with one save');
    const next = await openSaveStorage(idb, local);
    expect(names(next).sort()).toEqual(['Bükkös', 'Unreadable save']);
    expect(local.items.size).toBe(0);
  });

  it('fall back to the browser storage when there is no database', async () => {
    const local = memoryStorage();
    const idb = { open: () => { throw new Error('private'); } } as unknown as IDBFactory;
    const storage = await openSaveStorage(idb, local);
    storage.setItem('k', 'v');
    expect(local.getItem('k')).toBe('v');
  });
});
