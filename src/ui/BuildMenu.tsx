import { useEffect, useMemo, useRef, useState } from 'react';
import balance from '../sim/balance.json';
import { canAfford, hasSpots } from '../sim/building';
import { effectiveBuildingCost } from '../sim/cultures';
import { BUILDING_KINDS, DEFAULT_HOUSE, SHUTTER_COLOURS, type BuildingKind, type HouseOptions } from '../sim/map';
import { cachedBuildingPreview, requestBuildingPreview } from '../view/buildingPreview';
import { BUILD_CATEGORIES, type BuildEntry } from './buildCategories';
import { RULES, isUnlocked, ruleProgress, type Unlockable } from '../sim/unlocks';
import { BUILDING_LABELS, fmtCost } from './labels';
import { useUi } from './uiState';
import { useGame } from './useGame';

const TOOL_INFO = {
  plot: { label: 'House plot', icon: '🏡', title: 'Mark a plot for a house' },
  path: { label: 'Path', icon: '🛤', title: 'Drag to draw a path' },
  plant: { label: 'Plant trees', icon: '🌱', title: '' },
  remove: { label: 'Remove', icon: '🧹', title: 'Remove a path, an empty plot or an unfinished site' },
} as const;

const KIND_ICONS: Record<string, string> = {
  house: '🏠', field: '🌾', woodcutterHut: '🪓', reedBed: '🌿', clayPit: '🧱',
  storehouse: '📦', green: '🌳', quarry: '⛏', gatherersHut: '🧺', spinningHouse: '🧵',
};

/** The building's picture, drawn after the render; the icon shows until it is ready. */
function BuildingThumb({ kind, house }: { kind: BuildingKind; house?: HouseOptions }) {
  const [picture, setPicture] = useState<string | null>(() => cachedBuildingPreview(kind, house) ?? null);
  useEffect(() => {
    let live = true;
    const known = cachedBuildingPreview(kind, house);
    if (known !== undefined) setPicture(known);
    void requestBuildingPreview(kind, house).then((url) => live && setPicture(url));
    return () => {
      live = false;
    };
  }, [kind, house]);
  return <Thumb id={kind} icon={KIND_ICONS[kind] ?? '🏠'} picture={picture} />;
}

/** A picture of the building as it will stand, or an icon where the browser cannot draw one. */
function Thumb({ id, icon, picture }: { id: string; icon: string; picture: string | null }) {
  return picture ? (
    <img className="thumb" data-testid={`thumb-${id}`} src={picture} alt="" draggable={false} />
  ) : (
    <span className="thumb icon" data-testid={`thumb-${id}`} aria-hidden="true">
      {icon}
    </span>
  );
}

export function BuildMenu() {
  const { state, version } = useGame();
  // Where there is room is asked once per change of the store, not once per render.
  const room = useMemo(() => {
    return hasSpots(state, BUILDING_KINDS);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the store mutates `state` in place; `version` says it changed
  }, [version]);
  const { tool, setTool, buildCategory: category, setBuildCategory: setCategory } = useUi();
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

  const current = BUILD_CATEGORIES.find((c) => c.id === category) ?? BUILD_CATEGORIES[0];
  const hint =
    tool?.type === 'path' ? 'Drag to draw a path. Hold Shift for a straight line. Esc to stop.'
    : tool?.type === 'plot' ? 'Click beside a path to mark a plot. Esc to stop.'
    : tool?.type === 'plant' ? `Click open meadow to plant a sapling (${balance.nodes.plant.cost.wood} wood each). It can be cut after ${balance.nodes.plant.cuttableYears} years. Esc to stop.`
    : tool?.type === 'building' ? 'Click the map to place. R or E turns it right, Q left (Alt+wheel too). Esc to stop.'
    : tool?.type === 'remove' ? 'Click a path, an empty plot or an unfinished site to remove it. Esc to stop.'
    : '';

  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const onTabKey = (e: React.KeyboardEvent, i: number) => {
    const last = BUILD_CATEGORIES.length - 1;
    const to = e.key === 'ArrowRight' ? (i === last ? 0 : i + 1) : e.key === 'ArrowLeft' ? (i === 0 ? last : i - 1) : e.key === 'Home' ? 0 : e.key === 'End' ? last : -1;
    if (to < 0) return;
    e.preventDefault();
    setCategory(BUILD_CATEGORIES[to].id);
    tabRefs.current[to]?.focus();
  };

  const card = (entry: BuildEntry) => {
    if (entry.type !== 'building') {
      const info = TOOL_INFO[entry.type];
      const locked = entry.type === 'path' && pathLocked;
      const title =
        entry.type === 'plant' ? `Plant a sapling for ${balance.nodes.plant.cost.wood} wood; it can be cut after ${balance.nodes.plant.cuttableYears} years` : locked ? progressText('street') : info.title;
      return (
        <li key={entry.type} data-testid={`build-${entry.type}`} className={locked ? 'card locked' : 'card'}>
          <button aria-pressed={active(entry.type)} disabled={locked} title={title} onClick={() => setTool(active(entry.type) ? null : { type: entry.type })}>
            <Thumb id={entry.type} icon={info.icon} picture={null} />
            <span className="name">{info.label}</span>
          </button>
          {locked && <small className="unlock-hint">Paths: {progressText('street')}</small>}
        </li>
      );
    }
    const kind = entry.kind;
    const cost = effectiveBuildingCost(state, kind, kind === 'house' ? house : undefined);
    const locked = !isUnlocked(state, kind);
    return (
      <li key={kind} data-testid={`build-${kind}`} className={locked ? 'card locked' : 'card'}>
        <button
          aria-pressed={active(kind)}
          disabled={locked || (!canAfford(state, cost) && !active(kind))}
          onClick={() => setTool(active(kind) ? null : { type: 'building', kind, rot: 0, house: kind === 'house' ? house : undefined })}
        >
          <BuildingThumb kind={kind} house={kind === 'house' ? house : undefined} />
          <span className="name">{BUILDING_LABELS[kind]}</span>
        </button>
        {locked ? (
          <small className="unlock-hint">{progressText(kind)}</small>
        ) : (
          <small>
            {fmtCost(cost)} · {room[kind] ? 'room to build' : 'no room yet'}
          </small>
        )}
      </li>
    );
  };

  return (
    <section className="panel build">
      <header className="build-head">
        <h2>Build</h2>
        <div role="tablist" aria-label="What to build" className="build-tabs">
          {BUILD_CATEGORIES.map((c, i) => (
            <button
              key={c.id}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              role="tab"
              id={`build-tab-${c.id}`}
              aria-selected={c.id === current.id}
              aria-controls="build-panel"
              tabIndex={c.id === current.id ? 0 : -1}
              onKeyDown={(e) => onTabKey(e, i)}
              onClick={() => setCategory(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>
        <p className="hint">{hint}</p>
      </header>
      <div className="build-body">
        <ul className="buildlist" role="tabpanel" id="build-panel" aria-labelledby={`build-tab-${current.id}`}>
          {current.entries.map(card)}
        </ul>
        {current.id === 'homes' && (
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
                <button key={c} aria-label={`Shutters ${c}`} aria-pressed={house.shutters === c} style={{ background: c }} onClick={() => setHouse({ ...house, shutters: c })} />
              ))}
            </span>
          </fieldset>
        )}
      </div>
    </section>
  );
}
