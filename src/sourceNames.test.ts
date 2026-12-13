import { describe, expect, it } from 'vitest';

// Only the paths matter, so the modules are never loaded.
const files = Object.keys(import.meta.glob('/src/**/*.{ts,tsx}'));

describe('source file names', () => {
  // macOS and Windows ignore case, so `./Minimap` can load `minimap.ts` instead of `Minimap.tsx`
  // and the page goes blank with "does not provide an export named ...".
  it('never differ only by letter case within a folder', () => {
    const seen = new Map<string, string>();
    const clashes: string[] = [];
    for (const file of files) {
      const stem = file.replace(/\.tsx?$/, '');
      const other = seen.get(stem.toLowerCase());
      if (other !== undefined && other !== stem) clashes.push(`${other} vs ${stem}`);
      else seen.set(stem.toLowerCase(), stem);
    }
    expect(clashes).toEqual([]);
  });
});
