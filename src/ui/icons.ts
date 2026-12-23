/* Inline artwork keeps the planner usable without a network connection. */
export const ICONS = {
  pause: 'M8 5v14M16 5v14',
  homeView: 'M12 2 3 7v10l9 5 9-5V7zm0 20V12L3 7m9 5 9-5',
  guides: 'M3 18C3 4 21 20 21 6m-4 3 4-4 1 5M5 19a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  orbit: 'M16 7c4 1 6 3 6 5s-4 5-10 5S2 15 2 12s2-4 6-5m-3-3 3 3-2 4M12 3v18',
  week: 'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18M8 14h1m3 0h1m3 0h1M8 17h1m3 0h1',
  hist: 'M3 4v16h18M6 14l5-5 4 3 6-7m-5 0h5v5',
  gear: 'M3 5h3m4 0h11M3 12h11m4 0h3M3 19h5m4 0h9M10 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0m8 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0m-6 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  layer: 'm12 3 10 5-10 5L2 8 12 3ZM2 12l10 5 10-5M2 16l10 5 10-5',
  right: 'm9 6 6 6-6 6',
  left: 'm15 6-6 6 6 6',
  down: 'm6 9 6 6 6-6',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  pin: 'M20 10q0 5-8 12Q4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  close: 'm6 6 12 12M6 18 18 6',
  check: 'm4 12 5 5L20 6',
  flame:
    'M12 22a7 7 0 0 0 7-7c0-4.5-3.5-6.5-4.5-11-2.5 2-4.5 5-4.5 8-1-.5-2-1.8-2.2-3.5C6.4 10 5 12.3 5 15a7 7 0 0 0 7 7Z',
  heart: 'M12 20s-7.5-4.6-7.5-10.3A4.2 4.2 0 0 1 12 7.2a4.2 4.2 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20Z',
  friends: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7.5M22 21a7 7 0 0 0-4-6.3',
  star: 'm12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z',
  plus: 'M5 12h14m-7-7v14',
  minus: 'M5 12h14',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5',
  play: 'M6 4Q6 2 8 3l13 8q1 1 0 2L8 21q-2 1-2-1Z',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  lock: 'M6 11h12v10H6ZM8 11V8a4 4 0 0 1 8 0v3',
  alert: 'M12 3 2 20h20ZM12 10v4m0 3v.5',
  list: 'M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1',
  guide: 'M12 6.5C10 5 7 4.5 3 4.5v13c4 0 7 .5 9 2 2-1.5 5-2 9-2v-13c-4 0-7 .5-9 2m0 0v13',
  share: 'M12 15V3M8 7l4-4 4 4M8 10H6v11h12V10h-2',
  swap: 'M4 8h15m-4-4 4 4-4 4M20 16H5m4 4-4-4 4-4',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1m2 4a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  today: 'm2 15 7 7M5 12l7 7M12 5l7 7M15 2l7 7M3 19l2 2M19 3l2 2M9 15l6-6',
  home: 'M3 10l9-7 9 7v10H3ZM9 20v-7h6v7',
  work: 'M4 21V4h11v17m0-11h5v11M2 21h20M8 8h3m-3 4h3m-3 4h3',
};
export type IconName = keyof typeof ICONS;

/** an icon as an SVG string, for markup built outside components */
export const iconSvg = (name: IconName, size = 20) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${name === 'play' ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS[name]}"/></svg>`;
