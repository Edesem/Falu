import type { Competition } from '../sim/state';
import { ChoiceGroup } from './ChoiceGroup';

const HINTS: Record<Competition, string> = {
  off: 'No fair, and nobody judges your village against the neighbours.',
  friendly: 'A yearly fair and judging against the neighbours; losing costs nothing.',
  ambitious: 'The strongest village wins the market rights, and may win families and craftspeople from you.',
};

/** The competition setting, on the New village form and in the menu (`compact`: the line as a tooltip). */
export function CompetitionChoice({ value, onChange, compact = false }: { value: Competition; onChange: (v: Competition) => void; compact?: boolean }) {
  return (
    <ChoiceGroup
      label="Competition"
      {...(compact ? { tip: HINTS[value] } : { hint: HINTS[value] })}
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
