# Dig: handoff (after Phase 2, cartoon tunnel mining)

Phase 1 built the playable loop: prompt, typed answer, rarity-tier scoring, 25-second timer,
7-prompt runs, depth, and an end-of-run summary. It is committed (1ccd092).

Phase 2 makes it look and feel like cartoon tunnel mining: a hand-drawn-style cross-section of
earth with a miner tunnelling right, per-tier digs, Diamond and Painite breakthroughs, failure
animations, an urgent timer, a summary tunnel strip, and synthesised sound. **Phase 2 is not
committed.** Rules, prompts and points are unchanged (section 9 has the detail).

Rarity still comes from hand-curated data, and there is no backend.

The repo has no `docs/CHATGPT_HANDOFF.md`. Each game keeps its own `HANDOFF.md`
(see `stick-the-landing/HANDOFF.md`), so this file follows that pattern.

## 1. What was built

| File | Role |
| --- | --- |
| `dig/index.html` | Three screens (start, play, summary) and one `<form>` with the answer input |
| `dig/css/style.css` | Plain functional layout. Mobile first, 18px input (no iOS zoom) |
| `dig/js/config.js` | `GAME_NAME`, `SLUG`, `TIERS` (id, name, points, colour), `CONFIG` (timer, prompts per run, metres per point, typo rules, summary size, Enter guard) |
| `dig/js/prompts.js` | `PROMPTS`: 10 prompts, 32–199 answers each |
| `dig/js/match.js` | `normalize`, `keyOf`, `numbersIn`, `editDistance`, `buildIndex`, `matchAnswer` (pure) |
| `dig/js/scoring.js` | `pointsFor`, `tierRank`, `depthFor`, `nichestAnswers` (pure) |
| `dig/js/run.js` | `startRun`, `submitGuess`, `expire`, `canAdvance`, `advance`, `timeLeft`, `totalPoints`, `depthOf`, `summarize` (pure, time passed in) |
| `dig/js/render.js` | Writes the DOM from state. No rules here |
| `dig/js/main.js` | Owns the run, a 100 ms clock (`setInterval`), and the input events |
| `dig/README.md` | Player-facing rules and file map |
| `tests/music/dig.test.mjs` | 21 tests |

Site changes, the minimum needed to link it, the same way Stick the Landing was linked:
- `play/public/games.json`: one entry, group `puzzles`, after Elemental
- `play/public/banners/dig.svg`: new banner
- `pages.html`: one row in "bigger games" (count 18 → 19)
- `offline-files.json`: regenerated with `node tools/offline/build-manifest.mjs` (it only adds the 11 new files)

## 2. Data format

`PROMPTS` (exported from `js/prompts.js`):

```js
{ id: 'africa',
  text: 'Name a country in Africa',
  note: 'Any of the 54 UN member states in Africa.',          // optional, shown under the prompt
  decoys: ['Iberia'],                                          // optional, always rejected (see rule 6)
  answers: [ { name: 'Ivory Coast', aliases: ["Côte d'Ivoire"], tier: 'iron' }, ... ] }
```

In the source, answers are grouped by tier (`tiers: { dirt: [...], stone: [...] }`). Each entry is
`'Name'` or `['Name', 'alias', ...]`, and `expand()` flattens them into the format above.
Tier ids: `dirt stone coal iron gold emerald diamond painite`.

Seed prompts (answers: dirt/stone/coal/iron/gold/emerald/diamond/painite):

| id | Prompt | Answers |
| --- | --- | --- |
| game-number | Video game whose title ends in a number (digits or Roman numerals) | 199, curated, not exhaustive |
| africa | Country in Africa | 54 (all UN members) |
| us-capital | US state capital | 50 |
| element | Chemical element | 118 |
| moon | Moon in our solar system (planets and dwarf planets) | 65, named moons, not exhaustive |
| bone | Bone in the human body | 55, with everyday names |
| shakespeare | Play by Shakespeare | 39 (36 Folio + Pericles, TNK, Edward III) |
| nfl | NFL team | 32 |
| constellation | IAU constellation | 88 |
| best-picture | Best Picture Oscar winner | 97 (1929–2025 ceremonies) |

The tests check the closed lists against reference lists (all 88 constellations and all 118
elements) and check the counts.

## 3. Matching rules (`js/match.js`)

1. **Normalize:** decompose Unicode and drop accents (plus ß→ss, æ→ae, ø→o and similar). Lower-case.
   `&` becomes "and". Apostrophes are dropped. Other punctuation becomes a space. Spaces collapse,
   and a leading whole word "the" is dropped.
