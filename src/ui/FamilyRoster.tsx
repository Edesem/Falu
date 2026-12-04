import { calendarOf } from '../sim/calendar';
import { fullName } from '../sim/names';
import { ageGroupOf } from '../sim/state';
import { familyMood } from '../sim/winter';
import { CULTURE_LABELS, JOB_ICONS, JOB_LABELS } from './labels';
import { useGame } from './useGame';

function seasonsBetween(a: number, b: number) {
  return Math.floor((b - a) / 30);
}

export function FamilyRoster() {
  const { state } = useGame();
  return (
    <section className="panel roster">
      <h2>Families</h2>
      {state.families.map((f) => {
        const members = state.villagers.filter((v) => v.familyId === f.id);
        const head = (
          <div className="family-head">
            <span className="swatch" style={{ background: f.color }} />
            {f.trade.map((t) => (
              <span key={t} className="trade-icon" title={JOB_LABELS[t]} aria-hidden="true">
                {JOB_ICONS[t]}
              </span>
            ))}
            <b>{f.surname}</b> · {CULTURE_LABELS[f.culture]} · {f.trade.map((t) => JOB_LABELS[t]).join(' & ')}
          </div>
        );
        if (f.leftOnDay !== undefined) {
          const { year, season } = calendarOf(f.leftOnDay);
          return (
            <div key={f.id} className="family left">
              {head}
              <small>
                {f.lineEnded
                  ? `The family line ended in Year ${year}, ${season}`
                  : `Left in Year ${year}, ${season}, for a neighbouring village`}
              </small>
            </div>
          );
        }
        const { mood, reasons } = familyMood(state, f);
        const lived = seasonsBetween(f.joinedOnDay, state.day);
        return (
          <div key={f.id} className="family">
            {head}
            <div className={`mood mood-${mood}`}>
              {mood === 'leaving' ? 'thinking of leaving' : mood}
              {reasons.length > 0 && <small> — {reasons.join(', ')}</small>}
              <small className="muted"> · {lived === 0 ? 'new here' : `${lived} season${lived > 1 ? 's' : ''} here`}</small>
            </div>
            <ul>
              {members.map((v) => (
                <li key={v.id}>
                  {fullName(state, v)}{' '}
                  <small>
                    ({v.age}, {ageGroupOf(v)}) — {JOB_LABELS[v.job]}
                  </small>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
