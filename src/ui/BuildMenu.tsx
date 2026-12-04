import { useState } from 'react';
import { canAfford, hasSpot } from '../sim/building';
import { effectiveBuildingCost } from '../sim/cultures';
import { BUILDING_KINDS, DEFAULT_HOUSE, SHUTTER_COLOURS, type HouseOptions } from '../sim/map';
import { RULES, isUnlocked, ruleProgress, type Unlockable } from '../sim/unlocks';
import { BUILDING_LABELS, fmtCost } from './labels';
import { useUi } from './uiState';
import { useGame } from './useGame';


export function BuildMenu() {
  const { state, version } = useGame();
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
      </div>
      {pathLocked && <small className="unlock-hint">Paths: {progressText('street')}</small>}
      <ul className="buildlist">
        {BUILDING_KINDS.map((kind) => {
          const cost = effectiveBuildingCost(state, kind, kind === 'house' ? house : undefined);
          const locked = !isUnlocked(state, kind);
          const room = !locked && hasSpot(state, kind, version);
          return (
            <li key={kind} data-testid={`build-${kind}`} className={locked ? 'locked' : undefined}>
              <button
                aria-pressed={active(kind)}
                disabled={locked || (!canAfford(state, cost) && !active(kind))}
                onClick={() => setTool(active(kind) ? null : { type: 'building', kind, house: kind === 'house' ? house : undefined })}
              >
                {BUILDING_LABELS[kind]}
              </button>{' '}
              {locked ? (
                <small className="unlock-hint">{progressText(kind)}</small>
              ) : (
                <small>
                  {fmtCost(cost)} · {room ? 'room to build' : 'no room'}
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
      {tool && tool.type !== 'path' && <p className="hint">Click the map to place. Esc to stop.</p>}
    </section>
  );
}
