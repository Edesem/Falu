import { styleOf } from '../sim/regionalStyles';
import { useState } from 'react';
import { storageCap } from '../sim/building';
import { festivalOrHarvest, festivalName, festivalTierName, fieldFood } from '../sim/festival';
import { BreadLine } from './BreadLine';
import { PressLine } from './PressLine';
import { EmbroideryLine } from './EmbroideryLine';
import { FieldFood } from './FieldFood';
import { peopleLabel, TRADE_LABELS } from './labels';
import { useGame } from './useGame';

export function FestivalResult() {
  const game = useGame();
  const { result, later } = game.state.festival;
  // The offer is shown with the festival that brought it, not on an older card read first.
  const offer = later?.some((r) => r.offered) ? undefined : game.state.festival.offer;
  const [picked, setPicked] = useState<number[]>([]);
  if (!result) return null;
  const def = festivalOrHarvest(result.id);
  const name = result.name ?? festivalName(game.state, def); // cards saved before the name was kept
  const title = name.charAt(0).toUpperCase() + name.slice(1);
  const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

  // The room left for one family's food. Families are welcomed in the order picked: only those before it come first.
  const roomFor = (i: number) => {
    const ahead = picked.includes(i) ? picked.slice(0, picked.indexOf(i)) : picked;
    return storageCap(game.state) - game.state.resources.food - ahead.reduce((sum, p) => sum + (offer ? fieldFood(offer.candidates[p].culture) : 0), 0);
  };

  const close = () => {
    if (offer) game.dispatch({ type: 'chooseNewcomers', picks: picked });
    game.dispatch({ type: 'dismissFestival' });
    setPicked([]);
  };

  const toggle = (i: number) => {
    if (picked.includes(i)) setPicked(picked.filter((x) => x !== i));
    else if (offer && picked.length < offer.picks) setPicked([...picked, i]);
    else if (offer?.picks === 1) setPicked([i]);
  };

  return (
    <div className="modal-backdrop">
      <div className="modal festival-result" role="dialog" aria-label={title}>
        <h2>{title}</h2>
        {result.held ? (
          <>
            <p className="festival-score">
              Score <b>{result.score}</b>
              {result.tier !== undefined && <> · a {festivalTierName(result.tier)} festival</>}
            </p>
            <p className="muted" data-testid="festival-breakdown">
              {[
                // A festival without a feast table (Midsummer) has no feast to report.
                (def.feast !== false || result.parts.feast > 0) && `Feast ${Math.round(result.parts.feast)}`,
                `music ${result.parts.music}`,
                `houses ${result.parts.houses}`,
                result.parts.warmth && `warmth ${result.parts.warmth}`,
                result.parts.decor && `decorations ${result.parts.decor}`,
                result.parts.fame && `fame ${result.parts.fame}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <BreadLine bread={result.parts.bread} points={result.parts.breadPoints} />
            <PressLine points={result.parts.press} />
            <EmbroideryLine pieces={result.parts.embroidery} points={result.parts.embroideryPoints} />
            <p data-testid="festival-rewards">
              {result.renown || result.joyDays || offer ? (
                <>
                  {result.renown ? `Renown +${result.renown}` : ''}
                  {result.joyDays ? `${result.renown ? ' · ' : ''}everyone is happy for ${days(result.joyDays)}` : ''}
                  {offer ? `${result.renown || result.joyDays ? ' · ' : ''}${offer.candidates.length} ${offer.candidates.length === 1 ? 'family asks' : 'families ask'} to join` : ''}
                </>
              ) : (
                'Nothing earned this time, and nothing lost.'
              )}
            </p>
            {(result.stories ?? ['The village kept the day together.']).map((story) => (
              <p key={story} className="story">
                {story}
              </p>
            ))}
            {result.visitors && (
              <>
                <h3>Visitors said</h3>
                <ul className="visitors" data-testid="visitors">
                  {result.visitors.map((r, i) => (
                    <li key={i}>
                      <q>{r.text}</q> <span className="muted">a visitor from {r.from.replace(/^The /, 'the ')}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        ) : (
          <>
            <p>There was no festival this year.</p>
            <ul>
              {result.problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </>
        )}
        {offer && (
          <>
            <h3>
              Families asking to join — welcome up to {offer.picks}
            </h3>
            <div className="candidates">
              {offer.candidates.map((c, i) => (
                <label key={c.surname} className={`candidate ${picked.includes(i) ? 'picked' : ''}`}>
                  <input type="checkbox" checked={picked.includes(i)} onChange={() => toggle(i)} aria-label={`The ${c.surname} family`} />
                  <span className="swatch" style={{ background: c.color }} />
                  <b>The {c.surname} family</b>
                  <div>
                    {peopleLabel(c.culture, styleOf(game.state, c), c.from)} · {c.trade.map((t) => TRADE_LABELS[t]).join(' & ')} (skill +{Math.round(c.tradeSkill * 100)}%)
                  </div>
                  <small>
                    {c.members.length} people: {c.members.map((m) => `${m.name} (${m.age})`).join(', ')}
                  </small>
                  <div>
                    <FieldFood culture={c.culture} room={roomFor(i)} />
                  </div>
                </label>
              ))}
            </div>
          </>
        )}
        <button onClick={close}>{offer ? (picked.length ? 'Welcome' : 'Welcome nobody') : 'Continue'}</button>
      </div>
    </div>
  );
}
