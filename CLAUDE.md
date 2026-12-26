# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Falu is a browser village-building game set in Transylvania around 1800 (React 19 + three.js + Vite, TypeScript strict). See `README.md` for the gameplay rules and `docs/game-design.md` for the game design doc (pillars, regions, cultures, festivals, art direction, prototype roadmap). Check the design doc before adding or changing gameplay, and update it when a design decision changes.

## Commands

```bash
npm install
npm run dev                         # play in the browser (Vite)
npm test                            # all unit tests once (Vitest)
npx vitest run src/sim/winter.test.ts      # one test file
npx vitest run -t "burns wood"             # tests whose name matches
VITE_EVERY_SEED=1 npx vitest run src/sim/tenYears   # the ten-year forest runs on all three seeds (CI does this on main only)
npm run lint                        # ESLint
npm run typecheck                   # tsc --noEmit
npm run shots:houses                # sheet of every house style, into docs/images/house-styles/ (see tools/shots/README.md)
npm run build                       # typecheck + vite build
npm run lint && npm test && npm run build   # the full check; run before opening a PR
```

There is no `npm run check` script, Prettier config or coverage gate in this repo. `.github/workflows/ci.yml` runs lint, typecheck, tests and build on every PR to `main` and on pushes to `main`. CI must be green before merging.

Tests sit next to the code (`src/**/*.test.ts(x)`). The default Vitest environment is `node`; React component tests start with `// @vitest-environment jsdom`. Vitest globals are on.

## Dev menu

