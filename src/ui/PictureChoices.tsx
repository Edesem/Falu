import { useSyncExternalStore } from 'react';
import { graphics, type GrassQuality, type ResolutionMode } from '../view/graphics';
import { ChoiceGroup } from './ChoiceGroup';

const RESOLUTIONS: { value: ResolutionMode; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'sharp', label: 'Sharp' },
  { value: 'fast', label: 'Fast' },
];
const GRASSES: { value: GrassQuality; label: string }[] = [
  { value: 'full', label: 'Full' },
  { value: 'reduced', label: 'Reduced' },
];

/** The Resolution and Grass settings, the same on the title screen and in the top bar menu. `compact` moves the explanations into tooltips. */
export function PictureChoices({ compact = false }: { compact?: boolean }) {
  const fx = useSyncExternalStore(graphics.subscribe, () => graphics.settings);
  const explain = (text: string) => (compact ? { tip: text } : { hint: text });
  return (
    <>
      <ChoiceGroup
        label="Resolution"
        {...explain('Auto lowers sharpness when the frame rate drops. Sharp always uses full screen resolution; Fast uses standard resolution.')}
        value={fx.resolution}
        options={RESOLUTIONS}
        onChange={(resolution) => graphics.set({ ...fx, resolution })}
      />
      <ChoiceGroup
        label="Grass"
        {...explain('Full grows the meadow thick and tall; Reduced draws under a third of the blades, for slower machines.')}
        value={fx.grass}
        options={GRASSES}
        onChange={(grass) => graphics.set({ ...fx, grass })}
      />
    </>
  );
}
