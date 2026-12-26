import { useEffect, useMemo, useRef, useState } from 'react';
import balance from '../sim/balance.json';
import { canAfford, searchSpots } from '../sim/building';
import { effectiveBuildingCost, houseGrowthFactor } from '../sim/cultures';
import { SEASONS } from '../sim/calendar';
import type { GameState } from '../sim/state';
import { BUILDABLE_KINDS, DEFAULT_HOUSE, SHUTTER_COLOURS, type BuildingKind, type HouseOptions } from '../sim/map';
import { cachedBuildingPreview, requestBuildingPreview } from '../view/buildingPreview';
import { plotUnbuilt } from '../sim/sites';
import { BUILD_CATEGORIES, type BuildEntry } from './buildCategories';
import { deedProgress, isUnlocked, nodeGranting, nodeState, UNLOCK_NAMES, type Unlockable } from '../sim/progression';
import { BUILDING_LABELS, fmtCost } from './labels';
import { isTouchFirst } from './device';
import { Icon, type IconName } from './icons';
import { fieldTool } from '../view/fieldDraft';
import { DRAWN_NAMES, isDrawn, standardArea } from '../sim/fieldShape';
import { PixelSelect, type PixelOption } from './PixelSelect';
import { useUi } from './uiState';
import { useGame } from './useGame';

const SIZES: PixelOption<HouseOptions['size']>[] = [{ value: 'small', label: 'Small (5)' }, { value: 'large', label: 'Large (8)' }];
const ROOFS: PixelOption<HouseOptions['roof']>[] = [{ value: 'thatch', label: 'Thatch' }, { value: 'shingle', label: 'Shingle' }];

const CLEAR_COST = fmtCost(balance.nodes.bush.clearCost);

const TOOL_INFO = {
  plot: { label: 'House plot', icon: 'plot', title: 'Mark a plot for a house' },
  path: { label: 'Path', icon: 'path', title: 'Drag to draw a path' },
  plant: { label: 'Plant trees', icon: 'plant', title: '' },
  remove: { label: 'Remove', icon: 'remove', title: `Remove a path, an empty plot, an unfinished site or a berry bush (${CLEAR_COST})` },
} as const satisfies Record<string, { label: string; icon: IconName; title: string }>;

/** Stands in for a building's picture until it is drawn: the icon of the work done there, or of the thing itself. */
export const KIND_ICONS: Record<BuildingKind, IconName> = {
  house: 'village', field: 'farmer', woodcutterHut: 'woodcutter', reedBed: 'reedCutter', clayPit: 'clayDigger',
  villageHall: 'hall', storehouse: 'stockpile', green: 'land', quarry: 'miner', gatherersHut: 'gatherer', spinningHouse: 'spinner',
  sheepfold: 'shepherd', embroideryWorkshop: 'embroiderer', cowshed: 'milker', dairy: 'cheesemaker', vineyard: 'vintner', goosePen: 'goose', pressHouse: 'barrel', saltWorks: 'saltBoiler', fishPond: 'pondKeeper', carverWorkshop: 'carver', orchard: 'fruitGrower', still: 'distiller', well: 'well', waysideCross: 'wayCross',
  bridge: 'bridge', bench: 'bench', flowerBed: 'flowers', fence: 'fence', noticeBoard: 'board', maypole: 'maypole', villageSign: 'sign', catholicChurch: 'church',
  reformedChurch: 'church', unitarianChurch: 'church', lutheranChurch: 'church', orthodoxChurch: 'church', greekCatholicChurch: 'church',
  mill: 'mill', bakery: 'baker',
};

/** The building's picture, drawn after the render; the icon shows until it is ready. */
export function BuildingThumb({ kind, house }: { kind: BuildingKind; house?: HouseOptions }) {
  const { state } = useGame();
  const name = kind === 'villageSign' ? state.villageName : '';
  const tier = kind === 'villageSign' ? state.progression.tier : 0;
  const sign = kind === 'villageSign' ? { name, tier } : undefined;
  const saxon = kind === 'house' && state.identity === 'saxon';
  const [picture, setPicture] = useState<string | null>(() => cachedBuildingPreview(kind, house, sign, saxon) ?? null);
  useEffect(() => {
    let live = true;
    const written = kind === 'villageSign' ? { name, tier } : undefined;
    const known = cachedBuildingPreview(kind, house, written, saxon);
    if (known !== undefined) setPicture(known);
    void requestBuildingPreview(kind, house, written, saxon).then((url) => live && setPicture(url));
    return () => {
      live = false;
    };
  }, [kind, house, name, tier, saxon]);
  return <Thumb id={kind} icon={KIND_ICONS[kind]} picture={picture} />;
}

/** A picture of the building as it will stand, or a pixel icon where there is none (a tool, or a browser that cannot draw). */
export function Thumb({ id, icon, picture }: { id: string; icon: IconName; picture: string | null }) {
  return picture ? (
    <img className="thumb" data-testid={`thumb-${id}`} src={picture} alt="" draggable={false} />
  ) : (
    <span className="thumb icon pixel" data-testid={`thumb-${id}`} aria-hidden="true">
      <Icon name={icon} size={36} />
    </span>
  );
}

