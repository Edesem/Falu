import type { GameState } from '../sim/state';
import { clashProblem, festivalById, festivalChoices, festivalOrHarvest, offeredChoices, festivalExpectation, festivalName, otherFestivalNames, festivalReadiness, festivalWarnings, upcomingFestivals } from '../sim/festival';
import { isProduct, productDefs, stockOf } from '../sim/workshops';
import { fairInfo, hostName } from '../sim/regionalFair';
import { useGame } from './useGame';
import { SCORE_PART_LABELS } from './labels';
import { BreadLine } from './BreadLine';
import { PressLine } from './PressLine';
import { EmbroideryLine } from './EmbroideryLine';
import { LucaChairSection } from './LucaChairSection';
import { Icon } from './icons';

/** How much is in store of what the stock bar does not show, for a choice that uses it up. */
function unseenStock(state: GameState, cost: Partial<Record<string, number>>): string {
  return Object.keys(cost)
    .filter((r) => isProduct(r) && !productDefs()[r].shown)
    .map((r) => ` · ${Math.floor(stockOf(state, r))} in store`)
    .join('');
}

export function FestivalPanel() {
  const game = useGame();
  const { state } = game;
  const def = festivalOrHarvest(state.festival.next?.id);
  const id = def.id;
  const nextId = state.festival.next && state.festival.next.id === id ? id : undefined;
  const readiness = festivalReadiness(state, id);
  const { score, tierName, next } = festivalExpectation(state, id);
  const coming = upcomingFestivals(state, 3);
  const fair = fairInfo(state);
  const warnings = festivalWarnings(state, id);
  const choices = nextId ? offeredChoices(state, nextId) : [];
  const made = (nextId && state.festival.prepared?.[nextId]) || [];
  // Made ready for a festival that another has since come in before: kept for it, and can still be taken back.
  const later = Object.entries(state.festival.prepared ?? {})
    .filter(([other]) => other !== nextId)
    .map(([other, ids]) => ({ festival: other, choices: festivalChoices(other).filter((c) => ids.includes(c.id)) }))
    .filter((l) => l.choices.length > 0);
  const daysLeft = nextId && state.festival.next ? state.festival.next.day - state.day : null;
  const name = festivalName(state, def);
  const title = name.charAt(0).toUpperCase() + name.slice(1);
  const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
  const others = otherFestivalNames(state, def);
  return (
    <section className="panel festival">
      <h2>{title}</h2>
      {others.length > 0 && <p className="muted">Also called {others.join(', ')}.</p>}
      <p className="festival-when">
        {daysLeft !== null ? `In ${days(daysLeft)}.` : `Held in ${def.season}.`}
        {id === 'harvest' && ' 100+ brings a new family, 180+ two.'}
      </p>
      {fair && (
        <p className="muted">
          Regional fair {fair.host === 'you' ? 'in' : 'at'} {hostName(state, fair.host)} {fair.daysLeft === 0 ? 'today' : `in ${days(fair.daysLeft)}`}.
        </p>
      )}
      <p className="festival-verdict" data-testid="festival-tier">
        A {tierName} festival{next ? ` — ${next.missing} more for ${next.name} (${next.at}+)` : ''}.
      </p>
      {def.requirements.includes('feast') && (
        <label className="feast-row">
          Feast food{' '}
          <input
            type="number"
            aria-label="Feast food"
            min={0}
            step={10}
            value={state.festival.feast}
            onChange={(e) => game.dispatch({ type: 'setFeast', amount: Number(e.target.value) })}
            style={{ width: 70 }}
          />
        </label>
      )}
      <BreadLine bread={score.bread} points={score.breadPoints} />
      <PressLine points={score.press} />
      <EmbroideryLine pieces={score.embroidery} points={score.embroideryPoints} />
      {choices.length > 0 && (
        <div className="festival-choices">
          <h3>Get ready</h3>
          {choices.map((c) =>
            made.includes(c.id) ? (
              <button key={c.id} onClick={() => game.dispatch({ type: 'unprepareFestival', festival: nextId!, choice: c.id })}>
                Undo: {c.label}
              </button>
            ) : (
              <button
                key={c.id}
                disabled={clashProblem(state, nextId!, c) !== null || Object.entries(c.cost).some(([r, n]) => stockOf(state, r) < (n ?? 0))}
                onClick={() => game.dispatch({ type: 'prepareFestival', festival: nextId!, choice: c.id })}
              >
                {c.label} (+{c.points} {SCORE_PART_LABELS[c.part]}){unseenStock(state, c.cost)}
              </button>
            ),
          )}
        </div>
      )}
      {later.map((l) => {
        const heading = `Put by for the ${festivalName(state, festivalById(l.festival))}`;
        return (
          <div key={l.festival} className="festival-choices" role="group" aria-label={heading}>
            <h3>{heading}</h3>
            {l.choices.map((c) => (
              <button key={c.id} onClick={() => game.dispatch({ type: 'unprepareFestival', festival: l.festival, choice: c.id })}>
                Undo: {c.label}
              </button>
            ))}
          </div>
        );
      })}
      {readiness.length > 0 && (
        <ul className="needs readiness" aria-label="What it asks for">
          {readiness.map((r) => (
            <li key={r.label} data-met={r.met}>
              <Icon name={r.met ? 'check' : 'close'} /> {r.label}
            </li>
          ))}
        </ul>
      )}
      {warnings.length > 0 && (
        <ul className="needs">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      <details className="festival-score">
        <summary>
          Expected score <b data-testid="festival-score">{score.total}</b>
        </summary>
        <p className="muted" data-testid="festival-parts">
          Feast {Math.round(score.feast)} + music {score.music} + houses {score.houses}
          {score.warmth > 0 ? ` + warmth ${score.warmth}` : ''}
          {score.decor > 0 ? ` + decorations ${score.decor}` : ''}
          {score.fame > 0 ? ` + fame ${score.fame}` : ''}
        </p>
      </details>
      <LucaChairSection />
      <ol className="festival-calendar" aria-label="Festival calendar">
        {coming.map((f, i) => (
          <li key={`${f.id}-${f.day}`} aria-current={i === coming.findIndex((c) => c.id === id) ? 'true' : undefined} className={f.id === id ? 'next' : ''}>
            {f.name} <small className="muted">in {days(f.daysLeft)}</small>
          </li>
        ))}
      </ol>
    </section>
  );
}