Press the backtick key (`` ` ``) in `npm run dev`, or in any build opened with `?dev`, for the dev menu (`src/ui/DevMenu.tsx`): jump to a season, set the time of day, skip days, change speed, add stock, finish a building site, reveal the map. The logic lives on `GameStore` (`skipDays`, `skipToSeason`, `setDayFraction`, `grantResources`, `finishBuilding`, `revealMap`), so it is unit tested; add new dev tools there.

## Architecture

Three layers with a one-way dependency: `view/` and `ui/` depend on `sim/`; `sim/` depends on nothing UI-related.

- **`src/sim/`: the simulation.** Plain TypeScript, no DOM or three.js, fully unit tested.
  - `state.ts` defines `GameState` (a plain serializable object) and `createInitialState(seed, name)`.
  - Player actions are a `Command` union in `commands.ts`. `applyCommand` mutates state in place and returns `null` on success or a human-readable refusal string, which the UI shows as a notice. A new player action = a new `Command` variant + a handler (usually in the feature module: `building.ts`, `market.ts`, `festival.ts`, `cultures.ts`…).
  - `tick.ts` `advanceDay` is the daily pipeline: planted saplings grow (`growSaplings`; cut wood never grows back) → production → builder work → skills → heating/feeding → spoilage → storage cap → hardship → house assignment → day++, then season start (`seasons.ts`) and market opening. Order matters; `dailyDelta` mirrors it for the top bar forecast.
  - `pathfinding.ts` is how anyone walks anywhere: `findPath` gives the shortest way round buildings, plots, trees, bushes, stones and water (A* over a visibility graph of obstacle corners, gridless; bridges and fords are walkable), `routeBetween` is the cached version that never fails (straight line when there is no way), (the ways over the ground are cached apart from the choice of streets, so paving never searches them again: keep it so, and do not put paving into `obstacleSignature`), `blockedAt` is the collision test for a standing spot and `hasWayOut` asks whether the village (the barn's door) can be reached from it. Anything that walks (`positions.ts`, `orders.ts`) places people with `travelAlong` on a route and times the walk with `travelLength` (both in `roads.ts`); never use the straight distance for a walk's duration. A move order stores its route in the task (`path`).
  - `channel.ts` sinks rivers, creeks and the lake into the land: `carve` cuts bank and bed into the ground at any point (the height lattice, a unit apart, only holds the broad valley), `watersNear` says what water is by a point. Ask `terrainHeight` for the ground (the bed, under water) and `surfaceHeight` for what lies on top (the water); never read `map.heights` for a height. `standHeight` (`crossings.ts`) is where someone stands, on the deck of a bridge included. `landmass.ts` `landJoins` tells at once when the water leaves no way between two points, so `findPath` never searches for one.
  - `bridges.ts` is the player's bridges over rivers (`placeBridge`, `resizeBridge`, `removeBridge` commands; `planBridge`/`planResize` shared by the preview and the cards). A bridge is a `Building` whose box is its deck: `w` from bank to bank along `rot`, `h` across. Finishing it (or resizing it) lays its deck in `map.bridges` (`decks.ts`), which is where ways, paths and the view look for it: never look for bridges among the buildings to find a way. `pathCrossings` (`crossings.ts`) is those decks plus the fords that paths make over creeks; a path over a river is refused off a deck. Drawn by `view/bridgeModel.ts`.
  - `roads.ts` is what paved paths do: `travelLength`/`travelAlong` time a walk (faster on a path, `paths.speedBoost`) and `routeCost` weighs ways (`paths.routePreference`); `preferredWay` in `pathfinding.ts` picks the path way or the shortest, and `routeBetween` and move orders use it. Time walks with `travelLength`/`travelAlong`; `pathLength`/`pointAlong` are for distances only.
  - Camping: whoever is further than `orders.campDistance` (100 m) from bed at dusk camps where they are. `campTonight` (`positions.ts`) works it out from the day, `settleCamps` fixes it at dusk (`Villager.tent`), so evening changes move nobody, and `wakeInCamps` turns it into `Villager.camp` at the end of the day, where the next morning starts (`wakesAt`). `view/camps.ts` draws the tents and fires and takes the campers into the tent.
  - `dayHours.ts` is when the parts of a day come (work stops, sunset, the evening's company) and how fast the clock runs after work (`eveningPace`), by season: winter is shorter and its evening is hurried, except on a festival night. Ask `hoursOn(day)` / `leaveWorkOn(day)`, and `partsAt(state)` (`positions.ts`) for when the company breaks up; never read `orders.workDay.leaveWork` or `nightStartsAt` as the dusk of a particular day.
  - `stroll.ts` is the idle villager's day: a plan of walks and pauses along the paths, made from the seed, villager and day (cached, nothing saved), which `positions.ts` uses in place of a workplace.
  - Fields are any shape: `Building.shape` (outer ring then holes; replaced, never edited), with `x,y,rot,w,h` the box round it in furrow direction. `fieldShape.ts` is the geometry (weld, union and difference with `polygon-clipping`; queries such as `buildingHitsBox` that fall back to the box for everything else), `fields.ts` the places (one farmer per 4.5 square units), the land limit on harvest (`landShare`), price, merging on completion (`mergeField`) and the land sown in all (`sownFields`, what the field goal counts), and `fieldWork.ts` the player's `drawField`/`cutField`/`removeField` with `planField`/`planCut` shared by the preview. Ask `covers` (`solid.ts`) whether a point is on a building, and key caches with `turnKey`/`shapeHash`, since a redraw adds no building. The tool's drawing is `view/fieldDraft.ts`, its look on the ground `view/fieldPreview.ts`, the crops `view/crops.ts`.
  - Vineyards, orchards and reed beds are drawn by the same code (`DrawnKind`, `isDrawn`, `areaPerWorker` in `fieldShape.ts`): the `drawField`/`cutField` commands take a `kind`, the workers are shared out by `shareOutPlots` (`workShare.ts`), and their drawn models are in `view/buildings.ts`. Ask `isDrawn`, never `kind === 'field'`, for anything about drawn ground.
  - `hall.ts` is the village's barn (`villageHall`): every village has one, it cannot be built, moved or removed (`founding` in `BUILDING_SPECS`; `BUILDABLE_KINDS` leaves it out), and what it is (barn to town hall) follows the tier (`hallStage` in `progression.ts`). Loads go to `dropOffPoint` in `orders.ts`: the barn or a finished storehouse, whichever is the shorter walk.
  - `lookAhead.ts` spares dusk and dawn a freeze: searching for a way takes milliseconds, and then everyone needs a new one in the same frame. `GameStore.elapse` has it look up one villager's a frame, from `lookAheadFrom` before dusk for the evening and after dusk for the morning (tomorrow's stroll too). It only fills caches: it must never change where anyone is.
  - `positions.ts` maps villagers to world positions at a fraction of the day (the view animates with `store.dayFraction`). `sight.ts` `revealWalkedDay` uses it to lift the fog along each villager's walk: from `advanceDay` for the whole day, and from `GameStore.elapse` as the day runs; gatherers are revealed live in `stepWork` (`orders.ts`). The view never reveals fog.
  - `places.ts` is the hidden places under the fog (`GameState.places`; texts and rewards are data in `places.json`, read through `placeCards.ts`). A place card is an event card: arriving sets `events.pending` with a `placeId`, and `answerEvent` settles it. Checking whether a place can be walked to is slow when it cannot, so failures are remembered (`cutOff`) until the paths change. Test worlds from `testing/testPose.ts` have no places.
  - `neighbours.ts` makes the neighbouring villages (`GameState.neighbours`); `neighbourSites.ts` gives each a spot and finds it (`foundOn`) once its ground is seen. Only found ones trade or show. The test village (`createFullVillage`) knows them all and leaves them off the map. What a found one looks like is `neighbourLayout.ts` (`villageLayout`: a lane plan from `neighbourPlans.json` filled in from the seed; cached, never saved), drawn by `view/neighbourSceneView.ts` with the small things from `view/villageProps.ts`; its ground is a circle of `Neighbour.radius`. Its people are `neighbourFolk.ts` (`neighbourFolk`, `folkPlace`: a walk along the lanes made from the seed, person and day; cached, never saved), drawn by `view/neighbourPeople.ts` in a group of their own so that nothing that picks or orders villagers sees them; the `cloak` of `makePerson` marks them as not yours.
  - `store.ts` `GameStore` owns the state and the clock: `elapse(ms)` converts real time into whole days by speed, and auto-pauses when a season summary appears or market day opens (`resume()` sets normal speed again when the window is closed, unless days were skipped while the player had the game paused). `save`/`load` use `save.ts` (versioned JSON; add migrations in `deserialize`). Every village has its own saves (`saves.ts`: keys by world id, plus a small entry the menu lists without reading whole saves). They live in IndexedDB, read into memory at start by `ui/saveCache.ts` (`store.storage`), with a last-moment copy in `localStorage` as the page hides. A save is the exact moment: it holds the clock, the strollers' plans for the day and the screen. New screen state worth keeping registers with `GameStore.keep` (`ui/useKeptState.ts` for React state, `view/viewSnapshot.ts` for the scene).
  - The map is gridless: continuous float coordinates, no tile logic. `geom.ts` (oriented boxes, polygons), `spline.ts` (path curves), `paths.ts` (draw/remove paths), `world.ts` (queries like `isOpenGround`, `inRegion`), `building.ts` (free placement with `snapPose`/`placementProblem`). The lake and clay are polygons, buildings and plots are rotated boxes. Internal lattices exist only for sampling. Never add tile logic.
  - Data, not code: every balance number lives in `balance.json`, the starting village in `start.json`, newcomer families and trades in `families.json`. Change numbers there rather than hard-coding them.
  - `folkRegions.ts`: what the region does to the rules (`balance.regions`: work output by job and season, winter heating). Take a day's output from `dayYield` (`jobs.ts`), not `JOB_SPECS.perDay`, and a winter house's wood from `winterHeatPerHouse` (`needs.ts`). `GameState.folkRegion` is unset in older saves, which have no such rules. (`regions.ts` is the lake and clay polygons.)
  - Randomness goes through the seeded `rng.ts` so games are reproducible from a seed.
- **`src/ui/`: React panels.** `App.tsx` creates the store, drives `store.elapse` from `requestAnimationFrame`, and lays out panels. `useGame()` (`useSyncExternalStore` on `store.version`) re-renders on any store change; panels read `store.state` and call `store.dispatch(cmd)`. Transient UI state (current build tool, selection, notice) lives in `uiState.tsx` context, not in the sim. `followVillager` there locks the camera onto a villager; `view/cameraFollow.ts` keeps it on them until the player moves the view.
- **`src/view/`: the three.js scene.** `VillageView.tsx` sets up renderer, lights, camera controls and pointer input (placement via `placementProblem` from the sim), and subscribes to the store to rebuild/animate. `buildings.ts`, `people.ts`, `nature.ts`, `effects.ts` build meshes procedurally from shared `materials.ts`/`noise.ts`. A villager (`people.ts`) is a small tree of joints, each merged to one mesh, with shapes from `figureParts.ts`; `activity.ts` says what they are doing, `workFocus.ts` what they turn to face while doing it (a walker faces the way they go instead, a camper their fire), `personPose.ts` gives the pose for it as plain numbers, and `animatePerson` blends and applies it. Dress is data: one file per culture in `view/costumes/` (schema and reader in `costume.ts`, `outfitFor` in `outfits.ts`); a new look is a change to a file, not to `people.ts`. Trees are the exception to "procedural by hand": `nature.ts` `buildTrees` draws them as instances of EZ-Tree (`@dgreenheck/ez-tree`) spruce and oak variants (the species follows the land height: oak low, spruce above the tree line, `treeSpeciesAt`). `ezTreeLibrary.ts` generates the variants (lazy `import()`: the package is about 4 MB and builds textures at load, so never import it from code that node-environment tests load; jsdom tests may), `treeSpecies.ts` holds the pure choices (species, variant, tier, seasonal leaf look, tuned options), and the old cone/blob geometry stays as the fallback until the library loads. Planted saplings (`plantedTrees.ts`) use the same library. Berry bushes (`bushes.ts`) are EZ-Tree too (`buildBushLibrary` for the Bush 1/2/3 presets, loaded by the same lazy import, a group per node, the toy mound as fallback), with the oaks' season look and berries as separate red meshes on the crown. Season tints live in `FOLIAGE` in `looks.ts`. `vineyardSlopes.ts` lays vine rows on the sunny hills outside the map in regions with `vineSlopes` (scenery only; `nature.ts` keeps hill trees off the same patches). The meadow grass (`grass.ts`, `Meadow`) is one shared patch of blades drawn on every 4-unit tile; its shader (`grassShader.ts`) looks up height, tall grass and obstacles in the textures of `grassLand.ts`, and the trails people and sheep press into it in `grassBend.ts`. Never store blades per map area: that is what made the old grass sparse. Houses are built in code in `src/view/house/`, and no two are alike: `sim/houseLayout.ts` (`houseLayout`) rolls from the house's place which side of the plot it stands against, how far back, its length, door and gate; walking (`doors.ts`, `solid.ts`), the fence (`plotFences`) and the drawing all read it, so never work out a house's door or walls any other way. A house's `Spot` has a `step` (the street before the gate) and a `yard` (the turn inside it). `Building.plotWidth` is the width of the plot under it (1.5 when absent, in older saves). In the view, `house.ts` puts a house together from `walls.ts`, `roofSkins.ts` (thatch bundles, tiles, shingles), `gates.ts` and `yard.ts` (wells and firewood, which the player's well and the woodcutter use too); `houseMesh.ts` collects it all into one mesh per surface, and `surfaces.ts` holds one shared PBR material per surface (pictures in `public/textures/house/`, made by `tools/textures/house.py`), with colour, wear, damp and snow in the vertices: never make a material per house. The parts are not meshes of their own: mark one with `m.mark` and tests find it with `partsOf`/`partBox` (`parts.ts`). The village green is laid out in `sim/greenLayout.ts` (tree, stage, dance ring, and where everyone stands at a festival; what a festival puts on the green has to be listed there too, or people stand in it and walk through it: `greenDress.test.ts` checks), drawn by `greenModel.ts` and dressed by `greenDress.ts` (a look per festival, where paid choices show only when made); `greenFire.ts` has its fires and lanterns, whose materials are kept for good. The village's barn is the one model from Blender: `hallModel.ts` loads `villagehall.glb` (one building per tier, built by `tools/blender/villagehall.py`) lazily after the first frame, and it is drawn in code until then. The six churches (`churches.ts`) are built in code from `loft.ts`, a faceted skin stretched over stacked outlines (walls, towers, spires, hipped roofs); `roofs.ts` holds the gable roof the smaller buildings share. Shaders are built ahead so nothing freezes on first use: after the first frame `warmUp.ts` prepares every building's ghost, site and finished model with `compileAsync` (`compileInBackground`), then the build menu's pictures (`warmUpPreviews`). Never dispose a material that will be needed again (its shader goes with it), and call `prepare` in `VillageView` before adding something with a new kind of material to the scene. All water is one sheet (`waterSurface.ts`, each vertex with its `flow` and `waterDepth`) with one shader (`water.ts`); crossings are in `streams.ts`. It mirrors the scenery by following the look through the last frame (`waterReflection.ts`: the composer's other target, colour and depth), so only while the lighting effects are on, and never by drawing the scene a second time. The exceptions to "no image assets" are the house surfaces and the ground and the river bed (`river-bed.jpg`): tiling placeholder textures in `public/textures/` (`grass.jpg`, `dirt.jpg`, `forest-floor.jpg`, AI-generated and made seamless). `groundWeights.ts` builds a low-resolution (8 texels per world unit) map of material weights from the paths, trees, lake, clay pit and plots (two RGBA maps: dirt, forest floor, garden, shore, clay, plus the season's meadow colour), rewriting only the area around what changed (`dirtyRect`). `groundMaterial.ts` is the ground's shader: it samples the three textures by world position, blends them by the weight maps, roughens borders and hides the tiling with noise, and tints them per season from `looks.ts`. `ground.ts` keeps the hills, mountains and sky. Never paint the whole map per pixel on the CPU again: the old canvas painter took seconds.

## Required workflow for every task

Follow these steps for every task you are given (feature, fix or chore), in order. Do not skip a step. If a step cannot be done, say which step and why in your final report.

### 1. Plan the work with the structured git workflow

Invoke the `anthropic-skills:structured-git-workflow` skill with the task description. Use it for branch naming, logical commits in conventional-commit format, and the pull request.

- Always start from the latest `origin/main`.

#### Branch names

Every branch name must describe the task. Never use a random or generated name (for example `claude/bold-thompson-qgwne0`).

Format: `<type>/<issue-number>-<short-description>`, or `<type>/<short-description>` when there is no issue.

- `<type>` is `feat`, `fix`, `chore`, `docs`, `refactor` or `test`.
- `<short-description>` is 2–5 lowercase words joined by hyphens, naming what the task changes.

Examples: `feat/42-dialect-region-labels`, `fix/village-search-accents`, `chore/update-maplibre`.

The user permits this file to override any session-assigned branch name: create and push the task-named branch instead. If the environment refuses pushes to it, use the assigned branch and tell the user that the branch name could not follow this rule.

### 2. Implement with test-driven development

Invoke the `anthropic-skills:test-driven-development` skill and follow it for the implementation:

1. Write a failing test for the behaviour you are adding or the bug you are fixing. Put it next to the code it covers, as `src/**/<name>.test.ts(x)`.
2. Run that test file alone (`npx vitest run <file>`) and confirm it fails for the expected reason.
3. Write the minimum code to make it pass.
4. Refactor while keeping the tests green.

While you work, run only the test files you touched. Before you open the PR, `npm run lint && npm test && npm run build` must pass.

Tests have 20 s each (`testTimeout` in `vite.config.ts`), so a loaded machine does not fail them at random. Building a world is the slow part of most slow tests: share one between tests that only read it instead of generating it again.

### 3. Open the pull request

Push the branch and open a PR against `main` as the structured git workflow describes.

### 4. Review your own work

Invoke the `code-review` skill at medium effort (`/code-review medium`) on the changes.

Sort every finding into one of two groups:

- **Related**: the finding is caused by, or is part of, the code this task changed or the problem this task is about.
- **Unrelated**: the finding is about code or behaviour this task did not touch (a pre-existing problem).

### 5. Fix related findings and review again

For each related finding:

1. Fix it, using TDD (add or update a test that catches it first, where practical).
2. Commit and push the fix to the same PR.

Then run `/code-review medium` again.

Run at most **2** review rounds in total. After round 2, fix only related findings marked `important`, file every other open finding as an issue (step 6), and go on to merge. Never start a third round without asking the user.

For a small change (under about 50 changed lines, or CSS, copy or data only), run one round with `/code-review low` instead.

### 6. File issues for unrelated findings

For each unrelated finding, create a GitHub issue in this repository. Each issue must contain:

- **Title**: short, specific description of the problem.
- **Summary**: what is wrong.
- **Location**: file paths and line numbers.
- **How to reproduce / failure scenario**: concrete inputs or steps and the wrong result.
- **Possible solutions**: one or more proposed fixes, with trade-offs.
- **Found during**: a link to the PR whose review found it.

Do not fix unrelated findings in the current PR. Check for an existing open issue first and do not file duplicates.

### 7. Merge the PR

When the review rounds are done, the checks above pass, and the issues for open findings exist, merge the PR into `main` (squash merge). The user has authorised these merges in advance through this file.

If merging or creating issues is blocked (for example by permissions), do not work around it. Report to the user what is left to do, with the PR link and the full text of any issues that could not be created.

### 8. Report

End with a short summary: the PR link, what changed, tests added, review rounds run, related findings fixed, and links to the issues filed.

## Backlog mode

Use backlog mode when a task says "backlog mode" and gives a list of existing issues to fix (for example, an unattended overnight session working through one cluster of related issues). It changes the required workflow above only where stated here. Every other step still applies.

- **Scope.** Work only on the listed issues. Fix them in one branch and one PR. Use the branch name `<type>/backlog-<cluster-name>` (for example `fix/backlog-move-orders`). Put `Closes #N` in the PR description for each issue the PR fixes. When the listed issues are done, stop. Do not pick up other issues.
- **Check first.** Before fixing an issue, check that it still happens on the latest `origin/main`. If the code it names has changed and the problem no longer applies, close the issue with a comment that gives the evidence (the commit, PR or code that changed it). Do not fix it.
- **Skip what is too big.** If a fix needs a design decision, or grows past about 150 changed lines, do not do it. Add a comment to the issue that says what you found and what decision is needed, add the `needs-decision` label, and go on to the next issue.
- **Review.** Instead of steps 4 and 5, run one round of `/code-review low`. Fix the related findings. Do not run a second round.
- **New issues.** Instead of step 6, file a new issue only for an unrelated finding marked `important`. List the other unrelated findings under a "Review notes" heading in the PR description. Do not file them as issues.
- **Merge.** Merge as in step 7 when CI is green. If CI fails and you cannot fix it in two attempts, leave the PR open and say so in the report.
- **Report.** In step 8, also list the issues closed as obsolete and the issues labelled `needs-decision`.