2. **Key:** the normalized text with spaces removed, so "Spider-Man", "spider man" and
   "SPIDERMAN" are the same key.
3. **Exact match first.** Every canonical name and alias is a key. A key used by one answer
   matches it. A key used by two or more answers is **ambiguous and rejected**, e.g. "New York",
   "LA", "Congo", "ear bone", or a bare "Henry IV"/"Henry VI".
4. **One typo:** one insertion, deletion, substitution or swap of two neighbouring characters is
   forgiven, but only if:
   - the guess has 6 or more characters, ignoring spaces;
   - the answer key it is compared with also has 6 or more;
   - the numbers in both are identical. Numbers here means runs of digits and standalone Roman
     numerals I–XXXIX. So "Fallout 5" never becomes "Fallout 4", "Henry VI" never becomes
     "Henry IV", and "Left 4 Dead" never becomes "Left 4 Dead 2".
5. If one typo could reach two or more different answers, the guess is **ambiguous and rejected**
   ("Bambia" could be Gambia or Zambia; "Carium" could be Cerium or Curium).
6. A prompt's **decoys** are known wrong answers that sit one typo from a right one. They are
   rejected before typos are tried: "Titanic" (moon Titania), "Europe" (Europa), "Hamnet" (Hamlet),
   "Pacers" (Packers), "Iberia" (Liberia).

The thresholds are `CONFIG.minTypoLength` (6) and `CONFIG.maxTypoDistance` (1).
Plurals and number words are not inferred. They have to be aliases, e.g. "Ribs", "Twelve Years a Slave".

## 4. Run rules (`js/run.js`)

- `startRun` shuffles the bank (injectable `rng`) and takes `promptsPerRun` (7) distinct prompts.
- The deadline is `now + timerSeconds × 1000`. `expire(run, now)` at or after the deadline records
  a timeout worth 0. A guess submitted at or after the deadline also counts as a timeout.
- An empty guess is ignored. Any other guess uses up the prompt's single attempt.
- `canAdvance` blocks Enter for 400 ms after a result, so a double press can't skip it.
  `advance` gives the next prompt a fresh deadline, or moves to `done` after the last prompt.
- Depth = total points × `metresPerPoint` (1).
- The summary lists each result plus the `summaryBestCount` (3) most niche answers, leaving out
  the one the player gave. Ties keep data order.

## 5. Test results

- `node --test tests/music/dig.test.mjs`: 21/21 pass. They cover config; data integrity (alias
  self-match, deliberate sharing, complete lists); normalization; number extraction; edit distance;
  matching (aliases, typos, short-answer strictness, two-typo rejection, number protection,
  ambiguity, about 40 wrong, gibberish and decoy guesses); scoring; and runs (empty guess, one
  attempt, Enter guard, timeout, late submit, a full 7-prompt run with summary).
- Full suite `node --test tests/music/*.test.mjs`: 811/811 pass (790 existing + 21 new).
- Browser play (Playwright, Chromium):
  - Desktop 1280×800 and iPhone 13 emulation (390 px, touch). Two full runs each: before and
    after the final text and style fixes.
  - Each desktop run included a wrong answer, an ambiguous answer ("New York"), a real 25 s
    timeout, an alias, a typo, a niche answer and a common answer. Scoring, depth and the summary
    were correct.
  - The input kept focus through every step. No console errors. "Dig again" reset to 1/7, 0 m.
  - Stick the Landing, Elemental, the arcade (Dig listed, banner loads) and `pages.html` load with
    no errors.

## 6. Known limitations

- **Rarity is editorial.** Tiers are one editor's guess, not player data. Phase 2+ could weight
  tiers by how often players actually give each answer (needs a backend).
- **Open-ended prompts are not exhaustive** (games, moons, bones). A real but unlisted answer is a
  cave-in. The game prompt is strict about its rule: "The Witcher 3: Wild Hunt" and
  "Uncharted 4: A Thief's End" don't end in a number, and only a few annual sports titles are
  listed.
- **Strictness costs some fair answers.** Answers under 6 characters need exact spelling
  ("Lybia" fails), and two-letter slips fail ("Clavical" for Clavicle). A bare "Henry IV" is
  rejected as ambiguous. An ambiguous guess uses up the attempt, as the brief requires.
  Whether ambiguity should allow a second try is a design question for later.
- The Best Picture list stops at the 2025 ceremony (Anora).
- ~~On a timeout, a quick Enter skipped "Time's up".~~ Fixed in Phase 2: a timeout holds the
  result for `CONFIG.timeoutGuardMs` (1.2 s).
