import { jobCapacity } from '../sim/building';
import { canWork } from '../sim/jobs';
import { NODE_JOBS, nodesInReach } from '../sim/nodeWork';
import { JOBS, type WorkJob } from '../sim/state';
import { JOB_COLORS, JOB_LABELS } from './labels';
import { useGame } from './useGame';
import { useUi } from './uiState';
import { useVillagerDrag } from './villagerDrag';

export function JobBoard() {
  const game = useGame();
  const { notify } = useUi();
  const { villagers } = game.state;
  const over = useVillagerDrag()?.target;
  const count = (j: string) => villagers.filter((v) => v.job === j && canWork(v)).length;
  /** A hut job with workers but no node left to work around its huts. */
  const empty = (j: string) => j in NODE_JOBS && count(j) > 0 && nodesInReach(game.state, j as WorkJob).length === 0;
  return (
    <section className="panel jobboard">
      <h2>Jobs</h2>
      <p className="jobboard-hint">Drag a villager here or onto a building.</p>
      <table>
        <tbody>
          {JOBS.filter((job) => job === 'idle' || count(job) > 0 || jobCapacity(game.state, job) > 0).map((job) => (
            <tr key={job} data-drop-job={job} className={over && 'job' in over && over.job === job ? 'drop-over' : undefined}>
              <td>
                <span className="dot" style={{ background: JOB_COLORS[job] }} /> {JOB_LABELS[job]}
                {empty(job) && (
                  <span className="job-empty" data-testid={`job-${job}-empty`}>
                    {' '}· nothing left in reach
                  </span>
                )}
              </td>
              <td className="count" data-testid={`job-${job}-count`}>
                {count(job)}
              </td>
              <td>
                {job !== 'idle' && (
                  <>
                    <button
                      aria-label={`Remove ${JOB_LABELS[job].toLowerCase()}`}
                      onClick={() => notify(game.dispatch({ type: 'changeJobCount', job: job as WorkJob, delta: -1 }))}
                    >
                      −
                    </button>
                    <button
                      aria-label={`Add ${JOB_LABELS[job].toLowerCase()}`}
                      onClick={() => notify(game.dispatch({ type: 'changeJobCount', job: job as WorkJob, delta: 1 }))}
                    >
                      +
                    </button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