/** The longest the room answer may lag a store change (villagers change nodes every few frames at speed). */
const ROOM_DELAY_MS = 300;
/** The longest one turn of the search may take, so frames keep coming while it runs. */
const ROOM_TURN_MS = 4;

/**
 * Where there is room to build; empty until the first answer. The search is heavy (a lattice of poses per kind), so
 * it never runs inside a render: it starts once the panel is up and takes short turns between frames.
 * After a store change it runs again, at most once per delay, and the last answer shows meanwhile.
 * A throttle, not a debounce: constant changes must not hold the scan off for ever.
 */
function useRoom(state: GameState, version: number): Partial<Record<BuildingKind, boolean>> {
  const [room, setRoom] = useState<Partial<Record<BuildingKind, boolean>>>({});
  const first = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The store changed during a scan, so another follows it. */
  const stale = useRef(false);
  const latest = useRef(state);
  latest.current = state;
  useEffect(() => {
    if (timer.current !== undefined) {
      stale.current = true;
      return;
    }
    const scan = () => {
      stale.current = false;
      const search = searchSpots(latest.current, BUILDABLE_KINDS);
      const turn = () => {
        const end = performance.now() + ROOM_TURN_MS;
        let step = search.next();
        while (!step.done && performance.now() < end) step = search.next();
        if (!step.done) {
          timer.current = setTimeout(turn, 0);
          return;
        }
        setRoom(step.value);
        timer.current = stale.current ? setTimeout(scan, ROOM_DELAY_MS) : undefined;
      };
      turn();
    };
    timer.current = setTimeout(scan, first.current ? 0 : ROOM_DELAY_MS);
    first.current = false;
  }, [state, version]);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      timer.current = undefined;
    },
    [],
  );
  return room;
}

const seasonsToCut = (years: number) => {
  const n = years * SEASONS.length;
  return `${n} ${n === 1 ? 'season' : 'seasons'}`;
};
const SAPLING_TIMES = `An oak can be cut after ${seasonsToCut(balance.nodes.plant.cuttableYears)}, a spruce (higher ground) after ${seasonsToCut(balance.nodes.tree.spruce.cuttableYears)}.`;

