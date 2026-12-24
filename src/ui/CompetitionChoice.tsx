import type { Competition } from '../sim/state';
import { ChoiceGroup } from './ChoiceGroup';

const HINTS: Record<Competition, string> = {
  off: 'Nobody judges your village against the neighbours.',
  friendly: 'Yearly judging against the neighbours; losing costs nothing.',
  ambitious: 'For now as Friendly: the neighbours will rival you more in a later update.',
};

/** The competition setting, on the New village form and in the menu. */
export function CompetitionChoice({ value, onChange }: { value: Competition; onChange: (v: Competition) => void }) {
  return (
    <ChoiceGroup
      label="Competition"
      hint={HINTS[value]}
      value={value}
      onChange={onChange}
      options={[
        { value: 'off', label: 'Off' },
        { value: 'friendly', label: 'Friendly' },
        { value: 'ambitious', label: 'Ambitious' },
      ]}
    />
  );
}