- Not tested on real phones (iOS Safari, Android Chrome); only emulated. Real on-screen
  keyboards, the Go key and keyboard-open layout should be checked by hand.
- The timer keeps running while the tab is hidden, so coming back after the deadline settles the
  prompt as a timeout.

## 7. Full-suite status

The baseline before this work was 790 tests, all passing. One test (`offline.test.mjs`) failed
only while the new files were missing from `offline-files.json`. Regenerating the manifest fixed it.
Now 811/811 pass.

## 8. What Phase 2 built on (Phase 1 notes)

- **Hooks:** `render.js` functions are the only DOM writers. `renderResult(result)` gets the
  tier, points and typo flag, which is the natural trigger for ore animations, a Diamond
  celebration and Painite reveals. `renderHud(run, depth)` can drive a depth meter or a shaft
  view. `main.js`'s `showResult` / `showAsking` / `finish` are the state-change points for sound.
- **Tier styling** lives in `TIERS[].color`. Add sprite or sound ids beside it rather than in
  render code.
- **Rules are pure** (`run.js`, time passed in), so daily mode (seeded `rng`), sharing (serialize
  `run.results`) and streaks can be added without touching the DOM.
- **Data:** new prompts go in `prompts.js`. The data tests catch accidental alias collisions,
  except collisions listed in the test's `shared` map.

## 9. Phase 2: cartoon tunnel mining

### What changed

The play screen is now a cartoon cross-section of the earth. A lanky miner (yellow helmet with a
lamp, orange shirt, blue overalls) digs a horizontal tunnel to the right with a pickaxe.

- **Layout.** The canvas fills the play screen behind everything. A `.tunnel-band` spacer under
  the HUD keeps the tunnel visible, and the prompt, input and result sit on a solid
  `.play-panel` so they stay readable.
  - On narrow screens (≤520 px) the canvas is a window over the HUD and band only
    (`fitScene` in render.js). This keeps slow phones smooth.
- **Per answer.** Each answer is one dig:
  - The miner winds up and strikes, chips fly, the tunnel advances by **tier rank**
    (`fx.advance`, not points), and he walks after the face.
  - The tier's ore appears in the newly cut roof, floor and face.
  - A label shows the tier name and points, and the view scrolls to keep the miner near the face.
- **Rock.** The rock darkens and gets denser along the tunnel (`ROCK_ZONES`): soft earth, clay,
  hard rock, deep rock. Hanging lanterns and the headlamp light pools in the dark.
- **Distance marker.** A wooden sign behind the miner shows the existing metre value, switching
  to the new value at the reveal. The HUD label is now "dug". The number itself is unchanged.
- **Diamond.** The face breaks into a wall of pale-blue gems, with gems along the walls,
  sparkles, a *local* light burst (never full-screen) and a fanfare. The miner cheers, and the
  label reads "DIAMOND!".
- **Painite.** A deep red/pink glowing crystal pocket opens past the face, with slow rotating
  rays, rising embers, its own drone-and-bells sound and a pulsing "PAINITE" banner. The miner
  stands amazed.
- **Wrong.** Rocks fall from the roof into the tunnel and stay as rubble, with a short shake and
  a cave-in rumble, and the miner flinches.
- **Ambiguous.** The pick bounces off: sparks, a "tink", the miner recoils, a crack and bobbing
  "?" marks appear on the face, and dust crumbles down. The tunnel does not advance.
- **Timeout.** The miner stops and slumps, the lanterns flicker and dim, and "Time's up" shows
  at once. Enter is ignored for `CONFIG.timeoutGuardMs` (1200 ms), then skips as usual.
- **Timer.** In the last `CONFIG.urgentSeconds` (5) the bar turns red and pulses, the HUD time
  turns red, and a tick sounds each second.
- **Summary.** A compact strip of the whole finished tunnel, with a numbered badge at each
  answer's place, sits above the per-prompt ore row (drawn ore, rubble, split block or dead
  lantern, each captioned), then the existing results list.
- **Sound.** Synthesised with WebAudio, no files:
  - strike;
  - a per-tier reveal, rising in pitch and brightness by tier;
  - the diamond fanfare and the painite sound;
  - cave-in, ambiguous "tink" and timeout;
  - the last-5-seconds tick.

  No AudioContext exists until the first click, tap or key press. The mute toggle (start screen
  and HUD ♪) is saved in localStorage (`dig.muted`). Muting suspends the context and plays
  nothing.
