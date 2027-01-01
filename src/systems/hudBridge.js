// DOM elements that the render loop updates directly every frame (reticle, floating
// score text, radar, screen flashes). Bypassing React here keeps gameplay re-render free.
export const hudEls = {
  reticle: null,
  hitmarker: null,
  lock: null,
  assist: null,
  floaters: [],
  radar: null,
  damage: null,
  lowHull: null,
  radarRead: null,
  lowShield: null,
  shield: null,
  nova: null,
  offscreen: [],
  vitals: null,
  hullRow: null,
  shieldRow: null,
  energy: null,
  weapon: null,
  mission: null,
};
