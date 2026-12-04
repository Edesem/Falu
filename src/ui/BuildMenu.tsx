import { useMemo, useState } from 'react';
import balance from '../sim/balance.json';
import { canAfford, hasSpots } from '../sim/building';
import { effectiveBuildingCost } from '../sim/cultures';
import { BUILDING_KINDS, DEFAULT_HOUSE, SHUTTER_COLOURS, type HouseOptions } from '../sim/map';
import { RULES, isUnlocked, ruleProgress, type Unlockable } from '../sim/unlocks';
import { BUILDING_LABELS, fmtCost } from './labels';
import { useUi } from './uiState';
import { useGame } from './useGame';


export function BuildMenu() {
  const { state, version } = useGame();
  // Where there is room is asked once per change of the store, not once per render.
  const room = useMemo(() => {
    return hasSpots(state, BUILDING_KINDS);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the store mutates `state` in place; `version` says it changed
  }, [version]);
  const { tool, setTool } = useUi();
  const [house, setHouseState] = useState<HouseOptions>(DEFAULT_HOUSE);
  // Keep a house tool that is already picked in step with the choices.
  const setHouse = (next: HouseOptions) => {
    setHouseState(next);
    if (tool?.type === 'building' && tool.kind === 'house') setTool({ ...tool, house: next });
  };
  const progressText = (what: Unlockable) => {
    const rule = RULES.find((r) => r.building === what);
    return rule ? ruleProgress(state, rule).map((p) => `${p.text}: ${p.have}/${p.need}`).join(', ') : '';
  };
  const pathLocked = !isUnlocked(state, 'street');
  const active = (k: string) =>
    tool?.type === 'building' ? tool.kind === k : tool?.type === k;

  return (
    <section className="panel build">
      <h2>Build</h2>
      <div className="tools">
        <button
          aria-pressed={active('path')}
          disabled={pathLocked}
          title={pathLocked ? progressText('street') : 'Drag to draw a path'}
          onClick={() => setTool(active('path') ? null : { type: 'path' })}
        >
          Path
        </button>
        <button aria-pressed={active('plot')} onClick={() => setTool(active('plot') ? null : { type: 'plot' })}>
          House plot
        </button>
        <button
          aria-pressed={active('plant')}
          title={`Plant a sapling for ${balance.nodes.plant.cost.wood} wood; it can be cut after ${balance.nodes.plant.cuttableYears} years`}
          onClick={() => setTool(active('plant') ? null : { type: 'plant' })}
        >
          Plant trees
        </button>
        <button aria-pressed={active('remove')} onClick={() => setTool(active('remove') ? null : { type: 'remove' })}>
          Remove
        </button>
      </div>
      {pathLocked && <small className="unlock-hint">Paths: {progressText('street')}</small>}
      <ul className="buildlist">
        {BUILDING_KINDS.map((kind) => {
          const cost = effectiveBuildingCost(state, kind, kind === 'house' ? house : undefined);
          const locked = !isUnlocked(state, kind);
          return (
            <li key={kind} data-testid={`build-${kind}`} className={locked ? 'locked' : undefined}>
              <button
                aria-pressed={active(kind)}
                disabled={locked || (!canAfford(state, cost) && !active(kind))}
                onClick={() => setTool(active(kind) ? null : { type: 'building', kind, rot: 0, house: kind === 'house' ? house : undefined })}
              >
                {BUILDING_LABELS[kind]}
              </button>{' '}
              {locked ? (
                <small className="unlock-hint">{progressText(kind)}</small>
              ) : (
                <small>
                  {fmtCost(cost)} · {room[kind] ? 'room to build' : 'no room yet'}
                </small>
              )}
            </li>
          );
        })}
      </ul>
      <fieldset className="house-options">
        <legend>House</legend>
        <label>
          Size{' '}
          <select aria-label="Size" value={house.size} onChange={(e) => setHouse({ ...house, size: e.target.value as HouseOptions['size'] })}>
            <option value="small">Small (5)</option>
            <option value="large">Large (8)</option>
          </select>
        </label>
        <label>
          Roof{' '}
          <select aria-label="Roof" value={house.roof} onChange={(e) => setHouse({ ...house, roof: e.target.value as HouseOptions['roof'] })}>
            <option value="thatch">Thatch</option>
            <option value="shingle">Shingle</option>
          </select>
        </label>
        <label>
          <input type="checkbox" checked={house.porch} onChange={(e) => setHouse({ ...house, porch: e.target.checked })} /> Porch
        </label>
        <span className="shutters">
          {SHUTTER_COLOURS.map((c) => (
            <button
              key={c}
              aria-label={`Shutters ${c}`}
              aria-pressed={house.shutters === c}
              style={{ background: c }}
              onClick={() => setHouse({ ...house, shutters: c })}
            />
          ))}
        </span>
      </fieldset>
      {tool?.type === 'path' && <p className="hint">Drag to draw a path. Hold Shift for a straight line. Esc to stop.</p>}
      {tool?.type === 'plot' && <p className="hint">Click beside a path to mark a plot. Esc to stop.</p>}
      {tool?.type === 'plant' && <p className="hint">Click open meadow to plant a sapling ({balance.nodes.plant.cost.wood} wood each). It can be cut after {balance.nodes.plant.cuttableYears} years. Esc to stop.</p>}
      {tool?.type === 'building' && <p className="hint">Click the map to place. R or E turns it right, Q left (Alt+wheel too). Esc to stop.</p>}
      {tool?.type === 'remove' && <p className="hint">Click a path, an empty plot or an unfinished site to remove it. Esc to stop.</p>}
    </section>
  );
}
