// Vitest blanks CSS imports (even ?raw), so the stylesheet is read from disk. The app's tsconfig has no Node types,
// hence the untyped specifier and the narrow cast.
const fsModule = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ fsModule)) as { readFileSync(path: URL, encoding: 'utf8'): string };
const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
const logCss = readFileSync(new URL('./villageLog.css', import.meta.url), 'utf8');
const villageCss = readFileSync(new URL('./villagePanel.css', import.meta.url), 'utf8');
const appSource = readFileSync(new URL('./App.tsx', import.meta.url), 'utf8');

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

describe('the Village menu', () => {
  it('lies over the goals strip and the map corner once the window is too narrow for all three, but under the toasts (z-index 3)', () => {
    expect(villageCss).toMatch(/@media \(max-width: 1160px\) \{\s*\.dock-area:has\(\.village-panel\) \{ z-index: 1; \}\s*\.stage:has\(\.village-panel\) :is\(\.goals-strip, \.goals-min, \.map-corner\) \{ z-index: 0; \}/);
  });

  it('steps to the left of a card on the right (a villager, settlers) when the window has room for both', () => {
    expect(villageCss).toMatch(/@media \(min-width: 640px\) \{\s*\.stage:has\(\.alerts > \*\) \.village-panel \{ left: clamp\(/);
  });

  it('keeps its tabs in place and scrolls only what is under them', () => {
    expect(villageCss).toMatch(/\.dock-panel\.village-panel \{[^}]*overflow: hidden/);
    expect(villageCss).toMatch(/\.vm-body \{[^}]*overflow-y: auto/);
  });
});

describe('dev menu', () => {
  it('never grows past the game view, and scrolls what does not fit', () => {
    expect(declarationsFor('.dev-menu')).toMatch(/max-height:\s*calc\(100% - 24px\)/);
    expect(declarationsFor('.dev-menu .dev-body')).toMatch(/overflow-y:\s*auto/);
    expect(declarationsFor('.dev-menu .dev-body')).toMatch(/min-height:\s*0/);
  });

  it('lines buttons up in columns (the grid rule comes after the wrapping row rule, so it wins)', () => {
    expect(css.indexOf('.dev-menu .dev-4,')).toBeGreaterThan(css.indexOf('.dev-menu .dev-row {'));
  });

  it('draws the focus ring tight to the control, so the scroll box does not clip it', () => {
    expect(declarationsFor('.app .dev-menu .dev-body :focus-visible')).toMatch(/outline-offset:\s*0/);
  });

  it('fits a narrow screen', () => {
    expect(declarationsFor('.dev-menu')).toMatch(/width:\s*min\(\d+px, calc\(100% - 24px\)\)/);
  });
});

describe('cross-stitch band', () => {
  const tiles = [...css.matchAll(/url\("data:image\/svg\+xml,([^"]*viewBox='0 0 12 7'[^"]*)"\)/g)].map((m) => decodeURIComponent(m[1]));

  it('leaves the same gap at both ends, so neither flower touches a border', () => {
    expect(tiles).toHaveLength(2); // the menu band, and the in-game modal, top bar and dock band
    for (const svg of tiles) {
      // Every stitch run is "M<x> <y>h<width>v<height>H<x>z".
      const runs = [...svg.matchAll(/M(\d+) \d+h(\d+)/g)].map((m) => [Number(m[1]), Number(m[1]) + Number(m[2])]);
      expect(Math.min(...runs.map((r) => r[0]))).toBe(1);
      expect(12 - Math.max(...runs.map((r) => r[1]))).toBe(1);
    }
  });

  it('leaves the whole 21px tile visible inside each border, so the gap stays at the bottom too', () => {
    // `* { box-sizing: border-box }` covers the .stitch element, so its border comes out of its height...
    expect(declarationsFor('.stitch')).toMatch(/(^|;|\s)height:\s*calc\(21px \+ var\(--px\)\)/);
    // ...but not the pseudo-element bands, whose border is added outside their height.
    expect(declarationsFor('.app .dock::after')).toMatch(/(^|;|\s)height:\s*21px/);
  });
});

describe('the villager menu', () => {
  it('has the right-hand column to itself: hidden places step aside', () => {
    expect(declarationsFor('.stage:has(.villager-card) .discoveries')).toMatch(/display:\s*none/);
    // With the list gone the corner keeps no room for it.
    expect(declarationsFor('.stage:has(.villager-card) .map-corner:has(.minimap-frame)')).toMatch(/min-height:\s*auto/);
  });

  it('ties the family trade note to its part of the bar by colour', () => {
    expect(declarationsFor('.skill-note .icon')).toMatch(/color:\s*var\(--river\)/);
    expect(declarationsFor('.skill-bar .family-part')).toMatch(/background:\s*var\(--river\)/);
  });
});

describe('the right-hand column', () => {
  it('lays the cards and the corner out one under the other, neither placed on its own', () => {
    expect(declarationsFor('.right-column')).toMatch(/flex-direction:\s*column/);
    expect(declarationsFor('.alerts')).not.toMatch(/position:\s*absolute/);
    expect(declarationsFor('.map-corner')).not.toMatch(/position:\s*absolute/);
    expect(declarationsFor('.alerts')).toMatch(/min-height:\s*0/);
    expect(declarationsFor('.alerts')).toMatch(/overflow-y:\s*auto/);
  });

  it('gives up the list of hidden places before a card has to scroll, but keeps room for its heading and the map', () => {
    expect(declarationsFor('.map-corner')).toMatch(/flex:\s*0 1000 auto/);
    // No taller than the map as drawn, which is narrower on a phone, plus the heading.
    expect(declarationsFor('.map-corner:has(.minimap-frame)')).toMatch(/min-height:\s*min\(220px, calc\(26vw \+ 70px\)\)/);
    expect(declarationsFor('.discoveries')).toMatch(/min-height:\s*0/);
    expect(declarationsFor('.discoveries')).toMatch(/overflow-y:\s*auto/);
  });
});

describe('the right-hand column, edge cases', () => {
  it('keeps the cards clear of the dock with the map minimized, and lets the list shrink then too', () => {
    expect(declarationsFor('.map-corner')).toMatch(/min-height:\s*100px/);
  });

  it('holds no room open for a corner the News panel has hidden', () => {
    expect(logCss).toMatch(/\.stage:has\(\.log-panel\) \.map-corner \{ min-height: 0; \}/);
  });

  it('keeps the focus ring of a hidden place inside the scrolling list', () => {
    expect(declarationsFor('.app .discoveries .place:focus-visible')).toMatch(/outline-offset:\s*0/);
  });
});

describe('the right-hand column on a short screen', () => {
  it('shrinks the corner while a card is up, so the card keeps most of the column', () => {
    const short = css.match(/@media \(max-height: 560px\) \{([\s\S]*?)\n\}/)?.[1] ?? '';
    expect(short).toMatch(/\.stage:has\(\.alerts > \*\) \.discoveries \{ display: none; \}/);
    expect(short).toMatch(/\.minimap-frame \{ width: 120px; \}/);
    expect(short).toMatch(/\.map-corner:has\(\.minimap-frame\) \{ min-height: 100px; \}/);
  });
});

describe('the ☰ menu', () => {
  it('drops over the corner map and the hidden places, but under the dialogs', () => {
    const layer = (selector: string) => Number(declarationsFor(selector).match(/z-index:\s*(\d+)/)?.[1] ?? 0);
    expect(layer('.topbar')).toBeGreaterThan(layer('.map-corner'));
    expect(layer('.topbar')).toBeLessThan(layer('.modal-backdrop'));
  });

  it('does not hide the name of a villager hovered near the top of the view', () => {
    const layer = (selector: string) => Number(declarationsFor(selector).match(/z-index:\s*(\d+)/)?.[1] ?? 0);
    expect(layer('.name-badge')).toBeGreaterThan(layer('.topbar'));
    expect(layer('.name-badge')).toBeLessThan(layer('.modal-backdrop'));
  });
});

describe('the right-hand column where the dock reaches under it', () => {
  // The dock is about 600px wide and centred, the corner 230px plus its margin: they meet in a window up to 1080px wide.
  const block = (query: string) => css.split(`@media ${query} {`)[1]?.split('\n}')[0] ?? '';

  it('ends above the dock, so the map never lies on the toolbar', () => {
    const tall = block('(max-width: 1080px) and (min-height: 561px)');
    expect(tall).toMatch(/\.right-column \{ bottom: 134px; \}/);
    // The column already stands clear of the dock, so a corner without the map keeps no room for it.
    expect(tall).toMatch(/\.map-corner \{ min-height: 0; \}/);
  });

  it('lies under the dock and its open panel, so neither is covered', () => {
    // At every height: a landscape phone has no room above the dock, and an open panel rises over the corner anywhere.
    expect(block('(max-width: 1080px)')).toMatch(/\.map-corner \{ z-index: 0; \}/);
    // Both at layer 0, the one drawn later is on top: the dock has to come after the column.
    expect(appSource.indexOf('<Dock />')).toBeGreaterThan(appSource.indexOf('<RightColumn />'));
  });
});
