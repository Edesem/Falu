import { jobCapacity } from '../sim/building';
import { JOBS, type WorkJob } from '../sim/state';
import { JOB_COLORS, JOB_LABELS } from './labels';
import { useGame } from './useGame';
import { useUi } from './uiState';

export function JobBoard() {
  const game = useGame();
  const { notify } = useUi();
  const { villagers } = game.state;
  const count = (j: string) => villagers.filter((v) => v.job === j).length;
  return (
    <section className="panel jobboard">
      <h2>Jobs</h2>
      <table>
        <tbody>
          {JOBS.filter((job) => job === 'idle' || count(job) > 0 || jobCapacity(game.state, job) > 0).map((job) => (
            <tr key={job}>
              <td>
                <span className="dot" style={{ background: JOB_COLORS[job] }} /> {JOB_LABELS[job]}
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