- **Input.**
  - Animations never block typing or focus.
  - The next prompt's timer starts only when that prompt is shown (`advance` sets it, and
    `showAsking` renders it at once).
  - Enter after the guard skips the rest of an animation (`sceneSkip`).
  - Tapping Next or ♪ does not steal focus from the input.
- **Reduced motion.** With `prefers-reduced-motion`:
  - no swing, shake, flash, rays, particles or scrolling animation;
  - the face and camera jump, ore and labels fade in, and the miner takes his final pose;
  - the CSS pulses are replaced by fades.

### Files

| File | Phase 2 role |
| --- | --- |
| `js/config.js` | Per-tier `fx` (shape, sparkles, glow, chips, advance, ores, celebrate) and `sfx` (root, notes, wave, gap, shimmer) **inside each `TIERS` entry**. Also `OUTCOMES` (miss, ambiguous, timeout: name, colour, fx), `ROCK_ZONES`, `TUNNEL_STYLE`, `FX_TIMING`, `MUTE_KEY`, and `CONFIG.timeoutGuardMs` / `urgentSeconds` / `maxParticles` |
| `js/fx.js` (new) | Pure: `effectFor(result)`, `advanceFor`, `zoneAt(x)` (blended zones), `tunnelSegments(results)`, `mix` |
| `js/art.js` (new) | Everything drawn in code: 8 ore shapes, sparkle, glow, lantern, rubble, split block, "?" mark, miner with poses (`POSES`, `blendPose`, `drawMiner`), pickaxe, wooden sign |
| `js/scene.js` (new) | `Tunnel` class: one canvas, seeded and cached pebble tiles, camera, dig and failure animations, lighting, capped particles, and a strip mode for the summary |
| `js/sound.js` (new) | `createSound()`: WebAudio synthesis, unlock on gesture, persisted mute, `playResult(result)` timed to the animation |
| `js/run.js` | Only `advanceGuardFor` / `canAdvance`: the longer guard after a timeout |
| `js/render.js`, `js/main.js`, `index.html`, `css/style.css` | Tunnel layout, reveal label, urgency, sound toggles, summary strip |
| `tests/music/dig.test.mjs` | Now 29 tests (8 for Phase 2) |

`match.js`, `scoring.js` and `prompts.js` are unchanged. So are timer length, run length, tier
points and matching. A test pins the rule values. No other game or shared site code changed;
only `offline-files.json` was regenerated for the 4 new files.

### Art approach

- **No assets.** No image, font or audio files and no new dependencies: everything is Canvas 2D
  paths drawn at runtime. The art is original. The reference cartoon was used only as a style
  guide (warm cobbled earth, a light smooth cavity, a lanky miner, pale-blue gem clusters).
- **Rock.**
  - Wobbly pebble blobs with darker outlines and a highlight. They are seeded per 3×10
    tunnel-height tile (mulberry32), so the rock never shimmers between frames.
  - Tiles are rendered once into offscreen canvases and draw the overlapping pebbles of their
    neighbours, so they join without seams. The base colour blends continuously along the tunnel.
  - At most 40 tiles are cached. Tiles the next dig could scroll into are pre-rendered while
    idle (`warm()`).
- **Tunnel.** A wobbly roof (1-D noise), a flat plank floor, a rounded face, a thick ink outline,
  and an entry shaft with a ladder at the left.
- **Miner.** Two-bone limbs posed by blending named poses (idle, windup, strike, recoil, flinch,
  slump, cheer, amazed), with ink outlines and simple mood faces.
- **Tiers without colour.** Each tier has a distinct ore *shape*:
  - clod, rock, lump, vein, nugget, prism, gem, crystal;
  - plus count and size, label text, special breakthrough shapes, sound pitch, and summary
    captions.
- **Performance.**
  - One `requestAnimationFrame` loop runs only while something moves, then stops.
  - Particles are capped at `CONFIG.maxParticles` (80).
  - The lighting mask is drawn at quarter resolution.
  - The canvas DPR is capped at 2 and **steps down adaptively** (2 → 1.5 → 1.25 → 1) if digs
    average under ~45 fps. While the scene animates, old tiles are drawn scaled rather than
    rebuilt.

### Where to tune

- **Per tier:** `TIERS[i].fx` and `TIERS[i].sfx` in `config.js`. A test checks that `advance`
  rises with tier rank.
- **Failures:** `OUTCOMES.*.fx` sets rock count, shake, dust and flicker.
- **Timing:** `FX_TIMING` (impact 180 ms, reveal 380 ms, advance 520 ms, celebrations 1.6 s and
  2.6 s).
