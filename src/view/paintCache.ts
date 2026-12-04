/** Small helpers that let the ground painter reuse work between repaints. Pure, so they are unit tested without a canvas. */

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** One reusable Float32Array: the same buffer comes back while the size stays the same. Its contents are left as they were. */
export function createScratch(): { get(size: number): Float32Array } {
  let buf = new Float32Array(0);
  return {
    get(size) {
      if (buf.length !== size) buf = new Float32Array(size);
      return buf;
    },
  };
}

/** Sets the pixels of a `width`-wide buffer inside `rect` (clamped to the buffer) to `value`. */
export function fillRect(buf: Float32Array, width: number, rect: Rect, value: number): void {
  const height = Math.floor(buf.length / width);
  const x0 = Math.max(0, rect.x0);
  const x1 = Math.min(width, rect.x1);
  for (let y = Math.max(0, rect.y0); y < Math.min(height, rect.y1); y++) buf.fill(value, y * width + x0, y * width + Math.max(x0, x1));
}

/** Remembers the last value built, and builds a new one only when the key differs. */
export function createKeyedMemo<T>(): { get(key: string, build: () => T): T } {
  let last: { key: string; value: T } | undefined;
  return {
    get(key, build) {
      if (!last || last.key !== key) last = { key, value: build() };
      return last.value;
    },
  };
}

/** A signature of the trees among the nodes (their order, ids and places), the same while the set of trees is. */
export function treeSignature<N extends { id: number; kind: string; x: number; y: number }>(nodes: readonly N[]): string {
  let hash = 0x811c9d5c;
  let count = 0;
  for (const n of nodes) {
    if (n.kind !== 'tree') continue;
    count++;
    for (const v of [n.id, Math.round(n.x * 1000), Math.round(n.y * 1000)]) {
      hash = Math.imul(hash ^ v, 0x01000193);
      hash ^= hash >>> 15;
    }
  }
  return `${count}:${hash >>> 0}`;
}
