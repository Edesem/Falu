# Blender assets

Models for the game are built from code, so they can be changed by editing a script and re-running it.

## Long house (`longhouse.py`)

A traditional whitewashed long house with a steep thatched roof, a boarded gable with carved edge boards and a posted porch. Output: `public/models/longhouse.glb` (about 5,700 triangles, 8 materials).

```bash
python3.13 -m venv /tmp/bpy-venv
/tmp/bpy-venv/bin/pip install bpy==5.3.1 numpy      # Blender as a Python package (the version the model was built with), about 430 MB
/tmp/bpy-venv/bin/python -I tools/blender/longhouse.py -- public/models/longhouse.glb
```

- The script uses the game's axes (x across, up, z along the house, street gable towards -z) and the game's units. The exporter turns this into the usual glTF Y-up.
- One mesh per material, named `plaster`, `plinth`, `thatch`, `darkwood`, `wood`, `glass`, `shutters`, `stone`. The game can swap these for its own materials (seasons, house wash colour, shutter colour, lit windows).
- `plaster`, `plinth` and `stone` carry box-projected texture coordinates (`TEXTURE_SIZE`), so the game can lay the same textures on them as on a plain house.
- The thatch colour is baked into vertex colours, so the file looks right on its own.
- Empties mark spots for the game: `smoke` (where chimney smoke rises), `wall_top` (how high the walls go, for the builders' scaffold) and `window_front_0`, `window_right_1`, ... (just outside each window, where flower boxes hang).
- `src/view/longhouseModel.test.ts` checks the file fits a house plot, stays cheap and keeps these names.

The script checks that no porch post, on any side, stands in front of a door or window, and stops with a message if one does.

## Village hall (`villagehall.py`)

The village's barn and the three buildings it grows into, one per tier: a log barn with a thatched roof, a boarded village barn, a whitewashed village hall and a town hall with a clock tower. Output: `public/models/villagehall.glb` (about 9,600 to 14,700 triangles a building).

```bash
/tmp/bpy-venv/bin/python -I tools/blender/villagehall.py -- public/models/villagehall.glb
```

- Same axes and units as the long house. All four stand in the same footprint, 2.6 by 2.0 (`villageHall.size` in `balance.json`).
- Meshes are named `tier<N>_<material>`; `villageHall()` in `src/view/buildings.ts` gives each material name its look. Thatch, shingle, tile, boards and stonework carry their colours in the vertices.
- If you change a door's height (`DOOR_H`), update `HALL_DOORS` in `src/view/hallModel.ts`.
- `src/view/hallModel.test.ts` checks the size, the doors, the cost and that each tier is taller than the last.

## In the game

Houses with a porch and a thatched roof use this model (`src/view/longHouse.ts`, `house()` in `src/view/buildings.ts`); the design is in `docs/game-design.md` ("The long house"). The game restyles the parts by their material names and reads the `smoke` and `window_*` markers, so keep those names when changing the script. The game puts the model 0.03 further back in the plot (`LONG_HOUSE.shiftZ` in `longHouse.ts`), so its front roof edge reaches no further than the plain house's porch roof. If you change the walls (`HW`, `L`), update `LONG_HOUSE` in `longHouse.ts` to match; the wall height comes with the file. `longHouse.test.ts` measures the doors, so one too low for a grown-up fails there.
