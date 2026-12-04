# Free map plan: no tiles, curved paths

Status: proposal (written by the planning agent, saved verbatim in substance). Work happens on `feat/freemap-curved-paths`.

## 0. Goals and non-goals

- **Goal:** the player never sees or feels a grid. Positions are continuous floats. Streets are curved paths drawn by dragging. Buildings go at any free position and rotation.
- **Goal:** the sim stays pure TypeScript, deterministic from the seed and the commands, unit tested. Every balance number stays in `balance.json`.
- **Non-goal:** Tiny Glade-style procedural buildings. A building is a fixed model on a rectangular footprint: click to place, rotate in steps, overlap checks.
- **Non-goal:** a full road network simulation (traffic, junction meshes). Paths are painted ground, not separate road meshes.
- **Units:** 1 world unit = 1 old tile. The map stays 36 x 26 units. Balance numbers given in tiles keep their values; only their meaning changes from tiles to units.

## 1. Research, condensed

| Game | What it does | Adopt / skip |
|---|---|---|
| Manor Lords | Gridless placement with free rotation; roads placed as points with curvature, free and instant; burgage plots bend along roads. | Adopt free instant streets, free rotation, plots that follow the street direction. Skip arbitrary plot shapes (ours stay rectangles facing the street). |
| Farthest Frontier | Roads optional for walking, speed it up; drag in any direction. | Adopt off-path straight-line walking; later a path speed bonus (C1). |
| Foundation | Villagers wear their own paths; players found them hard to control. | Skip for now; maybe a cosmetic wear layer later. |
| Cities: Skylines / Planet Zoo | Bezier roads, snapping to existing nodes, live ghost preview red when invalid. | Adopt snapping path ends to existing paths, a validity-coloured live preview, cutting at the first obstacle. Skip junction meshes and elevation. |
| Tiny Glade (Pounce Light) | Click and drag to draw a path; paths react to the scene with no fail states. | See below. |

**Why Tiny Glade paths feel smooth** (no public write-up of the algorithm found; reconstructed from the game and standard practice):

1. Input is filtered before it becomes geometry: the curve lags slightly behind the cursor. We use a "lazy brush" leash, a spacing filter, then Ramer-Douglas-Peucker simplification.
2. The path is a smooth spline resampled at even arc length. We use centripetal Catmull-Rom (alpha 0.5), which never forms cusps or self-loops.
3. The path is a change to the ground, not an object on it: the ground texture is blended under the path with a soft, noise-broken edge. We adopt the soft splatted edge; terrain sink is optional (C2).
4. A live preview is always shown while dragging and nothing ever "fails": invalid parts show red and the path is cut at the first obstacle.
5. Skip: ray-marched rendering, SDF scene composition, procedural walls or buildings.

## 2. Sim data model

### 2.1 Continuous world
Coordinates `x` (east) and `y` (south) are floats in `[0,width] x [0,height]`. Buildings and nodes store their **centre**, not a top-left tile. Command floats are rounded to 1e-3 (`round3`).

### 2.2 Terrain (replaces `Tile[]`)
```ts
interface Region { kind: 'pond' | 'clay'; points: [number, number][] }   // closed polygon, CCW
interface Pad { x; y; rot; w; h; level; blend; ownerId }                 // levelled building site
interface GameMap { width; height; seed; hills; waterLevel; clearing: Rect;
  heights: number[];   // INTERNAL height lattice, bilinear sampled, never player-visible
  regions: Region[]; pads: Pad[]; }
```
- `placeBlob` returns a polygon (noisy rim at `balance.map.regionVertices` angles); `minTiles` becomes `minArea`.
- `terrainHeight` = bilinear lattice, pulled toward each `Pad.level`, then the outer hills.
- Forest is where the trees are (tree nodes at float positions). View forest floor comes from tree density.
- New `src/sim/world.ts`: `inRegion`, `distanceToRegion`, `distanceToPaths`, `treesNear`, `obstaclesOverlapping`, `isOpenGround`.

### 2.3 Nodes
Float centres. Trees via jittered sampling (1-unit lattice, offset +-0.35, seeded rng) where forest noise passes the threshold. Stones/bushes keep the ranked-candidate `scatter` over jittered points. `regrowForests` uses distance checks.

### 2.4 Paths (replace street tiles)
```ts
interface Path { id: number; points: [number, number][]; width: number }
```
Canonical storage is control points. The sampled polyline (centripetal Catmull-Rom resampled every `paths.sampleStep`) is derived and cached, never saved. `drawPath` validates: 2..maxPoints points, min length, inside map, no sample within width/2 of pond, building/plot, stone/outcrop; live trees block, stumps are cleared. Ends snap onto nearby paths (`paths.snapRadius`); an end at another path's endpoint extends it. Free and instant; behind the existing `street` unlock.

### 2.5 Buildings and plots
`Building` gets centre `x,y`, `rot` (radians), `w,h`. `Plot` is an OBB facing a path. `placementProblem(state, kind, pose)` checks: locked, bounds, water, overlap (SAT with gap, path clearance, node circles), then the kind's rule (`open`, `onClay`, `nearForest`, `nearPond`, `nearStreet`, `nearOutcrop`, `plot`). `snapPose` turns a pointer position into a pose (plots snap to plot fronts; near a path rotation snaps to the tangent, else to `placement.rotationStep` 15 degrees). `addBuilding` pushes a `Pad`. `freeSpots` becomes `hasSpot`. New `cancelSite` refunds cost.

