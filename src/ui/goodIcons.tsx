import { Icon, type IconName } from './icons';

/** One icon for each thing the market trades, on a plate of its own colour (`.good-icon` in the styles). */
export const GOOD_ICONS: Record<string, IconName> = {
  food: 'meat',
  wood: 'log',
  reed: 'reedCutter',
  clay: 'pot',
  stone: 'rock',
  cloth: 'cloth',
  bread: 'baker',
  embroidery: 'embroiderer',
  cheese: 'cheesemaker',
  wine: 'wine',
  salt: 'saltBoiler',
  fish: 'pondKeeper',
  carving: 'carver',
  palinka: 'distiller',
};

/** The good on its plate. `named` where no words beside the picture say what it is. */
export function GoodIcon({ good, label, named }: { good: string; label: string; named?: boolean }) {
  return (
    <span className="good-icon" data-good={good} title={label} role={named ? 'img' : undefined} aria-label={named ? label : undefined}>
      <Icon name={GOOD_ICONS[good] ?? 'product'} />
    </span>
  );
}
