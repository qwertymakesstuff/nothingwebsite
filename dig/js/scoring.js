// Points, depth and "best possible" answers: pure functions, no DOM.

import { CONFIG } from './config.js';

export function tierById(id, config = CONFIG) {
  const tier = config.tiers.find(t => t.id === id);
  if (!tier) throw new Error(`Unknown tier: ${id}`);
  return tier;
}

// Higher rank = more niche. Dirt is 0.
export function tierRank(id, config = CONFIG) {
  const rank = config.tiers.findIndex(t => t.id === id);
  if (rank < 0) throw new Error(`Unknown tier: ${id}`);
  return rank;
}

export function pointsFor(tierId, config = CONFIG) {
  return tierById(tierId, config).points;
}

export function depthFor(points, config = CONFIG) {
  return Math.round(points * config.metresPerPoint);
}

// The most niche answers for a prompt, most niche first (ties keep data order), leaving out any
// answer the player already gave.
export function nichestAnswers(prompt, count = CONFIG.summaryBestCount, exclude = null, config = CONFIG) {
  return prompt.answers
    .map((a, i) => ({ a, i, r: tierRank(a.tier, config) }))
    .filter(x => x.a !== exclude)
    .sort((x, y) => y.r - x.r || x.i - y.i)
    .slice(0, count)
    .map(x => x.a);
}
