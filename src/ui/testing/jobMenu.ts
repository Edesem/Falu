import { fireEvent, screen } from '@testing-library/react';
import { pickOption } from './pickOption';

export const jobMenu = () => screen.getByRole('combobox', { name: 'Job' });

/** Opens the job menu and gives the jobs it lists, in order; the menu is shut again. */
export function offeredJobs(): string[] {
  fireEvent.click(jobMenu());
  const jobs = screen.getAllByRole('option').map((o) => o.textContent ?? '');
  fireEvent.click(jobMenu());
  return jobs;
}

/** Picks a job by its name, as a player does with the mouse. */
export const pickJob = (name: string): void => pickOption('Job', name);
