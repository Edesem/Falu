// @vitest-environment jsdom
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

  it('keep a second tab up to date, so it never opens a village as it was', async () => {
    const idb = new IDBFactory();
    const { store } = await found('Fenyves', idb);
    const other = await openSaveStorage(idb, memoryStorage());
    store.dispatch({ type: 'renameVillage', name: 'Bükkös' });
    store.save();
    await vi.waitFor(() => expect(names(other)).toEqual(['Bükkös']));
    store.deleteSave(store.saves()[0].id);
    await vi.waitFor(() => expect(names(other)).toEqual([]));
  });

  it('drop the last-moment copy once the database has the save', async () => {
    const { store, storage, local } = await found('Fenyves', new IDBFactory());
    store.save();
    store.save(local); // as the page hides
    await storage.flush();
    await vi.waitFor(() => expect(local.items.size).toBe(0));
  });

  it('keep the last-moment copy while a newer write is still under way', async () => {
    const local = memoryStorage();
    const forget = vi.spyOn(local, 'removeItem');
    const storage = await openSaveStorage(new IDBFactory(), local);
    storage.setItem('k', 'older');
    storage.setItem('k', 'newer');
    await storage.flush();
    await vi.waitFor(() => expect(forget).toHaveBeenCalled());
    expect(forget).toHaveBeenCalledTimes(1); // by the newer write alone
  });

  it('are still shown when the old saves cannot be moved over', async () => {
    const idb = new IDBFactory();
    await found('Fenyves', idb);
    const blocked = {
      ...memoryStorage(),
      getItem: (): string => {
        throw new Error('blocked');
      },
    };
    expect(names(await openSaveStorage(idb, blocked))).toEqual(['Fenyves']);
  });
});
