# Blender assets

Models for the game are built from code, so they can be changed by editing a script and re-running it.

## Shared helpers (`longhouse.py`)

The game no longer draws the long house this script made (houses are built in code, `src/view/house/`), but `villagehall.py` takes its helpers from it: `G`, `Parts`, `mix` and `srgb`. Keep the file for those.

To run a script, Blender is needed as a Python package (the version the models were built with, about 430 MB):

```bash
python3.13 -m venv /tmp/bpy-venv
/tmp/bpy-venv/bin/pip install bpy==5.3.1 numpy
```

## Village hall (`villagehall.py`)

The village's barn and the three buildings it grows into, one per tier: a log barn with a thatched roof, a boarded village barn, a whitewashed village hall and a town hall with a clock tower. Output: `public/models/villagehall.glb` (about 9,600 to 14,700 triangles a building).

```bash
/tmp/bpy-venv/bin/python -I tools/blender/villagehall.py -- public/models/villagehall.glb
```

- The script uses the game's axes (x across, up, z along the building, street side towards -z) and the game's units; the exporter turns this into the usual glTF Y-up. All four stand in the same footprint, 2.6 by 2.0 (`villageHall.size` in `balance.json`).
- Meshes are named `tier<N>_<material>`; `villageHall()` in `src/view/buildings.ts` gives each material name its look. Thatch, shingle, tile, boards and stonework carry their colours in the vertices.
- If you change a door's height (`DOOR_H`), update `HALL_DOORS` in `src/view/hallModel.ts`.
- `src/view/hallModel.test.ts` checks the size, the doors, the cost and that each tier is taller than the last.