- **Rock and tunnel colours:** `ROCK_ZONES` and `TUNNEL_STYLE`.
- **Layout:** the band height is `.tunnel-band` in `style.css`.

### How to trigger each result

Open `/dig/?debug`. It exposes read-only `window.__dig = { prompts, run(), scene(), sound(), muted() }`.

- **A tier:** `__dig.prompts.find(p => p.id === __dig.run().promptIds[__dig.run().index]).answers`
  lists each answer's tier, so type one from the tier you want. Not every prompt has Painite.
- **Wrong:** any gibberish, e.g. `qwertyuiop`.
- **Ambiguous:** Africa `Congo`, Bone `ear bone`, Shakespeare `Henry IV`, NFL `New York`,
  Element `Carium`.
- **Timeout:** wait 25 s (typing without submitting is fine).

### Phase 2 test results

- `node --test tests/music/*.test.mjs`: **819/819 pass** (790 site + 29 Dig).
  - Phase 2 tests cover per-tier params, advance by rank, outcome fx, effect mapping (11
    distinct), zone blending, tunnel segments, and the 1.2 s timeout guard.
  - The sound tests use a fake AudioContext. They check: no context before unlock; all 11 results
    play and release their nodes; richer sound at higher tiers; a painite-only drone; 11 distinct
    pitch signatures; and mute that persists and blocks everything.
- **Playwright (Chromium)** at desktop 1280×800 (keyboard) and iPhone 13 emulation (390 px,
  touch, tapping buttons):
  - All 11 results were triggered on each: dirt through painite, plus wrong, ambiguous and
    timeout. Each was screenshotted, along with the summaries. There were no console errors.
  - Timeout guard: Enter spammed every 40 ms after a timeout; the result held for 1212–1340 ms.
  - Audio: no context or nodes before the first interaction; 155 nodes made and all released.
- **Frame rate**, iPhone 13 emulation with 4× CPU throttle in headless software rendering:
  - Diamond: 46 fps as the run's first dig (while the resolution adapts), worst frame 67 ms.
  - Painite: 56 fps, worst frame 33 ms.
  - Before the narrow-screen window and adaptive resolution, these were 16–27 fps.
- **Reduced motion:** 0 particles; labels fade; final poses with no flash, rays or shake.
- **Muted:** saved across reload, 0 audio nodes while muted; unmuting from the HUD kept focus in
  the input.
- **Other pages:** Stick the Landing, Elemental, the arcade (Dig listed, banner loads) and
  `pages.html` load without errors. The home page logs only external Steam/Roblox images that the
  sandbox blocks.
- Screenshots were taken in the session's scratch area and are not in the repo.

### Limitations and untested

- **Not tested on real devices.** In particular:
  - iOS Safari audio unlock and the silent switch;
  - Android Chrome audio;
  - real on-screen keyboards and keyboard-open layout;
  - GPU-accelerated canvas performance, which headless software rendering only approximates
    (likely pessimistically).
- After a Diamond, the next answer's dig cuts through the diamond wall, and a failure right after
  it shows the wall at the face. That is intended, but the bounce-off on a diamond face may read
  oddly.
- The miner's raised arms (cheer, amazed) can poke slightly past the tunnel roof on short bands.
  The slumped pick can dip below the floor line.
- On very long runs the summary strip gets thin on narrow screens. The ore row below it carries
  the detail.
- With the keyboard open on a phone, the band height (vh-based) may change. The scene redraws on
  resize.

## 10. What Phase 3 builds on

- **Large prompt bank.** `prompts.js` keeps its format. The data tests
  (`shared`-collision map, reference lists) scale with it. The visuals need nothing per prompt.
- **Daily seeded run.** `startRun(PROMPTS, { rng })` already takes the shuffle RNG. Seed it from
  the date (e.g. mulberry32 of `YYYYMMDD`), and every player gets the same 7 prompts.
  `tunnelSegments(run.results)` redraws any finished run, so a shareable result or a "yesterday's
  tunnel" view can reuse the summary strip (`new Tunnel(canvas, { strip: true }).showFinished(...)`).
- **Data validation script.** The checks in `dig.test.mjs` can be lifted into a node script:
  - alias self-match;
  - unintended key collisions;
  - typo-neighbour collisions that need decoys (run `matchAnswer` for each answer against each
    other answer's one-edit variants);
  - tier distribution per prompt;
  - closed-list completeness.
