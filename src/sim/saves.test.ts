import { describe, expect, it } from 'vitest';
import { adoptOldSaves, listSaves, moveSaves } from './saves';
import { serialize } from './save';
import { createInitialState } from './state';
import { GameStore } from './store';
import { memoryStorage } from './testing/memoryStorage';

/** A store on its own storage with one saved village for each name, founded in that order. */
function villages(...names: string[]) {
  const storage = memoryStorage();
  const store = new GameStore(undefined, storage);
  names.forEach((name, i) => {
    store.newGame(name, i + 1);
    store.save();
  });
  return { store, storage };
}

describe('several saves', () => {
  it('keeps one save for each new village, named after it, newest first', () => {
    const { store } = villages('Fenyves', 'Almás');
    expect(store.saves().map((s) => s.name)).toEqual(['Almás', 'Fenyves']);
    expect(store.saves()[0]).toMatchObject({ day: 0, location: store.state.location, people: store.state.villagers.length });
  });

  it('keeps two villages of the same name apart', () => {
    expect(villages('Újfalu', 'Újfalu').store.saves()).toHaveLength(2);
  });

  it('loads the village asked for, and saving it again makes it the latest without adding one', () => {
    const { store } = villages('Fenyves', 'Almás');
    const fenyves = store.saves()[1];
    expect(store.load(undefined, 'auto', fenyves.id)).toBe(true);
    expect(store.state.villageName).toBe('Fenyves');
    store.save();
    expect(store.saves().map((s) => s.name)).toEqual(['Fenyves', 'Almás']);
  });

  it('loads the latest village when none is named', () => {
    const { storage } = villages('Fenyves', 'Almás');
    const next = new GameStore(undefined, storage);
    expect(next.load()).toBe(true);
    expect(next.state.villageName).toBe('Almás');
  });

  it('shows a village under its new name once it is renamed and saved', () => {
    const { store } = villages('Fenyves');
    store.dispatch({ type: 'renameVillage', name: 'Bükkös' });
    store.save();
    expect(store.saves().map((s) => s.name)).toEqual(['Bükkös']);
  });

  it('gives each village its own manual checkpoint', () => {
    const { store } = villages('Fenyves');
    store.save(undefined, 'manual');
    store.newGame('Almás', 2);
    expect(store.hasSave(undefined, 'manual')).toBe(false);
    store.load(undefined, 'auto', store.saves()[0].id);
    expect(store.hasSave(undefined, 'manual')).toBe(true);
    expect(store.load(undefined, 'manual')).toBe(true);
    expect(store.state.villageName).toBe('Fenyves');
  });

  it('lists a village that has only been saved by hand', () => {
    const storage = memoryStorage();
    const store = new GameStore(undefined, storage);
    store.save(undefined, 'manual');
    expect(store.saves()).toHaveLength(1);
  });

  it('deletes a village with its checkpoint and leaves the others', () => {
    const { store, storage } = villages('Fenyves', 'Almás');
    store.save(undefined, 'manual');
    store.deleteSave(store.saves()[0].id);
    expect(store.saves().map((s) => s.name)).toEqual(['Fenyves']);
    expect([...storage.items.keys()]).toHaveLength(2); // Fenyves and its entry in the list
  });

  it('lists nothing when storage cannot be read', () => {
    const broken = { ...memoryStorage(), keys: (): string[] => { throw new Error('private'); } };
    expect(listSaves(broken)).toEqual([]);
  });
});

describe('the single save of older versions', () => {
  const old = (name: string, seed: number) => serialize(createInitialState(seed, name));

  it('becomes a village in the list, and the old entry is cleared', () => {
    const storage = memoryStorage();
    storage.setItem('falu-save', old('Fenyves', 1));
    const store = new GameStore(undefined, storage);
    expect(store.saves().map((s) => s.name)).toEqual(['Fenyves']);
    expect(storage.getItem('falu-save')).toBeNull();
    expect(store.load()).toBe(true);
    expect(store.state.villageName).toBe('Fenyves');
  });

  it('keeps its checkpoint with it', () => {
    const storage = memoryStorage();
    storage.setItem('falu-save', old('Fenyves', 1));
    storage.setItem('falu-save-manual', old('Fenyves', 1));
    const store = new GameStore(undefined, storage);
    expect(store.saves()).toHaveLength(1);
    store.load();
    expect(store.hasSave(undefined, 'manual')).toBe(true);
  });

  it('lists a checkpoint of another village as a village of its own, behind the autosave', () => {
    const storage = memoryStorage();
    storage.setItem('falu-save', old('Fenyves', 1));
    storage.setItem('falu-save-manual', old('Almás', 2));
    expect(new GameStore(undefined, storage).saves().map((s) => s.name)).toEqual(['Fenyves', 'Almás']);
  });

  it('stays listed when it cannot be read, and says so on loading', () => {
    const storage = memoryStorage();
    storage.setItem('falu-save', 'not a save');
    adoptOldSaves(storage);
    expect(listSaves(storage)).toHaveLength(1);
    expect(() => new GameStore(undefined, storage).load()).toThrow();
  });
});

describe('moving saves from one storage to another', () => {
  it('takes over what is newer and leaves the rest, emptying the source', () => {
    const { store, storage: to } = villages('Fenyves');
    const from = memoryStorage();
    store.save(from); // newer than what `to` holds
    store.newGame('Almás', 2);
    store.save(from);
    store.dispatch({ type: 'renameVillage', name: 'Bükkös' });
    store.save(to); // newer than what `from` holds
    moveSaves(from, to);
    expect(listSaves(to).map((s) => s.name)).toEqual(['Bükkös', 'Fenyves']);
    expect(from.items.size).toBe(0);
  });
});