export function BuildMenu() {
  const game = useGame();
  const { state, version } = game;
  const room = useRoom(state, version);
  const { tool, setTool, buildCategory: category, setBuildCategory: setCategory, notify, openPanel } = useUi();
  const [chosen, setHouseState] = useState<HouseOptions>(DEFAULT_HOUSE);
  // A Saxon village lays only shingle roofs, so that is what its houses are priced and built with.
  const saxon = state.identity === 'saxon';
  const house = useMemo<HouseOptions>(() => (saxon ? { ...chosen, roof: 'shingle' } : chosen), [saxon, chosen]);
  // Keep a house tool that is already picked in step with the choices.
  const setHouse = (next: HouseOptions) => {
    setHouseState(next);
    if (tool?.type === 'building' && tool.kind === 'house') setTool({ ...tool, house: next });
  };
  const progressText = (what: Unlockable) => {
    const node = nodeGranting(what);
    if (!node) return '';
    const st = nodeState(state, node.id);
    if (st === 'available') return `Ready to learn · ${node.renownCost} Renown`;
    if (st === 'hidden') return 'Not before the village grows';
    return deedProgress(state, node.id).map((p) => `${p.text}: ${p.have}/${p.need}`).join(', ');
  };
  /** A deed done: the node waits only for the player to take it. */
  const learnable = (what: Unlockable) => {
    const node = nodeGranting(what);
    return node && nodeState(state, node.id) === 'available' ? node : undefined;
  };
  const learn = (what: Unlockable) => {
    const node = learnable(what);
    if (node) notify(game.dispatch({ type: 'learnNode', id: node.id }));
  };
  const learnButton = (what: Unlockable) => {
    const node = learnable(what);
    return node ? (
      <button className="learn" onClick={() => learn(what)}>
        Learn{node.renownCost ? ` (${node.renownCost} Renown)` : ''}
      </button>
    ) : null;
  };
  /** Sends the player to the node that opens this: "Learn X in Know-how". */
  const knowHowLink = (what: Unlockable) => {
    // A node in a tier not yet reached is hidden in the panel: do not send the player to look for it.
    const node = nodeGranting(what);
    // Nor is a second way there needed when the Learn button is already on the card.
    if (!node || node.tier > state.progression.tier || learnable(what)) return null;
    return (
      <button className="small kh-link" onClick={() => openPanel('knowhow', node.id)}>
        Learn {UNLOCK_NAMES[what]} in Know-how
      </button>
    );
  };
  const pathLocked = !isUnlocked(state, 'street');
  const active = (k: string) =>
    tool?.type === 'building' || tool?.type === 'field' ? tool.kind === k : tool?.type === k;

  const current = BUILD_CATEGORIES.find((c) => c.id === category) ?? BUILD_CATEGORIES[0];
  // A finger has no Esc or Shift: the card that picked the tool puts it away.
  const touch = isTouchFirst();
  const press = touch ? 'Tap' : 'Click';
  const stop = touch ? 'When done, tap the card again to stop.' : 'Esc to stop.';
  const hint =
    tool?.type === 'path' ? `Drag to draw a path with the brush; nothing is built until you Confirm. ${touch ? '' : 'Hold Shift for a straight line, [ and ] size the brush. '}${stop}`
    : tool?.type === 'plot' ? `${press} beside a path to mark a plot. ${stop}`
    : tool?.type === 'plant' ? `${press} open meadow to plant a sapling (${balance.nodes.plant.cost.wood} wood each). ${SAPLING_TIMES} ${stop}`
    : tool?.type === 'field' ? `${press} the corners of the ${DRAWN_NAMES[tool.kind]}, or drag out a rectangle. ${stop}`
    : tool?.type === 'building' && tool.kind === 'bridge' ? `${press} a river to set the bridge out, then choose its size and press Place. ${touch ? '' : 'Esc to stop.'}`
    : tool?.type === 'building' ? (touch ? 'Tap the map to try a spot, then press Place.' : 'Click the map to place. R or E turns it right, Q left (Alt+wheel too). Esc to stop.')
    : tool?.type === 'remove' ? `${press} a path, an empty plot, an unfinished site or a berry bush (${CLEAR_COST}) to remove it. ${stop}`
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
      const price = entry.type === 'plot' ? balance.placement.plot.cost : undefined;
      const title =
        entry.type === 'plant' ? `Plant a sapling for ${balance.nodes.plant.cost.wood} wood. ${SAPLING_TIMES}` : locked ? progressText('street') : info.title;
      return (
        <li key={entry.type} data-testid={`build-${entry.type}`} className={locked ? 'card locked' : 'card'}>
          <button aria-pressed={active(entry.type)} disabled={locked || (!!price && !canAfford(state, price) && !active(entry.type))} title={title} onClick={() => setTool(active(entry.type) ? null : { type: entry.type })}>
            <Thumb id={entry.type} icon={info.icon} picture={null} />
            <span className="name">{info.label}</span>
          </button>
          {price && <small>{fmtCost(price)}</small>}
          {locked && <small className="unlock-hint">Paths: {progressText('street')}</small>}
          {locked && learnButton('street')}
          {locked && knowHowLink('street')}
        </li>
      );
    }
    const kind = entry.kind;
    const cost = effectiveBuildingCost(state, kind, kind === 'house' ? house : undefined);
    const locked = !isUnlocked(state, kind);
    const dearer = Math.round((houseGrowthFactor(state) - 1) * 100);
    return (
      <li key={kind} data-testid={`build-${kind}`} className={locked ? 'card locked' : 'card'}>
        <button
          aria-pressed={active(kind)}
          // Drawn ground is priced by its size, and the same tool cuts it down, so it is there whatever is in store. A bridge's price hangs on the river.
          disabled={locked || (!isDrawn(kind) && kind !== 'bridge' && !canAfford(state, cost) && !active(kind))}
          onClick={() => setTool(active(kind) ? null : isDrawn(kind) ? fieldTool('add', kind) : { type: 'building', kind, rot: 0, house: kind === 'house' ? house : undefined })}
        >
          <BuildingThumb kind={kind} house={kind === 'house' ? house : undefined} />
          <span className="name">{BUILDING_LABELS[kind]}</span>
        </button>
        {locked ? (
          <>
            <small className="unlock-hint">{progressText(kind)}</small>
            {learnButton(kind)}
            {knowHowLink(kind)}
          </>
        ) : (
          <small>
            {fmtCost(cost)}
            {kind === 'bridge' && ', more or less by size'}
            {isDrawn(kind) && ` per ${standardArea(kind) * 25} m²`}
            {!isDrawn(kind) && room[kind] === false && <span className="no-room"> · {kind === 'house' && state.plots.some(plotUnbuilt) ? 'plot not built yet' : 'no room yet'}</span>}
          </small>
        )}
        {kind === 'house' && dearer > 0 && <small className="unlock-hint">{`A bigger village: houses cost ${dearer}% more`}</small>}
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
            <div className="select-row">
              <span aria-hidden="true">Size</span>
              <PixelSelect label="Size" value={house.size} options={SIZES} onPick={(size) => setHouse({ ...house, size })} />
            </div>
            <div className="select-row">
              <span aria-hidden="true">Roof</span>
              <PixelSelect label="Roof" value={house.roof} options={saxon ? ROOFS.filter((r) => r.value === 'shingle') : ROOFS} onPick={(roof) => setHouse({ ...house, roof })} />
            </div>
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
