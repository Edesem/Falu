import { useState } from 'react';
import balance from '../sim/balance.json';
import { isRoofUpgrade, isSaxonHouse, HOUSE_UPGRADES, REPAIR, WASH_COLOURS, houseHas, housePrice, houseWork, otherPrice, renewsHouse, repairProblem, upgradePercent, upgradeProblem, type HouseWorkId, type Price, type UpgradeSpec } from '../sim/houseUpgrades';
import { goodName, isProduct, stockOf } from '../sim/workshops';
import { houseRoom } from '../sim/life';
import { DEFAULT_HOUSE, type Building } from '../sim/map';
import { nodeById } from '../sim/progression';
import { winterHeatPerHouse } from '../sim/needs';
import { isWorn } from '../sim/upkeep';
import type { GameState, Resource } from '../sim/state';
import { Icon, type IconName } from './icons';
import { RESOURCE_LABELS } from './labels';
import { PixelMeter } from './PixelMeter';
import { PixelSelect } from './PixelSelect';
import { useUi } from './uiState';
import { useGame } from './useGame';
import './houseCard.css';

const UPGRADE_ICONS: Record<HouseWorkId, IconName> = {
  repair: 'builder',
  largerHouse: 'bigHouse',
  porch: 'porch',
  carvedGate: 'gate',
  whitewash: 'brush',
  shingleRoof: 'roof',
  thatchRoof: 'roof',
};

const capital = (s: string) => s[0].toUpperCase() + s.slice(1);
const WASHES = Object.entries(WASH_COLOURS).map(([value, colour]) => ({ value, label: capital(value), colour }));
const goods = (r: string) => (isProduct(r) ? goodName(r) : RESOURCE_LABELS[r as Resource]).toLowerCase();
const costLine = (cost: Price) => Object.entries(cost).map(([r, n]) => `${n} ${goods(r)}`).join(' · ');
/** "Need 5 more wood", or nothing when the stores hold the cost. */
function shortOf(state: GameState, cost: Price): string | null {
  const short = (Object.entries(cost) as [string, number][]).filter(([r, n]) => stockOf(state, r) < n).map(([r, n]) => `${Math.ceil(n - stockOf(state, r))} more ${goods(r)}`);
  return short.length > 0 ? `Need ${short.join(', ')}` : null;
}

/** Who lives in the house, what it is like and, once it stands, what can still be added. */
export function HouseCard({ state, house }: { state: GameState; house: Building }) {
  const family = state.families.find((f) => f.id === house.familyId);
  const people = family ? state.villagers.filter((v) => v.familyId === family.id).length : 0;
  const houses = family ? state.buildings.filter((b) => b.kind === 'house' && b.done && b.familyId === family.id).length : 0;
  const has = house.house ?? DEFAULT_HOUSE;
  return (
    <>
      <p className="house-family">{family ? `Home of the ${family.surname} family` : 'Empty'}</p>
      {house.done && (
        <>
          {family && (
            <p className="facts">
              {people} {people === 1 ? 'person' : 'people'} · room for {houseRoom(state, family.id)}
              {houses > 1 && ` in ${houses} houses`}
            </p>
          )}
          <p className="facts">
            {[`${capital(has.size)} house`, has.roof === 'thatch' && !isSaxonHouse(state, house) ? 'Thatched roof' : 'Shingle roof', has.porch && 'Porch', has.gate && 'Carved gate'].filter(Boolean).join(' · ')}
          </p>
          {has.inscription && <p className="facts">Gate inscription: “{has.inscription}”</p>}
          {isWorn(state, house) && !(house.upgrade && renewsHouse(house.upgrade.id)) && <Repair state={state} house={house} />}
          <Upgrades key={house.id} state={state} house={house} />
        </>
      )}
    </>
  );
}

