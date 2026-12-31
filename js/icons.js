// Every icon in the game, drawn in the crabs' style: flat colour, thick dark outline. Used by the page and the canvas.
const INK = '#3a1d12';
const icon = body => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48" aria-hidden="true"><g stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;
const miniCrab = (x, y, s, c) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-12 4L-18 9M12 4L18 9M-5-8V-14M5-8V-14" fill="none"/><circle cx="-16" cy="-6" r="5.500" fill="${c}"/><circle cx="16" cy="-6" r="5.500" fill="${c}"/><ellipse rx="13" ry="9.500" fill="${c}"/><circle cx="-5" cy="-14" r="4" fill="#fff"/><circle cx="5" cy="-14" r="4" fill="#fff"/><path d="M-4-14H-3.990M6-14H6.010" stroke-width="3.500"/><path d="M-4 3Q0 6 4 3" fill="none" stroke-width="2"/></g>`;
const ICONS = {
  coconut: icon(`<circle cx="24" cy="24" r="18" fill="#8f5a33"/><path d="M12 20Q16 11 25 11" fill="none" stroke="#c98d58"/><g fill="${INK}" stroke="none"><circle cx="21" cy="22" r="2.800"/><circle cx="31" cy="21" r="2.800"/><circle cx="27" cy="30" r="2.800"/></g>`),
  mango: icon(`<path d="M27 11C41 11 45 25 37 35S14 45 7 34S13 11 27 11z" fill="#ffb52e"/><path d="M37 34C30 43 15 44 8 35C18 38 29 36 37 34z" fill="#f0643c" stroke="none"/><path d="M27 11C41 11 45 25 37 35S14 45 7 34S13 11 27 11z" fill="none"/><path d="M27 11Q29 3 40 5Q38 13 27 11z" fill="#5cbf45"/><path d="M15 23Q18 18 23 17" fill="none" stroke="#fff3c0"/>`),
  ginip: icon(`<path d="M24 16V5M24 9Q31 3 38 7Q32 14 24 9z" fill="#5cbf45"/><g fill="#a6d84c"><circle cx="15" cy="21" r="8"/><circle cx="33" cy="21" r="8"/><circle cx="24" cy="25" r="8"/><circle cx="17" cy="36" r="8"/><circle cx="32" cy="36" r="8"/></g>`),
  slipper: icon(`<g transform="rotate(38 24 24)"><path d="M24 2C34 2 36 13 33 23C32 31 35 46 24 46S16 31 15 23C12 13 14 2 24 2z" fill="#ff6f91"/><path d="M24 11Q17 15 16 25M24 11Q31 15 32 25" fill="none" stroke-width="7"/><path d="M24 11Q17 15 16 25M24 11Q31 15 32 25" fill="none" stroke="#ffe14d" stroke-width="3"/></g>`),
  rooster: icon(`<path d="M12 24Q2 21 4 8Q14 10 18 22z" fill="#2f9e8f"/><path d="M20 38V45M27 38V45" fill="none"/><path d="M31 12Q24 12 24 20Q18 25 11 22Q9 39 24 39Q39 39 38 20Q38 12 31 12z" fill="#fff3dc"/><path d="M25 13Q22 5 28 7Q30 1 33 6Q39 4 37 13z" fill="#e8503a"/><path d="M38 17L46 20L38 23z" fill="#ffb52e"/><path d="M36 24Q40 30 34 30z" fill="#e8503a"/><path d="M15 28Q21 35 27 28" fill="none"/><circle cx="33" cy="17" r="2" fill="${INK}" stroke="none"/><path d="M29 14L35 13" stroke-width="2.500"/>`),
  breadfruit: icon(`<path d="M24 11V4" fill="none"/><path d="M24 8Q34 0 43 7Q36 15 24 10z" fill="#48a43e"/><circle cx="24" cy="28" r="17" fill="#8ccf4d"/><g fill="none" stroke="#4d8f32" stroke-width="2.500"><path d="M15 21L19 25L15 29M24 17L28 21L24 25M33 22L29 26L33 30M20 33L24 37L28 33"/></g>`),
  left: icon('<path d="M31 8L13 24L31 40z" fill="#fff"/>'),
  right: icon('<path d="M17 8L35 24L17 40z" fill="#fff"/>'),
  jump: icon('<path d="M24 5L39 21H31V33H17V21H9z" fill="#fff"/><path d="M12 42H36" fill="none"/>'),
  map: icon('<path d="M4 34Q14 30 24 34T44 34V43H4z" fill="#2d8fd0"/><path d="M8 33Q14 18 25 21T41 33Q24 36 8 33z" fill="#5cbf45"/><path d="M27 23C21 15 20 12 20 10A7 7 0 0 1 34 10C34 12 33 15 27 23z" fill="#e8503a"/><circle cx="27" cy="10" r="1.500" fill="#fff" stroke="#fff"/>'),
  pause: icon('<path d="M12 8H20V40H12zM28 8H36V40H28z" fill="#fff"/>'),
  gear: icon('<path d="M20 5H28L29 11L34 14L40 11L44 18L39 22V26L44 30L40 37L34 34L29 37L28 43H20L19 37L14 34L8 37L4 30L9 26V22L4 18L8 11L14 14L19 11z" fill="#d8dfe4"/><circle cx="24" cy="24" r="6" fill="#fff3cf"/>'),
  trophy: icon('<path d="M13 9H5Q5 21 15 22M35 9H43Q43 21 33 22" fill="none"/><path d="M13 5H35V16Q35 28 24 28T13 16z" fill="#ffd23a"/><path d="M24 28V36M15 42Q15 36 24 36T33 42z" fill="#ffb52e"/>'),
  sun: icon('<path d="M24 3V8M24 40V45M3 24H8M40 24H45M9 9L12 12M36 36L39 39M39 9L36 12M12 36L9 39" fill="none"/><circle cx="24" cy="24" r="11" fill="#ffd23a"/>'),
  home: icon('<path d="M4 38Q24 26 44 38V44H4z" fill="#f2cf86"/><path d="M25 34Q29 24 25 14" fill="none" stroke-width="6"/><path d="M25 34Q29 24 25 14" fill="none" stroke="#b67a45" stroke-width="2.500"/><path d="M25 14Q12 4 6 17Q16 13 25 14Q22 22 14 26Q30 24 25 14Q40 16 41 26Q45 10 25 14Q33 2 20 3Q24 7 25 14z" fill="#5cbf45"/>'),
  crab: icon(miniCrab(24, 29, 1.05, '#e8503a')),
  two: icon(miniCrab(14, 20, .62, '#e8503a') + miniCrab(33, 37, .62, '#3d8bf0')),
};
// Canvas copies of the weapon icons (missing for a moment while they load, which is before anyone can fire).
const ICON_IMAGES = Object.fromEntries(['coconut', 'mango', 'ginip', 'slipper', 'rooster', 'breadfruit'].map(k => {
  const i = new Image();
  i.src = 'data:image/svg+xml,' + encodeURIComponent(ICONS[k]);
  return [k, i];
}));
