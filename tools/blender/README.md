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
- The thatch colour is baked into vertex colours, so the file looks right on its own.
- An empty called `smoke` marks where chimney smoke rises.
- `src/view/longhouseModel.test.ts` checks the file fits a house plot, stays cheap and keeps these names.

The script checks that no porch post stands in front of a door or window, and stops with a message if one does.

The model is not yet used by the game's houses (`src/view/buildings.ts` still builds them in code). Using it needs a decision on how house size, porch, wash colour and upgrades map onto a fixed model.

When it is wired in, mind the plot: the model runs from z=-0.53 to +0.44, while `house()` shifts the body by -0.06 and puts the street fence at z=-0.49. Centre the model or shorten its front overhang then, and tighten the footprint check in the test to the real clearance.
