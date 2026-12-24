import { useEffect, useRef, useState } from 'react';
import { ambitious } from '../sim/competition';
import { FairSection } from './FairSection';
import balance from '../sim/balance.json';
import { calendarOf, capitalise } from '../sim/calendar';
import type { Command } from '../sim/commands';
import { fortuneOf, type Fortune } from '../sim/fortune';
import { friendshipLevel, friendshipOf } from '../sim/friendship';
import { helpProblem } from '../sim/helpers';
import { projectCost, projectKind, projectProblem } from '../sim/jointProject';
import { foundNeighbours } from '../sim/neighbourSites';
import { neighbourStyle } from '../sim/regionalStyles';
import { neighbourSizeLabel, peopleLabel } from './labels';
import { PixelMeter } from './PixelMeter';
import { RegionMap } from './RegionMap';
import { useUi } from './uiState';
import { useGame } from './useGame';
import './region.css';

const HARVEST: Record<Fortune, string> = { good: 'A good harvest this year', bad: 'A bad harvest this year', plain: 'An ordinary year' };

/** The neighbouring villages the village knows: where they are, and how things stand with each. */
export function RegionPanel() {
  const game = useGame();
  const { state } = game;
  const { focusOn, notify } = useUi();
  const [picked, setPicked] = useState<number | null>(null);
  const found = foundNeighbours(state);
  const pickedRow = useRef<HTMLLIElement>(null);
  // Once for each pick: the panel redraws as the game runs, and must not pull back a player who has scrolled on.
  useEffect(() => {
    pickedRow.current?.scrollIntoView?.({ block: 'nearest' });
  }, [picked]);
  const pick = (i: number) => {
    setPicked(i);
    focusOn(state.neighbours[i].x, state.neighbours[i].y);
  };
  const when = (day: number) => {
    const { season, year } = calendarOf(day);
    return `${capitalise(season)}, Year ${year}`;
  };
  const { ask, help, project } = state.regional ?? {};
  const run = (cmd: Command) => notify(game.dispatch(cmd));
  return (
    <section className="panel region">
      <h2>Region</h2>
      {!found.length && <p>You know of no other village yet. Send someone into the mist to look.</p>}
      {found.length > 0 && <RegionMap onPick={pick} />}
      {ambitious(state) && state.regional?.rights !== undefined && (
        <p>
          {state.regional.rights === 'you' ? 'Our village holds' : `${state.neighbours[state.regional.rights].name} holds`} the market rights.
        </p>
      )}
      <FairSection />
      <ul className="region-rows">
        {found.map((i) => {
          const n = state.neighbours[i];
          return (
            <li key={i} ref={picked === i ? pickedRow : undefined} aria-current={picked === i ? 'true' : undefined}>
              <h3>{n.name}</h3>
              <p className="about">
                {peopleLabel(n.culture, n.culture === 'hungarian' ? neighbourStyle(state, n) : undefined)} {neighbourSizeLabel(n)} · {n.personality} · known for {n.specialty}
              </p>
              <p className="muted">{HARVEST[fortuneOf(state, i)]}</p>
              <PixelMeter label={`Friendship with ${n.name}`} have={Math.round(friendshipOf(n))} need={100} value={friendshipLevel(n)} />
              {ask?.neighbour === i && (
                <div className="region-ask">
                  <p>They are building a {ask.what} and ask for hands this season, {balance.regional.help.days} days each.</p>
                  {Array.from({ length: balance.regional.help.maxHelpers }, (_, k) => k + 1).map((count) => {
                    const problem = helpProblem(state, count);
                    return (
                      <button key={count} className="small" disabled={!!problem} title={problem ?? undefined} onClick={() => run({ type: 'sendHelpers', count })}>
                        Send {count}
                      </button>
                    );
                  })}
                </div>
              )}
              {help?.neighbour === i && (
                <div className="region-ask">
                  <p>
                    {help.count} {help.count === 1 ? 'helper' : 'helpers'} of ours at their {help.what}, home in {help.until - state.day} {help.until - state.day === 1 ? 'day' : 'days'}.
                  </p>
                  <button className="small" title={`They will think less of us (${balance.regional.help.recallPenalty} friendship).`} onClick={() => run({ type: 'recallHelpers' })}>
                    Call them home
                  </button>
                </div>
              )}
              {n.road ? (
                <p>A {n.road.kind} joins us.</p>
              ) : project?.neighbour === i ? (
                <p>
                  Building the {project.kind} together, done in {project.until - state.day} {project.until - state.day === 1 ? 'day' : 'days'}.
                </p>
              ) : (
                <Joint i={i} onStart={() => run({ type: 'startProject', neighbour: i })} />
              )}
              {(n.memory?.length ?? 0) > 0 && (
                <ul className="region-memories">
                  {n.memory!.slice(-3).reverse().map((m, k) => (
                    <li key={k}>
                      {m.text} <span className="muted">{when(m.day)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The offer of a road or bridge, with what it costs and why it cannot be made. */
function Joint({ i, onStart }: { i: number; onStart: () => void }) {
  const { state } = useGame();
  const cost = Object.entries(projectCost(state, i))
    .map(([r, amount]) => `${amount} ${r}`)
    .join(', ');
  const problem = projectProblem(state, i);
  return (
    <div className="region-ask">
      <button className="small" disabled={!!problem} onClick={onStart}>
        Build a {projectKind(state, i)} ({cost})
      </button>
      {problem && <p className="muted">{problem}</p>}
    </div>
  );
}
