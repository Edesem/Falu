import balance from '../sim/balance.json';
import { calendarOf } from '../sim/calendar';
import type { Building } from '../sim/map';
import type { GameState, Resource } from '../sim/state';
import { TOWER_COST, towerHands, towerPercent, towerProblem } from '../sim/tower';
import { Icon } from './icons';
import { RESOURCE_LABELS } from './labels';
import { PixelMeter } from './PixelMeter';
import { useUi } from './uiState';
import { useGame } from './useGame';
import './houseCard.css';

/** The great tower on a church card: call the village to raise it, watch it go up. */
export function TowerCard({ state, church }: { state: GameState; church: Building }) {
  const game = useGame();
  const { notify } = useUi();
  const tower = church.tower;
  if (tower?.builtOn !== undefined) return <p className="facts">Tower raised by the whole village, Year {calendarOf(tower.builtOn).year}</p>;
  if (tower) {
    const percent = towerPercent(tower);
    return (
      <>
        <h3>The tower is going up</h3>
        <PixelMeter label="Church tower" have={percent} need={100} value={`${percent}%`} />
        <p className="facts">{towerHands(state)} hands lend a day’s help each evening.</p>
        <button className="small" onClick={() => notify(game.dispatch({ type: 'cancelTower', buildingId: church.id }))}>
          Call off and get materials back
        </button>
      </>
    );
  }
  const problem = towerProblem(state, church.id);
  const cost = Object.entries(TOWER_COST) as [Resource, number][];
  return (
    <>
      <h3>Church tower</h3>
      <p className="facts">The whole village raises it over the seasons, each lending a hand: +{balance.tower.beauty} beauty, +{balance.tower.renown} Renown.</p>
      <ul className="upgrades">
        <li>
          <button className="upgrade" disabled={problem !== null} onClick={() => notify(game.dispatch({ type: 'raiseTower', buildingId: church.id }))}>
            <Icon name="church" />
            <span className="upgrade-text">
              <b>Raise a tower</b>
              <span>{cost.map(([r, n]) => `${n} ${RESOURCE_LABELS[r].toLowerCase()}`).join(' · ')}</span>
              {problem && <span className="upgrade-short">{problem}</span>}
            </span>
          </button>
        </li>
      </ul>
    </>
  );
}
