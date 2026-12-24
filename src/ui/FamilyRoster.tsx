import { styleOf } from '../sim/regionalStyles';
import { useState } from 'react';
import { calendarOf } from '../sim/calendar';
import { isLent } from '../sim/events';
import { fullName } from '../sim/names';
import { ageGroupOf, type Family, type GameState, type Villager } from '../sim/state';
import { familyMood, type Mood } from '../sim/winter';
import { Icon } from './icons';
import { JOB_LABELS, peopleLabel } from './labels';
import { selectedVillagerIds, useUi } from './uiState';
import { useGame } from './useGame';

const MOOD_LABELS: Record<Mood, string> = { content: 'Content', worried: 'Worried', leaving: 'Thinking of leaving' };

function seasonsBetween(a: number, b: number) {
  return Math.floor((b - a) / 30);
}

/** The families, each shut to one line until it is clicked; a click on a person takes the camera to them and keeps it there. */
export function FamilyRoster() {
  const { state } = useGame();
  const { selection } = useUi();
  // Opens where the player already is: at the family of whoever is selected.
  const [open, setOpen] = useState<ReadonlySet<number>>(() => {
    const ids = selectedVillagerIds(selection);
    return new Set(state.villagers.filter((v) => ids.includes(v.id)).map((v) => v.familyId));
  });
  const toggle = (id: number) =>
    setOpen((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const gone = state.families.filter((f) => f.leftOnDay !== undefined);
  return (
    <section className="panel roster">
      <h2>Families</h2>
      <p className="roster-hint">Open a family, then click a name to follow them.</p>
      <ul className="family-list">
        {state.families
          .filter((f) => f.leftOnDay === undefined)
          .map((f) => (
            <FamilyItem key={f.id} family={f} open={open.has(f.id)} onToggle={() => toggle(f.id)} />
          ))}
      </ul>
      {gone.length > 0 && (
        <>
          <h3 id="families-gone">No longer here</h3>
          <ul className="families-gone" aria-labelledby="families-gone">
            {gone.map((f) => (
              <li key={f.id}>
                <b>{f.surname}</b>
                <span>{goneText(f, f.leftOnDay!)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function goneText(f: Family, day: number): string {
  const { year, season } = calendarOf(day);
  return f.lineEnded ? `The family line ended in Year ${year}, ${season}` : `Left in Year ${year}, ${season}, for a neighbouring village`;
}

function FamilyItem({ family: f, open, onToggle }: { family: Family; open: boolean; onToggle: () => void }) {
  const { state } = useGame();
  const members = state.villagers.filter((v) => v.familyId === f.id);
  const { mood, reasons } = familyMood(state, f);
  const lived = seasonsBetween(f.joinedOnDay, state.day);
  const details = `family-${f.id}`;
  return (
    <li>
      <button className="family-row" aria-expanded={open} aria-controls={open ? details : undefined} onClick={onToggle}>
        <span className="swatch" style={{ background: f.color }} />
        <b>{f.surname}</b>
        {f.trade.map((t) => (
          <span key={t} className="trade-icon" title={JOB_LABELS[t]}>
            <Icon name={t} />
          </span>
        ))}
        <span className="family-count">
          {members.length} {members.length === 1 ? 'person' : 'people'}
        </span>
        <Icon name={open ? 'up' : 'down'} />
        {/* Only trouble shows on the shut row, so it stands out in a long list. */}
        {mood !== 'content' && <span className={`family-trouble mood-${mood}`}>{MOOD_LABELS[mood]}</span>}
      </button>
      {open && (
        <div id={details} className="family-body">
          <p>
            {peopleLabel(f.culture, styleOf(state, f))} · {f.trade.map((t) => JOB_LABELS[t]).join(' & ')} · {lived === 0 ? 'new here' : `${lived} season${lived > 1 ? 's' : ''} here`}
          </p>
          {mood === 'content' ? <p className="mood-content">{MOOD_LABELS.content}</p> : reasons.length > 0 && <p className={`mood-${mood}`}>Why: {reasons.join(', ')}</p>}
          <ul>
            {members.map((v) => (
              <li key={v.id}>
                <Member state={state} villager={v} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

function Member({ state, villager: v }: { state: GameState; villager: Villager }) {
  const { follow, followVillager } = useUi();
  const following = follow?.id === v.id;
  const age = ageGroupOf(v);
  const what = age === 'child' ? 'Child' : isLent(state, v.id) ? 'Away' : age === 'elder' && v.job === 'idle' ? 'Elder' : JOB_LABELS[v.job];
  return (
    <button className="member" aria-pressed={following} title={following ? 'Stop following' : 'Follow with the camera'} onClick={() => followVillager(following ? null : v.id)}>
      <Icon name={age === 'child' ? 'child' : v.job} />
      <b>{fullName(state, v)}</b>
      <span className="member-facts">
        {what}, {v.age}
      </span>
      {following && (
        <span className="member-following">
          <Icon name="follow" /> Following
        </span>
      )}
    </button>
  );
}
