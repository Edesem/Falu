# Blender assets

Models for the game are built from code, so they can be changed by editing a script and re-running it.

## Long house (`longhouse.py`)

A traditional whitewashed long house with a steep thatched roof, a boarded gable with carved edge boards and a posted porch. Output: `public/models/longhouse.glb` (about 5,700 triangles, 8 materials).

```bash
python3.13 -m venv /tmp/bpy-venv
/tmp/bpy-venv/bin/pip install bpy numpy      # Blender as a Python package, about 430 MB
/tmp/bpy-venv/bin/python -I tools/blender/longhouse.py -- public/models/longhouse.glb
```

- The script uses the game's axes (x across, up, z along the house, street gable towards -z) and the game's units. The exporter turns this into the usual glTF Y-up.
- One mesh per material, named `plaster`, `plinth`, `thatch`, `darkwood`, `wood`, `glass`, `shutters`, `stone`. The game can swap these for its own materials (seasons, house wash colour, shutter colour, lit windows).
- The thatch colour is baked into vertex colours, so the file looks right on its own.
- An empty called `smoke` marks where chimney smoke rises.
- `src/view/longhouseModel.test.ts` checks the file fits a house plot, stays cheap and keeps these names.

The model is not yet used by the game's houses (`src/view/buildings.ts` still builds them in code). Using it needs a decision on how house size, porch, wash colour and upgrades map onto a fixed model.
