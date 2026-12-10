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
//                World 2: `trampoline` { fill (frame), edge (legs), bed } and `mover` (moving
//                platforms: a box look plus `stripe`); themes without them use render.js defaults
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
  // ── World 2 ──
  // A bounce park on a bright morning: mint sky, round hills, coloured trampoline beds.
  park: {
    sky: ['#4cc3d9', '#e6fff4'],
    parallax: {
      factor: 0.33, horizon: 0.6, seed: 21,
      far: { shape: 'hills', color: '#9fd8c8', count: 22, spacing: 4.6, jitter: 2, w: [3.4, 3], h: [1.0, 1.4] },
      near: { shape: 'hills', color: '#74c2a6', count: 18, spacing: 6, jitter: 2, w: [2.4, 2], h: [0.6, 0.9] },
      sun: { x: 0.8, y: 0.18, r: 0.035, color: '#fff3b0' },
    },
    ground: { fill: '#4f6b4a', top: '#8fdc6a', topH: 0.12 },
    solids: {
      box: { fill: '#ff8a5b', edge: '#b04f2a', pattern: 'planks' },          // soft blocks
      platform: { fill: '#5b8cff', edge: '#2f4fa8', pattern: 'courses' },
      trampoline: { fill: '#e8eef8', edge: '#2f4fa8', bed: '#ff4f8b' },
    },
    crate: { fill: '#ffd36b', edge: '#a87b1e' },
    fence: '#2f4fa8',
    pit: '#1b2a24',
  },

  // A quarry in the late afternoon: ochre haze, cranes, rock shelves and girder lifts over pits.
  quarry: {
    sky: ['#d9774a', '#ffe0b0'],
    parallax: {
      factor: 0.3, horizon: -0.8, seed: 17,
      far: { shape: 'hills', color: '#c98a60', count: 16, spacing: 7, jitter: 3, w: [5, 4], h: [1.6, 1.8] },
      near: { shape: 'cranes', color: '#8a5236', count: 5, spacing: 16, h: [5, 2], scale: 0.5 },
    },
    ground: { fill: '#6d4b36', top: '#a27552', topH: 0.12 },
    solids: {
      box: { fill: '#8b8f96', edge: '#5a5e66', pattern: 'courses' },
      platform: { fill: '#8b8f96', edge: '#5a5e66', pattern: 'courses' },
      mover: { fill: '#e8b23a', edge: '#8f6512', pattern: 'girder', stripe: '#2b2b2b' },
    },
    crate: { fill: '#c49a5e', edge: '#6e4f26' },
    fence: '#8f6512',
    pit: '#24140c',
  },

  // A base on the moon: black sky full of stars, the earth low on the horizon, grey dust.
  moon: {
    sky: ['#02030a', '#1b2035'],
    parallax: {
      factor: 0.22, horizon: -1.2, seed: 29, starsky: true,
      far: { shape: 'hills', color: '#3a3f4f', count: 16, spacing: 8, jitter: 3, w: [6, 4], h: [0.4, 0.5] },
      near: { shape: 'hills', color: '#2a2f3e', count: 14, spacing: 7, jitter: 3, w: [3, 2], h: [0.25, 0.3] },
      moon: { x: 0.22, y: 0.2, r: 0.05, color: '#5aa7ff' },
    },
    ground: { fill: '#55596a', top: '#a4a8b5', topH: 0.08 },
    solids: {
      box: { fill: '#c9ccd6', edge: '#7c8090', pattern: 'ribs' },           // modules
      platform: { fill: '#c9ccd6', edge: '#7c8090', pattern: 'ribs' },
      trampoline: { fill: '#c9ccd6', edge: '#4d5263', bed: '#38c0ff' },
      mover: { fill: '#9aa0b4', edge: '#565c70', pattern: 'girder', stripe: '#38c0ff' },
    },
    crate: { fill: '#d8d2c0', edge: '#7c7464' },
    fence: '#7c8090',
    pit: '#000000',
  },

  // A circus tent in the evening: plum sky, striped tents, red and cream stands.
  bigtop: {
    sky: ['#3a1d4f', '#f08a7a'],
    parallax: {
      factor: 0.3, horizon: 0.2, seed: 33,
      far: { shape: 'hills', color: '#6a3a6e', count: 14, spacing: 8, jitter: 3, w: [5, 3], h: [2.4, 1.4] },
      near: { shape: 'blocks', color: '#4a2550', count: 14, spacing: 6, jitter: 2, w: [1.4, 1.2], h: [1.4, 1.6], lights: 'rgba(255, 210, 120, 0.4)', lit: 0.7, dark: 0.5 },
    },
    ground: { fill: '#5a3a2a', top: '#d9b26b', topH: 0.12 },            // sawdust ring
    solids: {
      box: { fill: '#d6363b', edge: '#7e1a1e', pattern: 'slats' },          // stands
      platform: { fill: '#f2e6c9', edge: '#a8452f', pattern: 'bricks' },
      trampoline: { fill: '#f2e6c9', edge: '#7e1a1e', bed: '#2b2140' },
      mover: { fill: '#f2e6c9', edge: '#a8452f', pattern: 'courses', stripe: '#d6363b' },
    },
    crate: { fill: '#e0b050', edge: '#8a5a20' },
    fence: '#7e1a1e',
    pit: '#1a0d1f',
  },

  // A summit at dusk: the finale. Deep teal sky, a pale moon, snowy rock and steel.
  summit: {
    sky: ['#0d2a3f', '#8a7fb8'],
    parallax: {
      factor: 0.26, horizon: -1.5, seed: 41, starsky: true,
      far: { shape: 'hills', color: '#2f4766', count: 12, spacing: 10, jitter: 4, w: [8, 5], h: [3.0, 2.0] },
      near: { shape: 'hills', color: '#1f3149', count: 16, spacing: 7, jitter: 3, w: [4, 3], h: [1.4, 1.2] },
      moon: { x: 0.72, y: 0.2, r: 0.04, color: '#f1eee0' },
    },
    ground: { fill: '#3b4658', top: '#e8eef5', topH: 0.12 },
    solids: {
      box: { fill: '#6b7890', edge: '#3b4658', pattern: 'courses' },
      platform: { fill: '#6b7890', edge: '#3b4658', pattern: 'courses' },
      trampoline: { fill: '#e8eef5', edge: '#3b4658', bed: '#ff7a3d' },
      mover: { fill: '#c8d2e0', edge: '#5a6478', pattern: 'girder', stripe: '#ff7a3d' },
    },
    crate: { fill: '#b89a6a', edge: '#6a5434' },
    fence: '#5a6478',
    pit: '#060d18',
  },
};

// Colours shared by every theme.
export const COMMON = {
  zone: 'rgba(120, 255, 170, 0.22)', zoneEdge: '#7dffb0', flagPole: '#e8e8e8', spawn: 'rgba(255, 255, 255, 0.6)',
};
