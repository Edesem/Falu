import { useState } from 'react';
import { canAfford, freeSpots } from '../sim/building';
import { effectiveBuildingCost } from '../sim/cultures';
import { BUILDING_KINDS, DEFAULT_HOUSE, type HouseOptions } from '../sim/map';
import { BUILDING_LABELS, fmtCost } from './labels';
import { useUi } from './uiState';
import { useGame } from './useGame';

const SHUTTERS = ['#3b6ea5', '#2f7d4f', '#a83a32', '#6b4f2a'];

export function BuildMenu() {
  const { state } = useGame();
  const { tool, setTool, notice } = useUi();
  const [house, setHouseState] = useState<HouseOptions>(DEFAULT_HOUSE);
  // Keep a house tool that is already picked in step with the choices.
  const setHouse = (next: HouseOptions) => {
    setHouseState(next);
    if (tool?.type === 'building' && tool.kind === 'house') setTool({ ...tool, house: next });
  };
  const active = (k: string) =>
    tool?.type === 'building' ? tool.kind === k : tool?.type === k;

  return (
    <section className="panel build">
      <h2>Build</h2>
      <div className="tools">
        <button aria-pressed={active('street')} onClick={() => setTool(active('street') ? null : { type: 'street' })}>
          Street
        </button>
        <button aria-pressed={active('plot')} onClick={() => setTool(active('plot') ? null : { type: 'plot' })}>
          House plot
        </button>
      </div>
      <ul className="buildlist">
        {BUILDING_KINDS.map((kind) => {
          const cost = effectiveBuildingCost(state, kind, kind === 'house' ? house : undefined);
          const spots = freeSpots(state, kind).length;
          return (
            <li key={kind} data-testid={`build-${kind}`}>
              <button
                aria-pressed={active(kind)}
                disabled={!canAfford(state, cost) && !active(kind)}
                onClick={() => setTool(active(kind) ? null : { type: 'building', kind, house: kind === 'house' ? house : undefined })}
              >
                {BUILDING_LABELS[kind]}
              </button>{' '}
              <small>
                {fmtCost(cost)} · {spots} spots
              </small>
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
          {SHUTTERS.map((c) => (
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
      {tool && <p className="hint">Click the map to place. Esc to stop.</p>}
      {notice && <p className="notice">{notice}</p>}
    </section>
  );
}
