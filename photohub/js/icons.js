// icons.js - C:\MarvelApps\photohub\www\js\icons.js
// Inline SVG icons (stroke style, currentColor) so the app needs no icon font or network.

const s = (paths, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${paths}</svg>`;

export const icons = {
  // 11/22 new look
  plane: s('<path d="M10.5 13.5 3 11l1.5-1.5 8 1 4-4.5a2 2 0 0 1 3 3l-4.5 4 1 8L14.5 22l-2.5-7.5-3.5 3V20l-2 1-1-3-3-1 1-2h2.5z"/>'),
  calendar: s('<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  tag: s('<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="8" cy="8" r="1.6"/>'),
  clock: s('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  database: s('<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>'),
  layers: s('<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>'),
  menu: s('<path d="M4 7h16M4 12h16M4 17h11"/>'),
  bell: s('<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
  user: s('<circle cx="12" cy="9" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
  mic: s('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>'),
  search: s('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  scan: s('<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><circle cx="12" cy="12" r="3"/>'),
  image: s('<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>'),
  copies: s('<rect x="8" y="8" width="13" height="13" rx="3"/><path d="M16 8V6a3 3 0 0 0-3-3H6a3 3 0 0 0-3 3v7a3 3 0 0 0 3 3h2"/>'),
  crop: s('<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>'),
  wand: s('<path d="m4 20 11-11M14 4l1 2 2 1-2 1-1 2-1-2-2-1 2-1zM19 11l.6 1.4L21 13l-1.4.6L19 15l-.6-1.4L17 13l1.4-.6zM8 3l.5 1.5L10 5l-1.5.5L8 7l-.5-1.5L6 5l1.5-.5z"/>'),
  play: s('<circle cx="12" cy="12" r="9"/><path d="m10 8.5 5.5 3.5-5.5 3.5z" fill="currentColor"/>'),
  // 0.30.0 the video player
  playOn: s('<path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/>'),
  pauseOn: s('<path d="M8 5v14M16 5v14" stroke-width="4"/>'),
  back10: s('<path d="M4.5 9A8.5 8.5 0 1 1 3.5 13"/><path d="M4 4v5h5"/><text x="12.2" y="16.3" font-size="8.2" font-weight="800" text-anchor="middle" fill="currentColor" stroke="none">10</text>'),
  ahead10: s('<path d="M19.5 9A8.5 8.5 0 1 0 20.5 13"/><path d="M20 4v5h-5"/><text x="11.8" y="16.3" font-size="8.2" font-weight="800" text-anchor="middle" fill="currentColor" stroke="none">10</text>'),
  sound: s('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>'),
  mute: s('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>'),
  zoom: s('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8M7.8 10.5h5.4"/><path class="plus" d="M10.5 7.8v5.4"/>'),
  full: s('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  unfull: s('<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>'),
  pause: s('<circle cx="12" cy="12" r="9"/><path d="M10 9v6M14 9v6"/>'),   // 12/06 Pause backup
  lock: s('<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><circle cx="12" cy="15.5" r="1.4" fill="currentColor"/>'),
  calHeart: s('<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/><path d="M12 18.5s-3.5-2-3.5-4.2a1.8 1.8 0 0 1 3.5-.6 1.8 1.8 0 0 1 3.5.6c0 2.2-3.5 4.2-3.5 4.2z" fill="currentColor" stroke="none"/>'),
  cloudUp: s('<path d="M7 18a5 5 0 0 1-.8-9.9A6 6 0 0 1 17.7 9 4.5 4.5 0 0 1 17 18"/><path d="M12 12v8M9 15l3-3 3 3"/>'),
  cloud: s('<path d="M7 19a5 5 0 0 1-.8-9.9A6 6 0 0 1 17.7 10 4.5 4.5 0 0 1 17 19z"/>'),
  share: s('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4"/>'),
  home: s('<path d="M3 11 12 4l9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/>', 'fill="none"'),
  grid: s('<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>'),
  back: s('<path d="m15 5-7 7 7 7"/>'),
  chevron: s('<path d="m9 5 7 7-7 7"/>'),
  close: s('<path d="M6 6l12 12M18 6 6 18"/>'),
  heart: s('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="currentColor"/>'),
  check: s('<path d="m5 12 4.5 4.5L19 7"/>'),
  plus: s('<path d="M12 5v14M5 12h14"/>'),   // 11/25 Send to: New album
  inbox: s('<path d="M3 13h5l1.5 3h5l1.5-3h5"/><path d="M5.5 5h13L21 13v6H3v-6z"/>'),   // 11/25 To Sort
  wifi: s('<path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r="1" fill="currentColor"/>'),
  phone: s('<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>'),
  // 0.17.0 new look (Night look, Albums sort + list, Cloud Sync refresh)
  moon: s('<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>'),
  sun: s('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  sort: s('<path d="M8 20V4M4 8l4-4 4 4M16 4v16M12 16l4 4 4-4"/>'),
  list: s('<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>'),
  refresh: s('<path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4"/>'),
  shield: s('<path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>'),
  folder: s('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
  people: s('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.2a5 5 0 0 1 5.5 5.8"/>'),
  pin: s('<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  car: s('<path d="M4 15v-3l2-5h12l2 5v5H4z"/><path d="M4 12h16"/><circle cx="7.5" cy="17" r="1.8"/><circle cx="16.5" cy="17" r="1.8"/>'),   // 0.20.0 groups
  food: s('<path d="M6 3v7a2 2 0 0 0 4 0V3M8 12v9M17 3c-2 1-3 4-3 7h3zM17 3v18"/>'),
  leaf: s('<path d="M5 19C5 9 11 4 20 4c0 9-5 15-13 15"/><path d="M4 21c2-5 6-9 10-11"/>'),
  doc: s('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>'),
  palette: s('<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.6-2.2-.4-1.4.5-2.3 1.9-2.3H18a3 3 0 0 0 3-3C21 7 17 3 12 3z"/><circle cx="8" cy="11" r="1"/><circle cx="12" cy="7.5" r="1"/><circle cx="16" cy="10.5" r="1"/>'),
  paw: s('<circle cx="6" cy="10" r="2"/><circle cx="10" cy="6" r="2"/><circle cx="14" cy="6" r="2"/><circle cx="18" cy="10" r="2"/><path d="M8 17a4 4 0 0 1 8 0c0 2-2 3-4 3s-4-1-4-3z"/>'),
  cake: s('<path d="M4 20h16v-7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2zM4 15c2 1.5 4 1.5 5.3 0 1.4 1.5 4 1.5 5.4 0 1.3 1.5 3.3 1.5 5.3 0M12 11V7M12 4.5v-.1"/>'),
  sparkles: s('<path d="M12 3l1.8 4.6L18 9.5l-4.2 1.9L12 16l-1.8-4.6L6 9.5l4.2-1.9zM19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>'),
  broom: s('<path d="M14 4 9.5 13M6 13h8l2 7H4z"/><path d="M8 20l.7-3M12 20v-3"/>'),
  trash: s('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>'),   // 11/29 Delete
  // 0.18.0 Help, Send feedback, Rate this app
  mail: s('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>'),
  help: s('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1.9-1.1 1.8M12 16.5v.1"/>'),
  star: s('<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z"/>'),
  info: s('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.1"/>'),
  settings: s('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  video: s('<rect x="3" y="6" width="13" height="12" rx="3"/><path d="m16 10 5-3v10l-5-3z"/>'),
  // 12/06 Private Vault fingerprint
  fingerprint: s('<path d="M6.5 6.5A7.5 7.5 0 0 1 19.5 11v1.5"/><path d="M4.5 10a7.6 7.6 0 0 1 .8-2"/><path d="M4.5 13.5v-1.5"/><path d="M8 18.5c.8-1.7 1-3.5 1-6.5a3 3 0 0 1 6 0c0 2-.1 3.6-.6 5"/><path d="M12 12c0 3.5-.6 6.3-2 8.5"/><path d="M15.5 20.5c.5-1 .9-2.2 1.2-3.5"/><path d="M19.4 15.5c-.2 1-.4 1.9-.7 2.8"/>'),
};

/** The Photo Hub camera logo (colored, not currentColor). */
export const logoSvg = `<svg class="logo" viewBox="0 0 64 64" aria-hidden="true">
  <defs>
    <linearGradient id="lg-body" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5aa9ff"/><stop offset="1" stop-color="#7b4df0"/></linearGradient>
    <radialGradient id="lg-lens" cx="0.4" cy="0.35" r="0.7"><stop offset="0" stop-color="#7ef3ff"/><stop offset="0.45" stop-color="#3d6bff"/><stop offset="1" stop-color="#1a1050"/></radialGradient>
  </defs>
  <path d="M22 12h20l4 6H18z" fill="#4c86ff"/>
  <rect x="6" y="16" width="52" height="38" rx="12" fill="url(#lg-body)"/>
  <rect x="11" y="21" width="8" height="5" rx="2" fill="#ffffff" opacity="0.85"/>
  <circle cx="32" cy="35" r="14" fill="#0d1440"/>
  <circle cx="32" cy="35" r="11" fill="url(#lg-lens)"/>
  <circle cx="28" cy="31" r="3" fill="#ffffff" opacity="0.8"/>
  <circle cx="50" cy="23" r="2.4" fill="#ffd36b"/>
</svg>`;
