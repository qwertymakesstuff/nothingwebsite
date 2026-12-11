# Dig (`/dig/`), working title

A trivia mining game. Each prompt ("Name a chemical element") has many right answers, and each
answer is an ore tier: obvious answers are Dirt or Stone, rarer ones Coal, Iron, Gold or Emerald,
very niche ones Diamond, and a few near-impossible ones are secret Painite. Points add up to how
many metres you dig. Plain HTML, CSS and ES modules: no build step, no dependencies, no backend.

The name lives in `js/config.js` (`GAME_NAME`, `SLUG`). Renaming also means changing the folder,
`index.html`'s `<title>`/`<h1>` fallback, the banner (`play/public/banners/dig.svg`) and the listings
(`play/public/games.json`, `pages.html`), then running `node tools/offline/build-manifest.mjs`.

## Playing

- 7 prompts per run, picked at random from the bank, 25 seconds each.
- Type one answer and press Enter (or the keyboard's Go key, or **Dig**). One attempt per prompt:
  an answer that isn't on the list, or could mean two answers, is a cave-in (0 points). Running out
  of time also scores 0. An empty submission is ignored and doesn't use up the attempt.
- After the result, Enter (or **Next**) moves on. The input keeps focus the whole time, so phones
  keep their keyboard open.
- The summary lists every prompt, what you typed, its tier and points, and the three most niche
  answers you could have found.

| Tier | Dirt | Stone | Coal | Iron | Gold | Emerald | Diamond | Painite |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Points | 1 | 3 | 8 | 20 | 50 | 120 | 300 | 1000 |

## Files

```
dig/
  index.html  css/style.css  README.md  HANDOFF.md
  js/config.js   names, tiers and points, timer, prompts per run, typo rules
  js/prompts.js  the prompt bank (data)
  js/match.js    normalization and answer matching (pure)
  js/scoring.js  points, depth, most niche answers (pure)
  js/run.js      run state machine (pure; the caller passes the time in)
  js/render.js   DOM output only
  js/main.js     controller: clock, input events
tests/music/dig.test.mjs
```

Tests: `node --test tests/music/dig.test.mjs`. Details, data format and matching rules are in
`HANDOFF.md`.
