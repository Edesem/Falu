import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const css = readFileSync(fileURLToPath(new URL('./styles.css', import.meta.url)), 'utf8');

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
