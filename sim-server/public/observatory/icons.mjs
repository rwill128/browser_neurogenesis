// Shared monochrome SVG controls. Labels are provided by the parent buttons.
const icons = {
  folder: 'M2.5 5h7l2.5 3h9.5v12h-19ZM2.5 11h19',
  pause: 'M8 5v14M16 5v14',
  hide: 'M3 3l18 18M9 5.5a11 11 0 0 1 3-.5c5 0 8.5 4.5 10 7a18 18 0 0 1-3 4M15 18.5a11 11 0 0 1-3 .5C7 19 3.5 14.5 2 12a18 18 0 0 1 4-5m3 3a3.6 3.6 0 0 0 5 5',
  play: 'M6 4l13 8-13 8Z',
  step: 'M5 5l10 7-10 7ZM19 5v14',
  restart: 'M3 10a9 9 0 1 1 2 8M3 4v6h6',
  down: 'm6 9 6 6 6-6',
  right: 'm9 6 6 6-6 6',
  panel: 'M3 4h18v16H3ZM15 4v16',
  close: 'm6 6 12 12M18 6 6 18',
  book: 'M12 6C10 4 5 4 2 5v14c3-1 8-1 10 1 2-2 7-2 10-1V5c-3-1-8-1-10 1Zm0 0v14',
  sliders: 'M3 5h11m4 0h3M3 12h3m4 0h11M3 19h10m4 0h4M14 3v4M9 10v4m6 3v4',
  cursor: 'M4 3l16 9-7 1-3 7Z',
  waves: 'M2 6q2.5-3 5 0t5 0 5 0 5 0M2 12q2.5-3 5 0t5 0 5 0 5 0M2 18q2.5-3 5 0t5 0 5 0 5 0',
  food: 'M12 6a2 2 0 1 0-4 0 2 2 0 1 0 4 0Zm-4 9a2.5 2.5 0 1 0-5 0 2.5 2.5 0 1 0 5 0Zm12 2a3 3 0 1 0-6 0 3 3 0 1 0 6 0ZM18 7v2m-1-1h2',
  moon: 'M20 14A8.8 8.8 0 0 1 10 3a9 9 0 1 0 10 11Z',
  layers: 'm12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 16l10 5 10-5',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  fit: 'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
  pulse: 'M2 12h5l3-8 4 16 3-8h5',
  shuffle: 'M3 6h3q3 0 6 6t6 6h3m-4-4 4 4-4 4M3 18h3q2 0 3-2m6-9q1-1 3-1h3m-4-4 4 4-4 4',
  follow:
    'M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
};
export const icon = (key) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' +
  (key === 'pause' ? 3.6 : 1.7) +
  '" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  icons[key] +
  '"/></svg>';
export function installIcons() {
  for (const el of document.querySelectorAll('[data-icon]')) el.outerHTML = icon(el.dataset.icon);
}
