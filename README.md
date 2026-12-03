# Falu
Transylvanian village builder

A small village-building game set in Transylvania around 1800.
This is the MVP: one village, two years, families, winter and a harvest festival.

## Develop

```bash
npm install
npm run dev        # play in the browser
npm test           # unit tests (Vitest)
npm run lint
npm run typecheck
```

## Layout

- `src/sim/` — the simulation: plain TypeScript, no graphics, fully unit tested.
  Every balance number lives in `src/sim/balance.json`.
- `src/ui/` — React panels. They read game state and send commands.
- `src/view/` — the three.js 3D view.
