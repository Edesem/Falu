# Screenshot sheets

`npm run shots:houses` draws every house style into `docs/images/house-styles/summer.png` and `winter.png`: one column per style, one row per kind of house, all with the gate upgrade.

It starts its own Vite server, opens a blank page on it and draws with the game's modules, so it shows what the game would.

It needs Playwright with Chromium. They are preinstalled in Claude cloud sessions and are not dependencies of the game; elsewhere, `npm install --no-save playwright && npx playwright install chromium` first. CI does not run it.

- A new style is one entry in `STYLE_SAMPLES` (`src/view/houseStyles.ts`); a test fails if one is missing.
- Run it again after changing how houses are drawn, and commit the new sheets. Never merge the PNGs by hand: run it again.

`npm run shots:green` draws the village green through the year, with everything each festival can put on it, into `docs/images/village-green/`; add names (`npm run shots:green -- harvest farsang`) for some of them only. `SHOTS_OUT=<folder>` puts the pictures somewhere else. The grass and the worn earth in them are stand-ins: in the game those come from the ground's own maps.
