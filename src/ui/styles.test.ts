// Vitest blanks CSS imports (even ?raw), so the stylesheet is read from disk. The app's tsconfig has no Node types,
// hence the untyped specifier and the narrow cast.
const fsModule = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ fsModule)) as { readFileSync(path: URL, encoding: 'utf8'): string };
const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');

/** The declarations of every rule whose selector list contains this exact selector. */
function declarationsFor(selector: string): string {
  const out: string[] = [];
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1].split(',').some((s) => s.trim() === selector)) out.push(m[2]);
  }
  return out.join(';');
}

describe('in-game pixel styles', () => {
  it('keeps small text on the dark top bar readable (not the muted maroon used on parchment)', () => {
    expect(declarationsFor('.app .topbar .clock small')).toMatch(/(^|;|\s)color:/);
  });

  it('keeps full-width buttons inside their box despite the pixel frame margin', () => {
    for (const sel of ['.app .neighbour td button', '.app .buildlist li.card > button']) {
      expect(declarationsFor(sel), sel).toMatch(/width:\s*calc\(100% - 2 \* var\(--px\)\)/);
    }
  });
});

describe('build menu tabs', () => {
  it('wrap on a narrow screen, since the panel hides whatever runs past its side', () => {
    expect(css).toMatch(/\.build-tabs \{[^}]*flex-wrap: wrap/);
  });
});
