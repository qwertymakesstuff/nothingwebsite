# Dig: handoff (after Phase 1, core dig loop)

Phase 1 built the playable loop: prompt, typed answer, rarity-tier scoring, 25-second timer,
7-prompt runs, depth, and an end-of-run summary. It has no art, animation or sound yet. Rarity comes
from hand-curated data; there is no backend. Nothing is committed yet.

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
- On a timeout, an Enter pressed more than 400 ms later goes straight to the next prompt, so a
  player typing through the deadline sees "Time's up" only briefly.
- Not tested on real phones (iOS Safari, Android Chrome); only emulated. Real on-screen
  keyboards, the Go key and keyboard-open layout should be checked by hand.
- The timer keeps running while the tab is hidden, so coming back after the deadline settles the
  prompt as a timeout.

## 7. Full-suite status

The baseline before this work was 790 tests, all passing. One test (`offline.test.mjs`) failed
only while the new files were missing from `offline-files.json`. Regenerating the manifest fixed it.
Now 811/811 pass.

## 8. What Phase 2 builds on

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
