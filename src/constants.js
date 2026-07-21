// ─────────────────────────────────────────────────────────────────────────────
// All gameplay tuning lives here. These numbers ARE the design — if we ever
// port to Unity, this file plus DESIGN.md is the spec.
// ─────────────────────────────────────────────────────────────────────────────

export const BRUSH = {
  bristleLength: 0.07,     // meters, ferrule tip to bristle tip at rest
  touchEpsilon: 0.003,     // contact begins this far from the canvas surface
  maxSquishDepth: 0.05,    // penetration depth that counts as a full squish
  minRadius: 0.005,        // dab radius (m) at feather-light touch
  maxRadius: 0.026,        // dab radius (m) at full squish
  minAlpha: 0.34,          // dab opacity at light touch (dwell builds it up)
  maxAlpha: 0.96,          // dab opacity at full squish
  radiusCurve: 0.8,        // pow() exponent shaping squish → radius
  dabSpacing: 0.35,        // dabs are stamped every (radius * this) along a stroke
  maxDabsPerFrame: 80,     // hard cap so a fast swipe can't tank the frame

  // Visual squish: at full squish the tip squashes to 35% length, flares 90%
  squashAmount: 0.65,
  flareAmount: 0.9,

  // Idle jiggle spring (the "gooey" tip lag when waving the brush around)
  jiggleStiffness: 220,    // spring k
  jiggleDamping: 14,       // damper
  jiggleMaxAngle: 0.45,    // radians, max visual tip deflection
};

// Paint types = dab-parameter presets. Same contact math, different feel:
// watercolor lays big feathered translucent washes, the marker draws dense
// crisp constant-width lines, the round brush is the expressive all-rounder.
// `hardness` picks the dab texture profile in paintSurface.js.
export const BRUSH_TYPES = {
  round: {
    ...BRUSH,
    key: 'round',
    hardness: 'medium',
    handleColor: '#ff3b30',
    stripeColor: '#ff9ecb',
  },
  watercolor: {
    ...BRUSH,
    key: 'watercolor',
    bristleLength: 0.075,
    maxSquishDepth: 0.06,
    minRadius: 0.012,
    maxRadius: 0.05,
    minAlpha: 0.1,
    maxAlpha: 0.38,
    radiusCurve: 0.7,
    dabSpacing: 0.3,
    squashAmount: 0.7,
    flareAmount: 1.1,
    hardness: 'soft',
    handleColor: '#18b4ff',
    stripeColor: '#fdf8ee',
  },
  marker: {
    ...BRUSH,
    key: 'marker',
    bristleLength: 0.05,
    maxSquishDepth: 0.035,
    minRadius: 0.012,
    maxRadius: 0.02,
    minAlpha: 0.9,
    maxAlpha: 1.0,
    radiusCurve: 1.0,
    dabSpacing: 0.22,
    squashAmount: 0.35,
    flareAmount: 0.3,
    hardness: 'hard',
    handleColor: '#1fd75c',
    stripeColor: '#33343a',
  },
};

export const CANVAS = {
  width: 0.62,             // meters
  height: 0.48,
  resolution: 1024,        // texture px along the wide edge
  background: '#fdf8ee',   // warm paper white
};

export const HAPTICS = {
  strokeBase: 0.08,        // constant rumble while touching
  strokeScale: 0.45,       // + this * squish
  dip: 0.7,
  button: 0.9,
};

// Candy palette — punchy, kid-first, reads instantly at arm's length
export const PAINT_COLORS = [
  '#ff2438', // cherry red
  '#ff8a00', // orange pop
  '#ffd400', // banana yellow
  '#1fd75c', // gumball green
  '#18b4ff', // sky blue
  '#6a4df5', // grape
  '#ff53ab', // bubblegum pink
  '#8a4f2c', // chocolate
  '#ffffff', // marshmallow
  '#33343a', // licorice (soft black)
];

// Room / art direction (from the Vacation Simulator reference: mint haze,
// blond wood, one loud red accent, no outlines, everything chunky)
export const ROOM = {
  size: 7,                 // square room, meters
  wallHeight: 3.4,
  wall: '#bfeadf',         // mint
  accentWall: '#ffb3a0',   // coral
  floor: '#e8b56b',        // blond wood
  rug: '#7fd8c3',
  ceiling: '#fff6e5',
  fogColor: '#cdeee2',
  trim: '#fdf8ee',
  easelWood: '#d9a05b',
  easelWoodDark: '#b57e40',
  accentRed: '#ff3b30',
  accentPink: '#ff9ecb',
};
