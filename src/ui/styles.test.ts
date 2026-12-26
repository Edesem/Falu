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
    for (const sel of ['.app .buildlist li.card > button']) {
      expect(declarationsFor(sel), sel).toMatch(/width:\s*calc\(100% - 2 \* var\(--px\)\)/);
    }
  });
});

describe('the house card', () => {
  it('keeps the reason on a greyed upgrade readable under the pointer too', () => {
    const house = readFileSync(new URL('./houseCard.css', import.meta.url), 'utf8');
    expect(house).toMatch(/\.app button\.upgrade:disabled, \.app button\.upgrade:disabled:hover \{ color: var\(--ink-soft\)/);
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
    // With the list gone the corner keeps room for the map alone, and never less than the dock is tall (#770).
    expect(declarationsFor('.stage:has(.villager-card) .map-corner:has(.minimap-frame)')).toMatch(/min-height:\s*max\(100px, min\(150px, 26vw\)\)/);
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
    // No taller than the map as drawn, which is narrower on a phone, plus what stands above it (#769).
    expect(declarationsFor('.map-corner:has(.minimap-frame)')).toMatch(/min-height:\s*max\(100px, min\(150px, 26vw\)\)/);
    expect(declarationsFor('.map-corner:has(.minimap-frame):has(.places-min)')).toMatch(/min-height:\s*min\(194px, calc\(26vw \+ 44px\)\)/);
    expect(declarationsFor('.map-corner:has(.minimap-frame):has(.discoveries)')).toMatch(/min-height:\s*min\(196px, calc\(26vw \+ 70px\)\)/);
    // The rows of places only show on a tall screen.
    expect(css).toMatch(/@media \(min-height: 701px\) \{\s*\.map-corner:has\(\.minimap-frame\):has\(\.discoveries \.place\) \{ min-height: min\(220px, calc\(26vw \+ 70px\)\); \}/);
    expect(declarationsFor('.discoveries')).toMatch(/min-height:\s*0/);
    expect(declarationsFor('.discoveries')).toMatch(/overflow-y:\s*auto/);
  });
});

describe('the right-hand column, edge cases', () => {
  it('keeps the cards clear of the dock with the map minimized, and lets the list shrink then too', () => {
    expect(declarationsFor('.map-corner')).toMatch(/min-height:\s*100px/);
  });

  it('gives a villager menu the room under a minimized map, wherever the column stands clear of the dock', () => {
    const rule = '\\.stage:has\\(\\.villager-card\\) \\.map-corner:has\\(\\.map-min\\)';
    // The corner is then as tall as its bar, and the card can neither leave a gap over it nor run under it.
    expect(css).toMatch(new RegExp(`@media \\(min-height: 561px\\) \\{\\s*${rule} \\{ flex-shrink: 0; min-height: 0; \\}`));
    // Between these widths the column reaches over the dock, so the corner still holds the dock's height.
    expect(css).toMatch(new RegExp(`@media \\(min-height: 561px\\) and \\(min-width: 1151px\\) and \\(max-width: 1320px\\) \\{\\s*${rule} \\{ min-height: 100px; \\}`));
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
  // The dock is about 700px wide and centred, the corner 230px plus its margin: they meet in a window up to 1150px wide.
  const block = (query: string) => css.split(`@media ${query} {`)[1]?.split('\n}')[0] ?? '';

  it('ends above the dock, so the map never lies on the toolbar', () => {
    const tall = block('(max-width: 1150px) and (min-height: 561px)');
    expect(tall).toMatch(/\.right-column \{ bottom: var\(--dock-clear\); \}/);
    expect(declarationsFor(':root')).toMatch(/--dock-clear:\s*134px/);
    // The column already stands clear of the dock, so a corner without the map keeps no room for it.
    expect(tall).toMatch(/\.map-corner \{ min-height: 0; \}/);
  });

  it('lies under the dock and its open panel, so neither is covered', () => {
    // At every height: a landscape phone has no room above the dock, and an open panel rises over the corner anywhere.
    expect(block('(max-width: 1150px)')).toMatch(/\.map-corner \{ z-index: 0; \}/);
    // Both at layer 0, the one drawn later is on top: the dock has to come after the column.
    expect(appSource.indexOf('<Dock />')).toBeGreaterThan(appSource.indexOf('<RightColumn />'));
  });
});

describe('the dock on a phone', () => {
  const block = (query: string) => css.split(`@media ${query} {`)[1]?.split('\n}')[0] ?? '';

  it('wraps its two groups into two rows, so no button is off the screen (#792)', () => {
    const narrow = block('(max-width: 730px)');
    // Centred from the middle, the area would otherwise be no wider than half the view.
    expect(narrow).toMatch(/\.dock-area \{ width: max-content; max-width: calc\(100% - 12px\); \}/);
    expect(narrow).toMatch(/\.app \.dock \{[^}]*flex-wrap: wrap/);
    expect(narrow).toMatch(/:root \{ --dock-clear: \d+px; \}/);
  });

  it('is only its labels on a small phone, so an open panel keeps some height', () => {
    const small = block('(max-width: 730px) and (max-height: 700px)');
    expect(small).toMatch(/:root \{ --dock-clear: \d+px; \}/);
    expect(small).toMatch(/\.app \.dock button > :is\(\.icon, kbd\), \.app \.dock::after \{ display: none; \}/);
  });

  it('gives a card the whole column on a small phone, where two dock rows leave no room for the map too', () => {
    expect(block('(max-width: 730px) and (max-height: 700px)')).toMatch(/\.stage:has\(\.alerts > \.panel\) \.map-corner \{ display: none; \}/);
  });
});

describe('the goals strip', () => {
  it('lies under the cards, the dock and its panels, all drawn later (#768, #793)', () => {
    for (const sel of ['.goals-strip', '.goals-min']) {
      expect(declarationsFor(sel), sel).toMatch(/z-index:\s*0/);
      expect(declarationsFor(sel), sel).not.toMatch(/z-index:\s*[1-9]/);
    }
    expect(appSource.indexOf('<GoalsStrip />')).toBeLessThan(appSource.indexOf('<RightColumn />'));
  });

  it('ends above the dock wherever the two would meet (#793)', () => {
    const meet = css.split('@media (max-width: 1260px) {').at(-1)?.split('\n}')[0] ?? '';
    expect(meet).toMatch(/\.goals-strip, \.goals-min \{ bottom: var\(--dock-clear\); \}/);
    expect(meet).toMatch(/\.goals-strip \{ max-height: min\(45%, calc\(100% - var\(--dock-clear\) - 12px\)\); \}/);
    // No rule further down may centre it on a phone again.
    expect(css).not.toMatch(/\.goals-(strip|min)[^{}]*\{[^}]*top: 50%/);
  });
});

describe('the cards scrollbar', () => {
  it('can be pressed and dragged (#771)', () => {
    expect(declarationsFor('.alerts')).toMatch(/pointer-events:\s*auto/);
  });

  it('takes no room beside minimized bars, so clicks there reach the village', () => {
    expect(declarationsFor('.alerts:not(:has(> .panel))')).toMatch(/(^|;|\s)width:\s*auto/);
  });
});

describe('the location map on a phone', () => {
  it('shrinks the dots\' touch targets, so one does not cover its neighbour\'s circle (#417)', () => {
    const narrow = css.split('@media (max-width: 640px) {').slice(1).map((b) => b.split('\n}')[0]).join('\n');
    expect(narrow).toMatch(/\.main-menu \.location-map button\.location-dot \{ width: 32px; height: 32px; \}/);
  });
});

describe('a dialog on a small screen', () => {
  it('stays inside the screen and scrolls, so its button can always be reached (#883)', () => {
    const modal = declarationsFor('.app .modal');
    expect(modal).toMatch(/max-height:\s*calc\(100dvh - 24px\)/);
    expect(modal).toMatch(/overflow-y:\s*auto/);
  });

  it('measures the screen as it shows, under a phone\'s own toolbars', () => {
    for (const sel of ['.app .modal.market', '.app .event-card']) {
      expect(declarationsFor(sel), sel).toMatch(/max-height:\s*calc\(100dvh - 24px\)/);
    }
  });

  it('puts the market\'s villages above the prices on a phone, not beside them (#883)', () => {
    expect(css).toMatch(/@media \(max-width: 660px\) \{\s*\.market-body \{ grid-template-columns: 1fr;/);
  });
});

describe('a landscape phone', () => {
  const short = () => css.split('@media (max-height: 560px) and (max-width: 1150px) {')[1]?.split('\n}')[0] ?? '';

  it('gives a card the column down to the dock, with the corner stepped aside (#888)', () => {
    expect(short()).toMatch(/\.stage:has\(\.alerts > \.panel\) \.right-column \{ bottom: var\(--dock-clear\); \}/);
    expect(short()).toMatch(/\.stage:has\(\.alerts > \.panel\) \.map-corner \{ display: none; \}/);
  });

  it('cuts the dock down to its labels, to leave the card some height (#888)', () => {
    expect(short()).toMatch(/:root \{ --dock-clear: \d+px; \}/);
    expect(short()).toMatch(/\.app \.dock button > :is\(\.icon, kbd\), \.app \.dock::after \{ display: none; \}/);
  });
});

describe('the build menu on a phone', () => {
  it('puts the house options under the list, not beside it (#889)', () => {
    const narrow = css.split('@media (max-width: 660px) {').slice(1).map((b) => b.split('\n}')[0]).join('\n');
    expect(narrow).toMatch(/\.build-body \{ flex-direction: column; align-items: stretch; \}/);
    expect(narrow).toMatch(/\.build-body \.buildlist \{ flex: none; \}/);
  });
});

describe('market day with many goods', () => {
  it('scrolls the goods under a fixed header beside the villages, so the foot stays in view', () => {
    expect(css).toMatch(/@media \(min-width: 661px\) and \(min-height: 561px\) \{[^@]*\.goods-scroll \{[^}]*overflow-y: auto/);
    expect(css).toMatch(/\.goods-scroll thead th \{[^}]*position: sticky/);
    // 250px for what is around the list, and 28px for the buy-lot picker above it.
    expect(css).toMatch(/\.goods-scroll \{ max-height: calc\(100dvh - 278px\)/);
  });
});

describe('market day with many neighbours', () => {
  it('scrolls inside the window, so the close button can always be reached', () => {
    const market = declarationsFor('.app .modal.market');
    expect(market).toMatch(/max-height:\s*calc\(100vh - 24px\)/);
    expect(market).toMatch(/overflow-y:\s*auto/);
  });

  it('keeps the totals and the refusal notice in view while the stalls scroll', () => {
    const head = declarationsFor('.app .market-head');
    expect(head).toMatch(/position:\s*sticky/);
    expect(head).toMatch(/top:\s*0/);
    // Sticky offsets count from inside the scroller's padding: any above the head would let rows show over it.
    expect(declarationsFor('.app .modal.market')).toMatch(/padding-top:\s*0/);
  });
});

describe('dialog height', () => {
  it('has a vh limit before the dvh one, for browsers that drop dvh (#902)', () => {
    for (const sel of ['.app .modal', '.app .modal.market', '.app .event-card', '.audio-dialog']) {
      expect(declarationsFor(sel), sel).toMatch(/max-height:\s*calc\(100vh - [^;]*;\s*max-height:\s*calc\(100dvh/);
    }
  });
});

describe('market day', () => {
  it('writes a low amount in ink on the gold of the row sought, where red is hard to read (#936)', () => {
    expect(declarationsFor('.market-sheet tr.sought .have.low')).toMatch(/color:\s*var\(--ink\)/);
  });
});
