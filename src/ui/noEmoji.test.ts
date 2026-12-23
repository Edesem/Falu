/** Emoji, and the arrows, ticks and crosses that a system font would draw in place of the pixel one. */
const SYMBOL = /\p{Emoji_Presentation}|[\u2190-\u21ff\u2300-\u27bf\u2b00-\u2bff]/u;

const sources = import.meta.glob<string>(['/src/{ui,sim}/**/*.{ts,tsx,json}', '!/src/**/*.test.*'], { query: '?raw', import: 'default', eager: true });

describe('what the player reads', () => {
  it('has no emoji or symbols: the pixel icons stand for them', () => {
    expect(Object.keys(sources)).toContain('/src/ui/Dock.tsx');
    const found = Object.entries(sources).flatMap(([file, text]) =>
      text.split('\n').flatMap((line, i) => (SYMBOL.test(line) ? [`${file}:${i + 1} ${line.trim()}`] : [])),
    );
    expect(found).toEqual([]);
  });
});
