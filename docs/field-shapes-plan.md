# Free-shape fields: implementation plan

Status: approved for building. Branch `feat/free-shape-fields`, one PR.

## 0. What the player gets

- Draw a field in any shape: click its corners, or press and drag for a quick rectangle.
- The number of farmers follows the size: one place per 112.5 m² (today's 225 m² square keeps its 2 places).
- Draw next to, or over, a field to make it bigger. When the new part is ready the two become **one** field: one soil surface, one set of furrows, one card, no seam.
- Cut any part away by drawing over it, or remove the whole field.
- Old saves keep their square fields, which can be extended and cut like any other.

**Not in this change:** dragging single corners of a finished field, crop kinds, other buildings with free shapes. Never add tile logic.

## 1. Data (`src/sim/map.ts`, new `src/sim/fieldShape.ts`)

A field stays a `Building` of kind `field`, so sites, builders, jobs, saves and credit keep working. One new optional member:

```ts
/** A field's outline in world units: the outer ring first, then any holes. Absent: the plain box (older saves, `placeBuilding`). Replaced, never edited in place. */
shape?: Pt[][];
```

- `x, y, rot, w, h` stay as the **tight box round the shape** in the direction of the furrows (`rot`). Every broad check by box therefore stays right, only too cautious; section 3 lists the checks that must ask the real shape.
- No save version bump: a missing `shape` means the box. Coordinates are rounded to a thousandth.
- 1 unit = 5 m, so 1 square unit = 25 m².

`fieldShape.ts` is pure geometry plus small queries, no state changes:

| Function | Does |
|---|---|
| `ringsOf(b)` | `shape`, or the box's four corners as one ring |
| `shapeArea(rings)` | outer area minus holes |
| `inShape(p, rings)` / `shapeDistance(p, rings)` | even-odd test; signed distance (negative inside), over all rings |
| `boxRound(rings, rot)` | the tight box for a furrow direction |
| `furrowDirection(ring)` | direction of the longest edge |
| `joinShapes(a, b)` / `cutShape(a, tool)` | union and difference; return a list of shapes, each `Pt[][]` |
| `tidyShape(rings)` | round, drop repeated and in-line corners, drop slivers |
| `shapeProblem(points)` | fewer than 3 corners, edges that cross, or too small |

Use the `polygon-clipping` package (MIT) for union and difference. It is unreliable on edges that nearly touch, so **weld first**: a corner of one shape within `weld` of the other's corner takes its place; a corner within `weld` of the other's edge is inserted into that edge. Shared borders then have identical corners and dissolve completely. If the package still throws, catch it and refuse with a readable reason; never lose a field.

## 2. Rules (`balance.json`, new `src/sim/fields.ts`)

Numbers go in `balance.fields`. A standard field is `buildings.field.size` (9 square units), `cost` 30 wood, 60 build points, 2 farmers; everything below is derived from it.

```json
"fields": { "minArea": 4.5, "minPiece": 0.5, "weld": 0.06, "snap": 0.6, "joinReach": 0.06, "maxCorners": 40 }
```

**Worker places:** `places = max(1, round(area / 4.5))`. Not cut off.

**Land limits the harvest:** a field with `k` farmers gives each of them `min(1, (area / 4.5) / k)` of a full day's output. So a 290 m² field has 3 places and yields 2.6 farmers' worth. Put this factor in one place (`landShare(state, villager)`) and multiply it into `workerOutputMultiplier` for farmers, so daily production, rounds, grain and every forecast agree. With no field at all it is 1, as today.

**Sharing out farmers** (`workShare.ts`): each farmer in turn goes to the finished field with a free place and the most land left per farmer; when all places are taken, carry on by land per farmer. Two standard fields must give exactly the assignment they give today.

**Capacity:** `jobCapacity(state, 'farmer')` is the sum of the fields' places.

**Cost and work** scale with the *new* area: `ceil(cost * area / 9)` after the usual discounts, build points `60 * area / 9`. Building points for a site come from `b.required`, never recomputed from the kind.

### Commands

- `drawField { points }`: start a field or an extension.
  1. `shapeProblem`; take the drawn shape minus every existing field and field site. Nothing left: "That is a field already".
  2. A remainder that touches a field (within `joinReach`) must be at least `minPiece`; one standing alone at least `minArea`. Smaller remainders are dropped; if all are, refuse and give the size needed.
  3. Check the ground of what is left (section 3) and the cost. One site per remaining piece, all or nothing.
  4. A site is a normal unfinished building with the piece as `shape`. The old field goes on being farmed meanwhile.
- **Finishing** (`markBuilt`): merge the new part with every *finished* field it touches. The **largest** keeps its id, `rot` and `built`; the others are removed and their pads' `ownerId` passes to it. Areas add up exactly. Anything that holds a removed id (tasks, selection) must cope.
- `cutField { points }`: take the shape away from every field and field site under it.
  - Pieces smaller than `minPiece` go too. If a field falls into several pieces the largest keeps the id and the others become fields of their own. A cut in the middle leaves a hole, which is allowed.
  - Wood comes back for the area removed at `placement.cancelRefund`, from what was paid or, for a field that has no `paid`, the plain price. `paid` is reduced to match, so redrawing and cutting in turn can never make wood. On an unfinished site scale `required` and `progress` by the area kept.
  - Farmers beyond the places left become idle, the least productive first, with one log line saying how many.
  - Nothing under it: "There is no field there".
- `removeField { buildingId }`: the same for the whole field.
- `placeBuilding` with kind `field` keeps working (scripts and tests use it) and still makes a plain box.
- Fields can no longer be moved or turned: refuse with "Redraw the field instead" and hide those buttons. A move already under way in an old save must still finish or be called off.

**Deeds and goals.** The mill asks for 3 fields built and a goal says "Sow 1 more field". Fields now merge, so count land: when a field is finished, `built.field = max(built.field, floor(finished area / 9))`. Three squares still give 3. Say "field's worth of land (225 m²)" in both texts.

## 3. Everything that asks about a building's box

Use the box for a quick pass, then the real shape for fields:

- `building.ts`: `siteProblem` (water, buildings, plots, paths, places, neighbours, nodes, fog, map edge) needs a version for a shape. Test edges *and* containment: a tree wholly inside a big field and a field wholly round a house must both be caught. A house may stand in a hole or in the empty corner of an L. Also `clearBareBushes`, `occupied`, `withoutBlockers`, `endOrdersInside`.
- `world.ts` (`isOpenGround` and the query above it), `paths.ts`, `neighbourSites.ts`, `sites.ts`, `orders.ts` (stays and orders inside), `pathfinding.ts` `blockedAt`, `solid.ts`.
- `slots.ts` `slotPoint`: standing places spread over the shape, clear of its edge, the same for the same slot. A field without `shape` keeps today's places exactly.
- View: `minimapRender.ts`, `removeTarget.ts`, `groundFeatures.ts`, `grassLand.ts`, `workFocus.ts`, the selection ring in `VillageView.tsx`.
- Caches: `turnKey` (`map.ts`), the `hasSpot` key, the path-world key, `poseKey` and `buildingKey` must all change when a shape does.

**Walking:** add `field` to `WALK_OVER`, so a big field is not a wall across the village. People may cross but still may not be sent to stand there, as with the clay pit.

**Ground:** a field with a `shape` gets no levelled pad; it follows the slope. Fields that have a pad keep it.

## 4. How it looks (`src/view/crops.ts`)

- Soil: a lattice over the box in the furrows' direction, keeping only what lies in the shape. The soft rim comes from `shapeDistance`, so there is a rim round the outside and holes only, never where two parts joined. Move the outermost vertices onto the edge so borders are not jagged.
- Furrows and plants run in one direction (`rot`) and are seeded from **world position**, not from the box or the id, so extending a field does not shuffle what already grew.
- Every soil vertex and plant sits on `terrainHeight` at its own spot (relative to the group's height).
- Plants, edge flowers and stooks only inside the shape; flowers follow the outline. Keep today's density for a standard field, and cap plants per field (24,000) by thinning evenly.
- A field without `shape`, including those of neighbouring villages, must look as it does today apart from following the slope.
- A site shows pegs and string round its outline, then fills with crops as the work goes on.

## 5. Drawing it (`uiState.tsx`, `VillageView.tsx`, new `src/view/fieldDraft.ts`, `src/ui/FieldBar.tsx`)

- New tool `{ type: 'field', mode: 'add' | 'cut' }`. The Build menu's Field entry picks it (add) instead of the building tool.
- **Click** sets a corner; clicking the first corner, double-click or Enter closes the shape. **Press and drag** makes a rectangle, turned to the field or path edge nearest its start. Backspace takes back the last corner. Esc drops the draft first, and only then puts the tool away.
- **Snapping** (`snap`): to a field's corner, else to its edge. Shown by a dot.
- Preview: outline and fill on the ground, green or red. A small readout says, for example, `290 m² · 3 farmers · 39 wood`, or why it cannot go there. When cutting: what goes and what comes back.
- Put the draft's logic (points, snapping, closing, rectangle) in `fieldDraft.ts` as plain, tested code; `VillageView` only passes events in and draws the result. The preview must use the same sim function that the command uses (`planField`, `planCut`), so what is shown is what happens.
- Phones: tap for corners, one finger draws (as for the path tool: see `touchesFor`), two move the map. `FieldBar` has Finish, Undo and Cancel, and switches between Add and Cut.
- The tool stays in hand after a field is drawn, so a second part can follow.
- The field's card shows area, farmers and places, and how well the land is used, with buttons **Extend**, **Cut away** and **Remove field** (asks first, in the way the game already asks).

## 6. Order of work

Test first in each step, one commit or more per step, all in one PR.

1. `fieldShape.ts`: geometry, welding, union and difference.
2. `fields.ts` rules: places, land share, sharing out, capacity.
3. Commands, site checks, merging on completion, cutting, deeds.
4. Section 3's queries, walking, caches, save and load.
5. Crops and soil.
6. The tool, preview, bar and card.
7. `docs/game-design.md`, `README.md` and the architecture notes in `CLAUDE.md`.

## 7. Tests that must exist

- A standard square: 2 places, and the same food, grain and cost as before. The pacing, first-winter and ten-year tests pass **unchanged**.
- Places at 4.5, 6.7, 6.8, 9, 11.6 and 36 square units; land share at 11.6 with 1, 2 and 3 farmers.
- Two parts sharing a whole edge, part of an edge, a slanted edge, and overlapping: one field, one ring, area is the sum (within 0.01), no leftover seam corners.
- Extending one field that touches two others joins all three. Parts that touch only an unfinished site join when both are done, in either order.
- Cut an edge, a corner, the middle (hole), right across (two fields), everything. Extend over a hole to fill it.
- Draw, cut and redraw many times: the wood never exceeds the start.
- A tree inside, a house inside, a path across and water are each refused; a house in the corner of an L is fine.
- A walk goes through a field; farmers stand inside the shape; surplus farmers become idle.
- Save and load keep the shape; the old-save fixtures load and their fields can be extended.
- 200 random draws and cuts from a seed: no exception, no negative area, no edges that cross.
- `fieldDraft`: closing, undo, snapping, rectangle, Esc. `FieldBar` and the card in jsdom.
- Drive the real game in the browser: draw an L, extend it, cut it, and look at screenshots in summer and autumn, on a slope too.
