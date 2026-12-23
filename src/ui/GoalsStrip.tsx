import { ambitionProgress, availableAmbitions, goalProgress } from '../sim/goals';
import { tierGoal } from '../sim/progression';
import type { Goal } from '../sim/state';
import { goalFocus } from './goalFocus';
import { stageId } from './knowHowNodes';
import { Icon, type IconName } from './icons';
import { MinimizeButton, MinimizedBar, useMinimized } from './Minimized';
import { useUi } from './uiState';
import { useGame } from './useGame';

const ICONS: Record<Goal['kind'], IconName> = { stockpile: 'stockpile', build: 'build', people: 'families', festival: 'festival', land: 'land', product: 'product' };

/** One line of the goals list, whatever it came from. */
interface Entry {
  key: string;
  testid: string;
  icon: IconName;
  text: string;
  /** "42 / 60", or "30%" for an ambition. */
  count: string;
  /** Extras that matter less: the Renown reward and the days left. */
  extra: string;
  /** 0 to 1. */
  ratio: number;
  need: number;
  have: number;
  label: string;
  onClick?: () => void;
  ambition?: boolean;
}

/**
 * The village's goals at the left edge. Shut, it shows the one goal closest to done and says how many more there are;
 * opened, it lists them all. Clicking a goal takes the camera to its work.
 */
export function GoalsStrip() {
  const game = useGame();
  const { goalsOpen, setGoalsOpen, focusOn, openPanel, setBuildCategory } = useUi();
  const [minimized, setMinimized] = useMinimized('goals');
  const s = game.state;
  const pinned = availableAmbitions(s).find((a) => a.id === s.goals.ambitions.pinned);
  const tier = tierGoal(s);

  const entries: Entry[] = s.goals.active.map((g) => {
    const { have: raw, need } = goalProgress(s, g);
    const have = Math.floor(Math.min(raw, need));
    const at = goalFocus(s, g);
    const go = () => {
      if (at?.type === 'map') focusOn(at.x, at.y, true);
      else if (at) {
        setBuildCategory(at.category);
        openPanel('build');
      }
    };
    const left = !s.settings.cozy && g.endsOn !== undefined ? g.endsOn - s.day : undefined;
    return {
      key: g.id,
      testid: `goal-${g.id}`,
      icon: ICONS[g.kind],
      text: g.text,
      count: `${have} / ${need}`,
      extra: `+${g.reward} Renown${left !== undefined && left > 0 ? ` · ${left} ${left === 1 ? 'day' : 'days'} left` : ''}`,
      ratio: need > 0 ? have / need : 0,
      need,
      have,
      label: `${g.text}: ${have} of ${need}.${!at ? '' : at.type === 'map' ? ' Show on map' : ' Open the Build menu'}`,
      onClick: at ? go : undefined,
    };
  });
  if (tier) {
    entries.push({
      // `tierGoal` is a share of the way out of 100, not a count of anything.
      key: 'tier', testid: 'goal-tier', icon: 'village', text: tier.text, count: `${tier.have}%`, extra: '',
      ratio: tier.need > 0 ? tier.have / tier.need : 0, need: tier.need, have: tier.have,
      label: `${tier.text}: ${tier.have}% of the way. Open Know-how`, onClick: () => openPanel('knowhow', stageId(s.progression.tier + 1)),
    });
  }
  if (pinned) {
    const { have, need } = ambitionProgress(s, pinned.id);
    const pct = need > 0 ? Math.round((Math.floor(have) / need) * 100) : 0;
    entries.push({
      key: pinned.id, testid: `goal-ambition-${pinned.id}`, icon: 'pin', text: pinned.text, count: `${pct}%`, extra: `+${pinned.reward} Renown`,
      ratio: pct / 100, need: 100, have: pct, label: pinned.text, ambition: true,
    });
  }
  if (entries.length === 0) return null;

  if (minimized) {
    return (
      <MinimizedBar label="goals" className="goals-min" onClick={() => setMinimized(false)}>
        Goals ({entries.length})
      </MinimizedBar>
    );
  }

  // The headline is the nearest goal to done. Ambitions are long-term, so they only lead when nothing else is left.
  const lead = [...entries].sort((a, b) => Number(a.ambition ?? false) - Number(b.ambition ?? false) || b.ratio - a.ratio)[0];
  const more = entries.length - 1;

  const row = (e: Entry, testid: string, showExtra: boolean) => {
    const body = (
      <>
        <Icon name={e.icon} size={16} />
        <span className="goal-text">{e.text}</span>
        <span className="goal-count">
          {e.count}
          {showExtra && e.extra ? ` · ${e.extra}` : ''}
        </span>
        <span className="goal-bar" role="progressbar" aria-label={e.text} aria-valuemin={0} aria-valuemax={e.need} aria-valuenow={e.have}>
          <span style={{ width: `${Math.round(e.ratio * 100)}%` }} />
        </span>
      </>
    );
    return (
      <li key={e.key} data-testid={testid}>
        {e.onClick ? (
          <button className="goal" aria-label={e.label} onClick={e.onClick}>
            {body}
          </button>
        ) : (
          <div className={e.ambition ? 'goal ambition' : 'goal'}>{body}</div>
        )}
      </li>
    );
  };

  return (
    <aside className={`goals-strip${goalsOpen ? '' : ' collapsed'}`} aria-label="Goals" data-testid="goals-strip">
      <header>
        {goalsOpen && <h2>Goals</h2>}
        <MinimizeButton label="goals" onClick={() => setMinimized(true)} />
        <button className="small goals-toggle" aria-expanded={goalsOpen} aria-label={goalsOpen ? 'Collapse goals' : 'Expand goals'} onClick={() => setGoalsOpen(!goalsOpen)}>
          {goalsOpen ? <Icon name="down" size={14} /> : more > 0 ? `+${more} more` : <Icon name="up" size={14} />}
        </button>
      </header>
      {goalsOpen ? <ul>{entries.map((e) => row(e, e.testid, true))}</ul> : <ul>{row(lead, 'goal-current', false)}</ul>}
    </aside>
  );
}
