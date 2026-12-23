import { fireEvent, screen } from '@testing-library/react';

/** Opens a tab of the Village menu, as a click would. */
export function openVillageTab(name: 'Growth' | 'People' | 'Reputation' | 'Ambitions') {
  fireEvent.click(screen.getByRole('tab', { name: new RegExp(`^${name}`) }));
}
