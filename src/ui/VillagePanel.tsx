import { activePerks, canClaim, cultureMix, CULTURES } from '../sim/cultures';
import { beautyScore } from '../sim/beauty';
import { fameName, fameProgress, fameProducts, MAX_FAME_LEVEL } from '../sim/fame';
import { goodName, visibleProducts } from '../sim/workshops';
import { AMBITION_TEMPLATES, ambitionProgress, availableAmbitions } from '../sim/goals';
import { CULTURE_COLORS, CULTURE_LABELS } from './labels';
import { tierProgress } from '../sim/progression';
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
      <Beauty />
      <TierProgress />
      <Fame />
      <Ambitions />
    </section>
  );
}

/** Long optional goals: progress for each, a pin to show one in the goals strip, and the ones already achieved. */
function Ambitions() {
  const game = useGame();
  const { notify } = useUi();
  const s = game.state;
  const { pinned, completed } = s.goals.ambitions;
  const open = availableAmbitions(s);
  const done = AMBITION_TEMPLATES.filter((a) => completed.includes(a.id));
  return (
    <>
      <h3>Ambitions</h3>
      <p className="muted">Long goals, all optional. Pin one to keep it on the goals strip.</p>
      <ul className="ambitions" data-testid="ambitions">
        {open.map((a) => {
          const { have, need } = ambitionProgress(s, a.id);
          const label = a.metric === 'selfSufficient' ? `${Math.floor(have / (need / a.target))} / ${a.target} years` : `${have} / ${need}`;
          return (
            <li key={a.id} data-testid={`ambition-${a.id}`}>
              <span>{a.text}</span> <span className="muted">{label} · +{a.reward} ⭐</span>
              <button className="small" aria-pressed={pinned === a.id} aria-label={`${pinned === a.id ? 'Unpin' : 'Pin'} ${a.text}`} onClick={() => notify(game.dispatch({ type: 'pinAmbition', id: pinned === a.id ? null : a.id }))}>
                {pinned === a.id ? '📌 Pinned' : 'Pin'}
              </button>
            </li>
          );
        })}
      </ul>
      {done.length > 0 && (
        <ul className="ambitions done" data-testid="ambitions-done" aria-label="Achieved ambitions">
          {done.map((a) => (
            <li key={a.id}>✓ {a.text}</li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Where the village stands in the tree: its tier and what the next one asks for. */
function TierProgress() {
  const { state } = useGame();
  const { current, next, requirements } = tierProgress(state);
  return (
    <div data-testid="tier-progress">
      <h3>
        {current.name.en} <span className="muted">({current.name.hu})</span>
      </h3>
      {next ? (
        <>
          <p className="muted">
            To become a {next.name.en.toLowerCase()} ({next.name.hu}): +{next.reward} ⭐
          </p>
          <ul className="perks">
            {requirements.map((r) => (
              <li key={r.text}>
                {r.have >= r.need ? '✓ ' : ''}
                {r.text}: {r.have}/{r.need}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="muted">The village has grown as far as it can.</p>
      )}
    </div>
  );
}

/** Fame of each product the village has learned: its level and the way to the next. */
function Fame() {
  const { state } = useGame();
  const products = visibleProducts(state).filter((id) => fameProducts().includes(id));
  if (products.length === 0) return null;
  return (
    <div data-testid="fame">
      <h3>Fame</h3>
      <p className="muted">A product the village is known for sells better, draws craftspeople and lifts festivals. It fades slowly if it is no longer made.</p>
      <ul className="perks">
        {products.map((id) => {
          const p = fameProgress(state, id);
          return (
            <li key={id} data-testid={`fame-${id}`}>
              {goodName(id)}: level {p.level}/{MAX_FAME_LEVEL}, {fameName(p.level)}{' '}
              <span className="muted">{p.next !== undefined ? `${Math.floor(p.points)} / ${p.next}` : 'the highest'}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** How lovely the village is, and what each part adds. */
function Beauty() {
  const { state } = useGame();
  const { total, parts } = beautyScore(state);
  return (
    <div data-testid="beauty">
      <h3>
        Beauty <span data-testid="beauty-total">{total}</span>
      </h3>
      <p className="muted">Festivals, newcomers and the prettiest-village ambition look at it.</p>
      <ul className="perks">
        {parts.map((p) => (
          <li key={p.id} data-testid={`beauty-${p.id}`}>
            {p.label}: +{p.points} <span className="muted">({p.hint})</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
