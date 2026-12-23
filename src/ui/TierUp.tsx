import { tierOpens, TIERS } from '../sim/progression';
import { useGame } from './useGame';
import { Icon } from './icons';

/** A full-width card when the village grows into a new tier: shown once, for the oldest tier not yet told. */
export function TierUp() {
  const game = useGame();
  const tier = game.state.progression.promoted?.[0];
  if (tier === undefined) return null;
  const t = TIERS[tier];
  const opens = tierOpens(tier);
  const before = TIERS[tier - 1]?.hall;
  const hasHall = game.state.buildings.some((b) => b.kind === 'villageHall');
  return (
    <div className="tier-up" role="dialog" aria-label="Village grew" data-testid="tier-up">
      <div className="tier-up-title">
        <Icon name="village" size={27} /> {game.state.villageName} is now a {t.name.en} <i>({t.name.hu})</i>
      </div>
      <p>
        {t.reward > 0 && <b>+{t.reward} Renown. </b>}
        {opens.length > 0 ? `New Know-how to learn: ${opens.join(', ')}.` : 'The village keeps growing.'}
      </p>
      {hasHall && before && (
        <p>
          The {before.en.toLowerCase()} has grown into a {t.hall.en.toLowerCase()}. The stores hold {t.hall.storage - before.storage} more of each good.
        </p>
      )}
      <button autoFocus onClick={() => game.dispatch({ type: 'dismissPromotion' })}>Continue</button>
    </div>
  );
}