### 2.6 Spatial index
`src/sim/spatial.ts`: internal uniform hash (never saved, never visible). Start with linear scans; add only if a benchmark demands it (C3).

### 2.7 Movement
Phase 1: straight lines, Euclidean distance; `walkTilesPerDay` renamed `walkUnitsPerDay`; `homeTile` becomes `homePoint`. Phase 2 (C1): path graph + A*; a path speed factor (1.6 was trialled) is reserved for that work and is not a current setting.

### 2.8 Commands
`drawPath`, `removePath`, `markPlot {x,y}`, `removePlot`, `placeBuilding {kind,x,y,rot,house?}`, `cancelSite`.

### 2.9 Save version 6 and migration
Nodes +0.5; pond/clay masks to polygons (marching squares + Chaikin); street tiles to chains to Paths (RDP 0.1); plots to OBBs; buildings to centre + facing rot with one pad each; drop `map.tiles`. Tested with a frozen v5 fixture.

### 2.10 balance.json additions
`paths` (width 1.1, softEdge 0.22, sampleStep 0.25, minSpacing 0.25, leash 0.6, simplifyEpsilon 0.12, snapRadius 0.8, minLength 1, maxPoints 200), `placement` (rotationStep, alignToPath, gap, pathClearance, cancelRefund, nodeRadius, reach, nearForestTrees, plot), `map.regionVertices`, `spatial.cell`, `nav.joinRadius`.

## 3. View

- **Ground (`ground.ts`):** keep the canvas texture; replace per-tile kinds with per-pixel layer buffers splatted over each feature's bounding box: pond/clay signed distance, forest density from trees, path distance/along with soft noisy coverage, garden rows. Dirty updates become a rect diff over feature keys.
- **Path preview ribbon (`pathRibbon.ts`):** two vertices per sample at +-normal*width/2 plus a soft outer pair at alpha 0; lifted 0.03 above terrain; mitres clamped; green when valid, red past the cut index. Preview only; committed paths are painted into the ground.
- **Drag smoothing (`pathInput.ts`, pure):** lazy-brush leash, spacing filter, RDP, end snapping, spline, resample, cut at first invalid sample. Esc cancels, Shift gives a straight segment.
- **Picking:** `groundPointAt` returns floats; trees pick by `nodeId`.
- Other consumers (`buildings.ts`, `crops.ts`, `nature.ts`, `grass.ts`, `stones.ts`, `bushes.ts`, `positions.ts`, `VillageView.tsx`) move to centre + rot; `painting.ts` is deleted.

## 4. UI

Build menu: "Street" becomes "Path" (drag to draw), "House plot" click beside a path, buildings show `hasSpot`, new Remove tool. `Tool = path | plot | remove | building{kind, house?, rot}`. R/Q/E rotate by 15 degrees.

## 5. Work packages (TDD; tests colocated)

### Phase A: pure libraries (parallel, new files only)
- **A1 geom** `src/sim/geom.ts`: closestOnSegment, pointInPolygon, distanceToPolygon, obbCorners, obbOverlap (SAT), obbCircleOverlap, obbPolylineDistance, polygonArea, aabbOfObb.
- **A2 spline** `src/sim/spline.ts`: centripetal Catmull-Rom, resample, rdp, polylineLength, nearestOnPolyline.
- **A3 regions** `src/sim/regions.ts`: blobPolygon, maskToPolygons, Chaikin.
- **A4 path splat** `src/view/pathSplat.ts`: splatPaths, coverage.
- **A5 ribbon** `src/view/pathRibbon.ts`: ribbonGeometry.
- **A6 drag input** `src/view/pathInput.ts`: leash smoothing, snapEnds, Shift mode, truncateAt.

### Phase B: switch sim and view (serial)
- **B1** float nodes (+ save v6, node +0.5).
- **B2** regions as polygons.
- **B3** paths (sim, commands, villagePlan, ground layer, path tool + ribbon, UI).
- **B4a** free buildings and plots (sim). **B4b** free buildings (view and UI).
- **B5** delete tiles; dirty-rect rewrite.
- **B6** docs and cleanup (README, game-design, CLAUDE.md).

### Phase C: optional
C1 navigation (path graph + A*), C2 path carving + edge stones, C3 spatial index.

## 6. Risks
Test churn (about 20 files use tile coordinates; add a `testPose` helper), float determinism (round inputs, avoid float-keyed Map order), migration fidelity (fixtures for straight, bent, T streets), placement feel (alignToPath, plot snapping), live trees now block buildings (stumps cleared on placement; confirm against design doc), performance (`hasSpot`, forest density repaint), visual match of forest floor with hill woods.

## 7. Docs to update
README.md (Build bullet, controls), docs/game-design.md (world generation, village layout, new "Free map" section, roadmap), CLAUDE.md (new sim modules; "no grid").