function Repair({ state, house }: { state: GameState; house: Building }) {
  const game = useGame();
  const { notify } = useUi();
  const extra = +(winterHeatPerHouse(state) * balance.upkeep.extraHeat).toFixed(1);
  const why = shortOf(state, REPAIR.cost);
  return (
    <>
      {/* An empty house burns nothing. */}
      <p className="facts upgrade-short">Worn: {house.familyId !== undefined && `burns ${extra} more wood on a winter day, and `}spoils the village&rsquo;s beauty.</p>
      {!house.upgrade && (
        <ul className="upgrades">
          <li>
            <button
              className="upgrade"
              disabled={repairProblem(state, house.id) !== null}
              onClick={() => notify(game.dispatch({ type: 'repairHouse', buildingId: house.id }))}
            >
              <Icon name={UPGRADE_ICONS.repair} />
              <span className="upgrade-text">
                <b>{REPAIR.label}</b>
                <span>{costLine(REPAIR.cost)}</span>
                {why && <span className="upgrade-short">{why}</span>}
              </span>
            </button>
          </li>
        </ul>
      )}
    </>
  );
}

function Upgrades({ state, house }: { state: GameState; house: Building }) {
  const game = useGame();
  const { notify } = useUi();
  const current = (house.house ?? DEFAULT_HOUSE).wash;
  const [picked, setPicked] = useState<string | null>(null);
  const [text, setText] = useState('');
  // A pick the house now wears is spent: there is nothing to order in it.
  const wash = picked && picked !== current ? picked : Object.keys(WASH_COLOURS).find((c) => c !== current)!;

  if (house.upgrade) {
    const { label } = houseWork(house.upgrade.id);
    const percent = upgradePercent(house.upgrade);
    return (
      <>
        <h3>Being built</h3>
        <p className="upgrade-now">
          <Icon name={UPGRADE_ICONS[house.upgrade.id]} /> {label}
        </p>
        <PixelMeter label={label} have={percent} need={100} value={`${percent}%`} />
        {!state.villagers.some((v) => v.job === 'builder') && <p className="upgrade-short">Give a villager the Builder job to start work.</p>}
        <button className="small" onClick={() => notify(game.dispatch({ type: 'cancelHouseUpgrade', buildingId: house.id }))}>
          Call off and get materials back
        </button>
      </>
    );
  }

  const saxon = isSaxonHouse(state, house);
  const open = HOUSE_UPGRADES.filter((u) => !houseHas(house.house ?? DEFAULT_HOUSE, u.id) && !(saxon && isRoofUpgrade(u.id)));

  const row = (u: UpgradeSpec) => {
    const value = u.id === 'whitewash' ? wash : undefined;
    const inscription = u.id === 'carvedGate' ? text : undefined;
    const problem = upgradeProblem(state, house.id, u.id, value, inscription);
    const learned = state.progression.taken.includes(u.node);
    // What stands in the way, in words on the row: a tooltip would not reach a touch screen.
    const price = housePrice(state, u.id);
    const other = otherPrice(state, u.id);
    const why = !learned ? `Learn ${nodeById(u.node).name} first` : (shortOf(state, price) ?? problem);
    return (
      <li key={u.id}>
        <div role="group" aria-label={u.label}>
          <button
            className="upgrade"
            disabled={problem !== null}
            onClick={() => notify(game.dispatch({ type: 'upgradeHouse', buildingId: house.id, upgrade: u.id, value, inscription }))}
          >
            <Icon name={learned ? UPGRADE_ICONS[u.id] : 'lock'} />
            <span className="upgrade-text">
              <b>{u.label}</b>
              <span>{costLine(price)}{other && ` or ${costLine(other)}`}</span>
              {why && <span className="upgrade-short">{why}</span>}
            </span>
          </button>
          {learned && u.id === 'whitewash' && (
            <div className="upgrade-option">
              <span aria-hidden="true">Colour</span>
              <PixelSelect label="Whitewash colour" value={wash} options={WASHES} onPick={setPicked} />
            </div>
          )}
          {learned && u.id === 'carvedGate' && (
            <label className="upgrade-option">
              <span aria-hidden="true">Words</span>
              <input
                type="text"
                aria-label="Gate inscription"
                placeholder="Optional"
                maxLength={balance.houseUpgrades.maxInscription}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </label>
          )}
        </div>
      </li>
    );
  };

  return (
    <>
      <h3 id="house-upgrades">Upgrades</h3>
      {open.length === 0 ? (
        <p>Nothing left to add.</p>
      ) : (
        <ul className="upgrades" aria-labelledby="house-upgrades">
          {open.map(row)}
        </ul>
      )}
    </>
  );
}
