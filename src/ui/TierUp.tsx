import { useEffect } from 'react';
import { tierOpens, TIERS } from '../sim/progression';
import { useGame } from './useGame';
import { Icon } from './icons';
import { isGameKey } from './useKeyboardControls';

/** A full-width card when the village grows into a new tier: shown once, for the oldest tier not yet told. */
export function TierUp() {
  const game = useGame();
  const tier = game.state.progression.promoted?.[0];
  const t = tier === undefined ? undefined : TIERS[tier];
  const shown = t !== undefined;
  useEffect(() => {
    if (!shown) return;
    // Caught before the panels' and the menu's own Escape, so one press puts away only the card. A dialog over it comes first.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !isGameKey(e) || document.querySelector('.modal-backdrop')) return;
      // An open dropdown closes first.
      if (e.target instanceof Element && e.target.getAttribute('aria-expanded') === 'true') return;
      e.stopImmediatePropagation();
      if (!e.repeat) game.dispatch({ type: 'dismissPromotion' });
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [shown, game]);
  if (tier === undefined || !t) return null;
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
