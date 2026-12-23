import { adoptOldSaves, browserStorage, moveSaves, type SaveStorage } from '../sim/saves';

/**
 * Where saves live: the browser's database (IndexedDB), which holds any number of villages, where `localStorage`
 * holds only a few megabytes. The database answers later and the game saves at once, so it is read whole into memory
 * when the game opens, and every change is made there first and written behind.
 */
export interface FlushableStorage extends SaveStorage {
  /** Waits for the writes under way; false if any has failed. */
  flush(): Promise<boolean>;
}

const DATABASE = 'falu';
const STORE = 'saves';

const done = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

async function openDatabase(idb: IDBFactory): Promise<FlushableStorage> {
  const opening = idb.open(DATABASE, 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
  const db = await done(opening);
  const reading = db.transaction(STORE).objectStore(STORE);
  const [keys, values] = await Promise.all([done(reading.getAllKeys()), done(reading.getAll())]);
  const items = new Map(keys.map((k, i) => [String(k), String(values[i])]));
  const writing = new Set<Promise<void>>();
  let failed = false;
  // Each change is its own transaction, begun at once (they run in the order begun): a closing page waits for none.
  const write = (change: (store: IDBObjectStore) => void) => {
    const transaction = db.transaction(STORE, 'readwrite');
    change(transaction.objectStore(STORE));
    const written: Promise<void> = new Promise<void>((resolve) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => {
        failed = true;
        resolve();
      };
    }).then(() => void writing.delete(written));
    writing.add(written);
  };
  return {
    getItem: (k) => items.get(k) ?? null,
    setItem: (k, v) => {
      items.set(k, v);
      write((s) => s.put(v, k));
    },
    removeItem: (k) => {
      items.delete(k);
      write((s) => s.delete(k));
    },
    keys: () => [...items.keys()],
    flush: async () => {
      await Promise.all(writing);
      return !failed;
    },
  };
}

/**
 * Opens the saves. What `local` (the browser's own storage) holds moves into the database: the single save of older
 * versions, and the copy written as a page hid, which the database may have had no time to take. Without a database
 * (some private windows), `local` is used as it is.
 */
export async function openSaveStorage(idb: IDBFactory | undefined = globalThis.indexedDB, local: SaveStorage = browserStorage): Promise<FlushableStorage> {
  try {
    if (!idb) throw new Error('no database');
    const database = await openDatabase(idb);
    const taken: string[] = [];
    // Nothing is cleared from `local` until the database has it.
    const source: SaveStorage = { ...local, removeItem: (k) => void taken.push(k) };
    adoptOldSaves(source, database);
    moveSaves(source, database);
    if (await database.flush()) for (const k of taken) local.removeItem(k);
    return {
      ...database,
      // A deleted village must not come back from the last-moment copy.
      removeItem: (k) => {
        database.removeItem(k);
        local.removeItem(k);
      },
    };
  } catch {
    return { ...local, flush: async () => true };
  }
}
