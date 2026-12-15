// The campaign in worlds (Phase 5). LEVELS (levels.js) is World 1, unchanged; WORLD2 (world2.js)
// is World 2. CAMPAIGN is every level in play order; its indexes are what the level select, the
// unlock rule and main.js use. Level ids are unique across worlds, so the v2 save needs no change.
//
// Unlocks: level n + 1 opens when level n has at least one star; the first level of a world also
// needs `stars` total stars (World 2: 10, so the pike and the layout are open by then; World 3
// (Phase 8, world3.js): 20, and as the first level after level 10 it also needs level 10 done).

import { LEVELS } from './levels.js';
import { WORLD2 } from './world2.js';
import { WORLD3 } from './world3.js';

export const WORLDS = [
  { id: 1, name: 'World 1', levels: LEVELS, stars: 0 },
  { id: 2, name: 'World 2', levels: WORLD2, stars: 10 },
  { id: 3, name: 'World 3', levels: WORLD3, stars: 20 },
];
export const CAMPAIGN = WORLDS.flatMap(w => w.levels);
export const worldOf = level => WORLDS.find(w => w.levels.includes(level)) || WORLDS[0];
export const campaignIndex = id => CAMPAIGN.findIndex(l => l.id === id);
