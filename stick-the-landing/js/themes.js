// Per-level looks: every colour of the world and the parallax background. Levels pick one by key
// (`theme` in levels.js). The player's colours are the same everywhere (in render.js).
//
//   sky          [top, bottom] gradient
//   parallax     factor: how much the layer moves with the camera (0 = fixed, 1 = with the world)
//                horizon: the layer's base line (m above y = 0, before parallax)
//                seed: fixed random seed, so the skyline is the same every load
//                far / near: { shape, color, ... } layers, far first
//                  shape 'hills'  rounded humps          shape 'blocks' buildings (lights = window colour)
//                  shape 'cranes' tower cranes          shape 'masts'  ships with masts
//                  (scale shrinks cranes and ships, which are drawn at 1 = life size;
//                  dark: the share of a lit building's windows left dark)
//                water: a band of sea at the horizon      moon / sun: a disc { x, y, r, color } in screen
//                fractions; starsky: true for small stars
//   ground       fill, top strip colour and its height for terrain of kind 'ground'
//   solids       per terrain kind: fill, edge, pattern ('planks', 'courses', 'bricks', 'girder',
//                'ribs', 'slats', 'none'); unknown kinds use `box`
//   crate, fence, zone, pit (the colour pits fade to; water: true draws a sea surface)

