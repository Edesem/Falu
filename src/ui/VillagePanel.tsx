import { activePerks, canClaim, cultureMix, CULTURES } from '../sim/cultures';
import { CULTURE_COLORS, CULTURE_LABELS } from './labels';
import { useGame } from './useGame';
import { useUi } from './uiState';

export function VillagePanel() {
  const game = useGame();
  const { notify } = useUi();
  const { state } = game;
  const mix = cultureMix(state);
  const perks = activePerks(state);
  const perkList = [
    perks.saxonBuild > 0 && `Saxon neighbourhood help: building −${Math.round(perks.saxonBuild * 100)}%`,
    perks.spoilageFactor === 0 && 'Saxon church store: food does not spoil',
    perks.romaBricks && 'Roma brickmaking: houses need 30% less clay',
    state.villagers.some((v) => v.job === 'musician' && state.families.find((f) => f.id === v.familyId)?.culture === 'roma') &&
      'Roma band: musicians score 35 at the festival',
    state.villagers.some((v) => v.job === 'smith') && 'Smiths: every other worker is faster',
  ].filter(Boolean) as string[];

  return (
    <section className="panel village">
      <h2>
        {state.villageName}
        {state.identity ? ` — ${CULTURE_LABELS[state.identity]}` : ''}
      </h2>
      <p className="muted location">{state.location}</p>
      <div className="mixbar" aria-label="Culture mix">
        {CULTURES.filter((c) => mix[c] > 0).map((c) => (
          <span key={c} style={{ width: `${mix[c] * 100}%`, background: CULTURE_COLORS[c] }} title={CULTURE_LABELS[c]} />
        ))}
      </div>
      <ul className="mix">
        {CULTURES.filter((c) => mix[c] > 0).map((c) => (
          <li key={c}>
            <span className="swatch" style={{ background: CULTURE_COLORS[c] }} />
            {CULTURE_LABELS[c]} {Math.round(mix[c] * 100)}%{' '}
            {state.identity !== c && canClaim(state, c) && (
              <button className="small" onClick={() => notify(game.dispatch({ type: 'claimIdentity', culture: c }))}>
                Claim {CULTURE_LABELS[c]} identity
              </button>
            )}
          </li>
        ))}
      </ul>
      {!state.identity && <p className="muted">A mixed village trades fairly with everyone. Claim an identity at 60%.</p>}
      {perkList.length > 0 && (
        <>
          <h3>Active perks</h3>
          <ul className="perks">
            {perkList.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
