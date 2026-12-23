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
  // The other tabs of the game hold their own copy in memory: each change is passed on to them.
  const tabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(DATABASE);
  if (tabs) tabs.onmessage = ({ data: [k, v] }: MessageEvent<[string, string | null]>) => void (v === null ? items.delete(k) : items.set(k, v));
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
      tabs?.postMessage([k, v]);
    },
    removeItem: (k) => {
      items.delete(k);
      write((s) => s.delete(k));
      tabs?.postMessage([k, null]);
    },
    keys: () => [...items.keys()],
    flush: async () => {
      await Promise.all(writing);
      return !failed;
    },
  };
}

/** Moves what `local` holds into the database, clearing nothing there until the database has it. */
async function takeIn(local: SaveStorage, database: FlushableStorage): Promise<void> {
  const taken: string[] = [];
  const source: SaveStorage = { ...local, removeItem: (k) => void taken.push(k) };
  adoptOldSaves(source, database);
  moveSaves(source, database);
  if (await database.flush()) for (const k of taken) local.removeItem(k);
}

/**
 * Opens the saves. What `local` (the browser's own storage) holds moves into the database: the single save of older
 * versions, and the copy written as a page hid, which the database may have had no time to take. Without a database
 * (some private windows), `local` is used as it is.
 */
export async function openSaveStorage(idb: IDBFactory | undefined = globalThis.indexedDB, local: SaveStorage = browserStorage): Promise<FlushableStorage> {
  let database: FlushableStorage;
  try {
    if (!idb) throw new Error('no database');
    database = await openDatabase(idb);
  } catch {
    return { ...local, flush: async () => true };
  }
  try {
    await takeIn(local, database);
  } catch {
    // What could not be moved stays in `local` for another time.
  }
  const forget = (k: string) => {
    try {
      local.removeItem(k);
    } catch {
      // Blocked storage holds no copy to remove.
    }
  };
  return {
    ...database,
    setItem: (k, v) => {
      database.setItem(k, v);
      // Once the database has it, a last-moment copy of it only takes up the browser storage's little room.
      // A newer value still on its way keeps the copy; its own write sees to it.
      void database.flush().then((ok) => ok && database.getItem(k) === v && forget(k));
    },
    // A deleted village must not come back from the last-moment copy.
    removeItem: (k) => {
      database.removeItem(k);
      forget(k);
    },
  };
}