export const THEMES = {
  // Afternoon in a back yard: the Phase 1 look.
  yard: {
    sky: ['#3f7fd1', '#ffd9a8'],
    parallax: {
      factor: 0.35, horizon: 1.0, seed: 7,
      far: { shape: 'hills', color: '#8fb3d9', count: 24, spacing: 4.2, jitter: 2, w: [3, 3], h: [1.2, 1.6] },
      near: { shape: 'blocks', color: '#6b97c4', count: 18, spacing: 5.5, jitter: 2.5, w: [1.2, 1.4], h: [1.6, 2.6], lights: 'rgba(255, 236, 190, 0.35)', lit: 0.65 },
    },
    ground: { fill: '#5d4a3a', top: '#7cc45a', topH: 0.12 },
    solids: {
      box: { fill: '#c98d4d', edge: '#8a5a2b', pattern: 'planks' },
      platform: { fill: '#8b93a3', edge: '#5e6575', pattern: 'courses' },
    },
    crate: { fill: '#d8a256', edge: '#8a5a2b' },
    fence: '#4b4f5c',
    pit: '#21170f',
  },

  // Morning over flat roofs: pale sky, a hazy skyline, tar roofs with brick walls.
  rooftops: {
    sky: ['#79b8e8', '#e9f2f7'],
    parallax: {
      factor: 0.3, horizon: -1.5, seed: 21,
      far: { shape: 'blocks', color: '#b6c8da', count: 30, spacing: 2.8, w: [1.4, 1.6], h: [2.5, 4.5] },
      near: { shape: 'blocks', color: '#8ea6bf', count: 20, spacing: 4.4, w: [1.6, 1.8], h: [2.2, 3.4], lights: 'rgba(240, 248, 255, 0.45)', lit: 0.8, tanks: true },
      sun: { x: 0.82, y: 0.16, r: 0.05, color: '#fff7d6' },
    },
    ground: { fill: '#9b5a43', top: '#4b4e57', topH: 0.16 },
    solids: {
      box: { fill: '#a8adb8', edge: '#6c7280', pattern: 'slats' },       // air-con units
      platform: { fill: '#9b5a43', edge: '#6e3b2a', pattern: 'bricks' },  // stair towers
      ledge: { fill: '#c7c2b5', edge: '#857f70', pattern: 'courses' },
    },
    crate: { fill: '#c9a26b', edge: '#7a5a33' },
    fence: '#5b5f6b',
    pit: '#2a2d36',
  },

  // A building site at midday: dust-yellow sky, cranes, steel and concrete.
  site: {
    sky: ['#e3b35d', '#f7e7c4'],
    parallax: {
      factor: 0.32, horizon: 0.2, seed: 5,
      far: { shape: 'hills', color: '#d8b98a', count: 20, spacing: 5, w: [4, 3], h: [0.8, 1.2] },
      near: { shape: 'cranes', color: '#a0794a', count: 6, spacing: 14, h: [5, 2.5], scale: 0.55 },
    },
    ground: { fill: '#8a6a45', top: '#b08a5a', topH: 0.1 },
    solids: {
      box: { fill: '#9aa0a6', edge: '#666b70', pattern: 'courses' },      // concrete blocks
      platform: { fill: '#9aa0a6', edge: '#666b70', pattern: 'courses' },
      beam: { fill: '#e2a22c', edge: '#9a6a12', pattern: 'girder' },     // steel girders
      ramp: { fill: '#b88b55', edge: '#7a5a33', pattern: 'none' },       // plank ramp
    },
    crate: { fill: '#d0b070', edge: '#806030' },
    fence: '#e2a22c',
    pit: '#3a2815',
  },

  // A harbour at dusk: orange sky, sea on the horizon, piers and shipping containers.
  harbour: {
    sky: ['#3b3a6b', '#ff9a5a'],
    parallax: {
      factor: 0.28, horizon: -0.6, seed: 11,
      water: { color: '#4b4f7f', shine: 'rgba(255, 170, 110, 0.35)' },
      far: { shape: 'hills', color: '#5a4a72', count: 12, spacing: 9, w: [7, 5], h: [1.0, 1.5] },
      near: { shape: 'masts', color: '#2e2a45', count: 7, spacing: 11, scale: 0.5 },
      sun: { x: 0.25, y: 0.55, r: 0.07, color: '#ffcf7a' },
    },
    ground: { fill: '#5b4636', top: '#7a5f47', topH: 0.12 },     // pier planks
    solids: {
      box: { fill: '#c8553d', edge: '#7e2f20', pattern: 'ribs' },          // containers
      container: { fill: '#2f7f8a', edge: '#1a4d55', pattern: 'ribs' },
      platform: { fill: '#c8553d', edge: '#7e2f20', pattern: 'ribs' },
      ramp: { fill: '#6c6f78', edge: '#44464d', pattern: 'none' },          // boat slip
    },
    crate: { fill: '#b98a50', edge: '#6b4a25' },
    fence: '#2e2a45',
    pit: '#1d2a4a', water: true,
  },

  // A city at night: dark blue sky, stars, a moon and lit towers.
  night: {
    sky: ['#070b1f', '#263a6b'],
    parallax: {
      factor: 0.25, horizon: -2.5, seed: 3, starsky: true,
      far: { shape: 'blocks', color: '#141c38', count: 34, spacing: 2.6, w: [1.4, 1.8], h: [3, 4.5], lights: 'rgba(255, 214, 120, 0.18)', lit: 0.5, dark: 0.6 },
      near: { shape: 'blocks', color: '#0b1126', count: 22, spacing: 4.2, w: [1.8, 1.6], h: [2.4, 3], lights: 'rgba(255, 220, 140, 0.4)', lit: 0.7, dark: 0.55, tanks: true },
      moon: { x: 0.78, y: 0.18, r: 0.045, color: '#f4f1de' },
    },
    ground: { fill: '#2b2f3d', top: '#4a5068', topH: 0.12 },
    solids: {
      box: { fill: '#4a5068', edge: '#2b2f3d', pattern: 'slats' },
      platform: { fill: '#3c3550', edge: '#241f33', pattern: 'bricks' },
      ledge: { fill: '#58607a', edge: '#343a4d', pattern: 'courses' },
      beam: { fill: '#8a3b3b', edge: '#4f2020', pattern: 'girder' },
      ramp: { fill: '#4a5068', edge: '#2b2f3d', pattern: 'none' },
    },
    crate: { fill: '#8a7a5a', edge: '#4d4330' },
    fence: '#58607a',
    pit: '#03050d',
  },
};

// Colours shared by every theme.
export const COMMON = {
  zone: 'rgba(120, 255, 170, 0.22)', zoneEdge: '#7dffb0', flagPole: '#e8e8e8', spawn: 'rgba(255, 255, 255, 0.6)',
};
