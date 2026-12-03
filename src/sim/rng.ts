/** mulberry32: small, fast, seedable. */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Draws the next random number from a state object that keeps its own seed. */
export function nextRandom(holder: { rngSeed: number }): number {
  const r = createRng(holder.rngSeed)();
  holder.rngSeed = Math.floor(r * 4294967296) ^ 0x9e3779b9;
  return r;
}
