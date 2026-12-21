/** Small line icons in one stroke weight, so the HUD does not lean on emoji. They take their colour from the text. */
const PATHS = {
  build: 'M14 4l6 6-3 3-6-6zM12 9L4 17l3 3 8-8',
  jobs: 'M12 8.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1',
  festival: 'M9 18V6l10-2v12M9 18a3 3 0 11-6 0 3 3 0 016 0zM19 16a3 3 0 11-6 0 3 3 0 016 0z',
  village: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6',
  families: 'M9 11a3 3 0 100-6 3 3 0 000 6zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M17 10a2.5 2.5 0 100-5M17 14c2.5 0 4.5 2.2 4.5 5',
  news: 'M6 4h12v14a2 2 0 002 2H8a2 2 0 01-2-2zM9 8h6M9 12h6',
  knowhow: 'M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19a2 2 0 012-2h13M9 7h6',
  pause: 'M8 5v14M16 5v14',
  play: 'M7 4.5l12 7.5-12 7.5z',
  menu: 'M4 7h16M4 12h16M4 17h16',
  idle: 'M5 7h6l-6 6h6M13 13h5l-5 5h5',
  star: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.2 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z',
  stockpile: 'M3 8l9-4 9 4v9l-9 4-9-4zM3 8l9 4 9-4M12 12v9',
  land: 'M12 3l6 9h-3l5 7H4l5-7H6zM12 19v3',
  product: 'M4 10h16l-2 10H6zM8 10l3-6M16 10l-3-6',
  pin: 'M12 21v-7M8 3h8l-1 6 3 3H6l3-3z',
  morning: 'M4 18h16M7 18a5 5 0 0110 0M12 6v3M5 11l1.5 1.5M19 11l-1.5 1.5',
  day: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19',
  night: 'M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z',
  down: 'M6 9l6 6 6-6',
  up: 'M6 15l6-6 6 6',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  close: 'M6 6l12 12M18 6L6 18',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}
