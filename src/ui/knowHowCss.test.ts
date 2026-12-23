// The stylesheet is read from disk, as in styles.test.ts: Vitest blanks CSS imports, and the app has no Node types.
const fsModule = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ fsModule)) as { readFileSync(path: URL, encoding: 'utf8'): string };
const css = readFileSync(new URL('./knowHow.css', import.meta.url), 'utf8');

describe('the Know-how menu over the village', () => {
  it('lies over the goals and the minimap, but under the messages at the top', () => {
    const layer = (rule: RegExp) => Number(css.match(rule)?.[1]);
    const menu = layer(/\.dock-area:has\(\.knowhow-panel\) \{ z-index: (\d+)/);
    expect(menu).toBeGreaterThan(3); // the goals strip and the map corner
    expect(layer(/\.stage:has\(\.knowhow-panel\) :is\(\.toast, \.saved-message\) \{ z-index: (\d+)/)).toBeGreaterThan(menu);
  });
});
