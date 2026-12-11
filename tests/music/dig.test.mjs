import test from 'node:test';
import assert from 'node:assert/strict';

const dir = new URL('../../dig/js/', import.meta.url);
const load = f => import(new URL(f, dir));
const { CONFIG, TIERS, GAME_NAME, SLUG } = await load('config.js');
const { normalize, keyOf, numbersIn, editDistance, buildIndex, matchAnswer } = await load('match.js');
const { pointsFor, depthFor, tierRank, nichestAnswers } = await load('scoring.js');
const { startRun, submitGuess, expire, advance, canAdvance, currentPrompt, timeLeft, totalPoints, depthOf, summarize, shuffled } = await load('run.js');
const { PROMPTS } = await load('prompts.js');

const byId = id => PROMPTS.find(p => p.id === id);
const index = Object.fromEntries(PROMPTS.map(p => [p.id, buildIndex(p)]));
const match = (id, guess) => matchAnswer(index[id], guess);
const hit = (id, guess, name, typo = false) => {
  const m = match(id, guess);
  assert.equal(m.status, 'match', `${id}: ${JSON.stringify(guess)} should match ${name}, got ${m.status}`);
  assert.equal(m.answer.name, name, `${id}: ${JSON.stringify(guess)}`);
  assert.equal(m.typo, typo, `${id}: ${JSON.stringify(guess)} typo flag`);
};
const status = (id, guess) => match(id, guess).status;

// Seeded RNG so runs are repeatable.
function rng(seed = 1) {
  return () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
}

// ── Config ──────────────────────────────────────────────────────────────────────────────────
test('config: name, tiers and run rules in one place', () => {
  assert.equal(GAME_NAME, 'Dig');
  assert.equal(SLUG, 'dig');
  assert.deepEqual(TIERS.map(t => t.id), ['dirt', 'stone', 'coal', 'iron', 'gold', 'emerald', 'diamond', 'painite']);
  assert.deepEqual(TIERS.map(t => t.points), [1, 3, 8, 20, 50, 120, 300, 1000]);
  for (let i = 1; i < TIERS.length; i++) assert.ok(TIERS[i].points > TIERS[i - 1].points * 2, 'points grow steeply');
  assert.equal(CONFIG.timerSeconds, 25);
  assert.equal(CONFIG.promptsPerRun, 7);
});

// ── Data ────────────────────────────────────────────────────────────────────────────────────
test('prompt bank: 10 prompts, 25+ answers each, valid tiers, at most 2 painite', () => {
  assert.equal(PROMPTS.length, 10);
  assert.equal(new Set(PROMPTS.map(p => p.id)).size, 10);
  const tiers = new Set(TIERS.map(t => t.id));
  for (const p of PROMPTS) {
    assert.ok(p.text.length > 5);
    assert.ok(p.answers.length >= 25, `${p.id} has ${p.answers.length}`);
    for (const a of p.answers) {
      assert.ok(tiers.has(a.tier), `${p.id}/${a.name}`);
      assert.ok(Array.isArray(a.aliases));
    }
    assert.ok(p.answers.filter(a => a.tier === 'painite').length <= 2, p.id);
    const used = new Set(p.answers.map(a => a.tier));
    assert.ok(used.size >= 6, `${p.id} spreads across tiers`);
  }
});

test('prompt bank: every canonical name and alias resolves to its own answer, unless deliberately shared', () => {
  const shared = { africa: ['congo'], bone: ['earbone'], shakespeare: ['henryiv', 'henry4', 'henryvi', 'henry6'], nfl: ['newyork', 'ny', 'losangeles', 'la'] };
  for (const p of PROMPTS) {
    const seenNames = new Set();
    for (const a of p.answers) {
      assert.ok(!seenNames.has(keyOf(a.name)), `${p.id}: duplicate ${a.name}`);
      seenNames.add(keyOf(a.name));
      for (const text of [a.name, ...a.aliases]) {
        const m = match(p.id, text);
        if ((shared[p.id] || []).includes(keyOf(text))) assert.equal(m.status, 'ambiguous', `${p.id}: ${text}`);
        else assert.ok(m.status === 'match' && m.answer === a, `${p.id}: ${text} -> ${m.status}`);
      }
    }
    for (const d of p.decoys || []) assert.equal(match(p.id, d).status, 'miss', `${p.id}: decoy ${d}`);
  }
});

test('prompt bank: complete lists are complete', () => {
  const sizes = { africa: 54, 'us-capital': 50, element: 118, nfl: 32, constellation: 88, shakespeare: 39, 'best-picture': 97 };
  for (const [id, n] of Object.entries(sizes)) assert.equal(byId(id).answers.length, n, id);
  const iau = 'Andromeda Antlia Apus Aquarius Aquila Ara Aries Auriga Bootes Caelum Camelopardalis Cancer CanesVenatici CanisMajor CanisMinor Capricornus Carina Cassiopeia Centaurus Cepheus Cetus Chamaeleon Circinus Columba ComaBerenices CoronaAustralis CoronaBorealis Corvus Crater Crux Cygnus Delphinus Dorado Draco Equuleus Eridanus Fornax Gemini Grus Hercules Horologium Hydra Hydrus Indus Lacerta Leo LeoMinor Lepus Libra Lupus Lynx Lyra Mensa Microscopium Monoceros Musca Norma Octans Ophiuchus Orion Pavo Pegasus Perseus Phoenix Pictor Pisces PiscisAustrinus Puppis Pyxis Reticulum Sagitta Sagittarius Scorpius Sculptor Scutum Serpens Sextans Taurus Telescopium Triangulum TriangulumAustrale Tucana UrsaMajor UrsaMinor Vela Virgo Volans Vulpecula'.split(' ');
  assert.deepEqual(byId('constellation').answers.map(a => keyOf(a.name)).sort(), iau.map(keyOf).sort());
  const elements = 'hydrogen helium lithium beryllium boron carbon nitrogen oxygen fluorine neon sodium magnesium aluminium silicon phosphorus sulfur chlorine argon potassium calcium scandium titanium vanadium chromium manganese iron cobalt nickel copper zinc gallium germanium arsenic selenium bromine krypton rubidium strontium yttrium zirconium niobium molybdenum technetium ruthenium rhodium palladium silver cadmium indium tin antimony tellurium iodine xenon caesium barium lanthanum cerium praseodymium neodymium promethium samarium europium gadolinium terbium dysprosium holmium erbium thulium ytterbium lutetium hafnium tantalum tungsten rhenium osmium iridium platinum gold mercury thallium lead bismuth polonium astatine radon francium radium actinium thorium protactinium uranium neptunium plutonium americium curium berkelium californium einsteinium fermium mendelevium nobelium lawrencium rutherfordium dubnium seaborgium bohrium hassium meitnerium darmstadtium roentgenium copernicium nihonium flerovium moscovium livermorium tennessine oganesson'.split(' ');
  assert.equal(elements.length, 118);
  assert.deepEqual(byId('element').answers.map(a => keyOf(a.name)).sort(), elements.sort());
});

// ── Normalization ───────────────────────────────────────────────────────────────────────────
test('normalize: case, whitespace, punctuation, diacritics, leading "the", ampersand', () => {
  assert.equal(normalize('  The   Tempest '), 'tempest');
  assert.equal(normalize('THE GODFATHER'), 'godfather');
  assert.equal(normalize('Théâtre'), 'theatre');
  assert.equal(normalize('São Tomé and Príncipe'), 'sao tome and principe');
  assert.equal(normalize('Boötes'), 'bootes');
  assert.equal(normalize("Schindler's List"), 'schindlers list');
  assert.equal(normalize('Schindler’s List'), 'schindlers list');
  assert.equal(normalize('Antony & Cleopatra'), 'antony and cleopatra');
  assert.equal(normalize('Spider-Man 2!!'), 'spider man 2');
  assert.equal(normalize('Kramer vs. Kramer'), 'kramer vs kramer');
  assert.equal(normalize('Straße'), 'strasse');
  assert.equal(normalize('Other people'), 'other people', 'only a whole leading word "the" is dropped');
  assert.equal(normalize('Theatre'), 'theatre');
  assert.equal(normalize('the'), 'the');
  assert.equal(normalize(''), '');
  assert.equal(normalize(null), '');
  assert.equal(keyOf('Spider-Man'), keyOf('spider man'));
  assert.equal(keyOf('Spider-Man'), keyOf('SPIDERMAN'));
});

test('numbersIn: digits and standalone Roman numerals', () => {
  assert.deepEqual(numbersIn(normalize('Final Fantasy VII')), ['vii']);
  assert.deepEqual(numbersIn(normalize('Henry IV, Part 1')), ['iv', '1']);
  assert.deepEqual(numbersIn(normalize('San Francisco 49ers')), ['49']);
  assert.deepEqual(numbersIn(normalize('FIFA 07')), ['7']);
  assert.deepEqual(numbersIn(normalize('Civilization')), []);
  assert.deepEqual(numbersIn(normalize('Mix Civic')), []);
});

test('editDistance: insert, delete, substitute, adjacent swap', () => {
  assert.equal(editDistance('ganymede', 'ganymede'), 0);
  assert.equal(editDistance('ganymede', 'ganymde'), 1);
  assert.equal(editDistance('ganymede', 'ganymedee'), 1);
  assert.equal(editDistance('ganymede', 'ganymeda'), 1);
  assert.equal(editDistance('ganymede', 'ganymeed'), 1);
  assert.equal(editDistance('ganymede', 'gnaymeed'), 2);
  assert.equal(editDistance('abc', 'xyzabc', 1), 2, 'stops early past the limit');
});

// ── Matching ────────────────────────────────────────────────────────────────────────────────
test('match: canonical names in any case, spacing or punctuation', () => {
  hit('best-picture', 'the silence of the lambs', 'The Silence of the Lambs');
  hit('best-picture', 'SILENCE OF THE LAMBS', 'The Silence of the Lambs');
  hit('best-picture', 'schindlers list', "Schindler's List");
  hit('best-picture', 'oliver', 'Oliver!');
  hit('shakespeare', 'Antony & Cleopatra', 'Antony and Cleopatra');
  hit('africa', 'sao tome and principe', 'São Tomé and Príncipe');
  hit('constellation', 'Bootes', 'Boötes');
  hit('game-number', 'halflife 2', 'Half-Life 2');
  hit('game-number', 'Half Life 2', 'Half-Life 2');
});

test('match: aliases (abbreviations, alternate spellings, official alternatives)', () => {
  hit('game-number', 'GTA 5', 'Grand Theft Auto V');
  hit('game-number', 'gtav', 'Grand Theft Auto V');
  hit('game-number', 'FF7', 'Final Fantasy VII');
  hit('game-number', 'Civ 6', "Sid Meier's Civilization VI");
  hit('africa', "Côte d'Ivoire", 'Ivory Coast');
  hit('africa', 'cote divoire', 'Ivory Coast');
  hit('africa', 'DRC', 'Democratic Republic of the Congo');
  hit('element', 'Aluminum', 'Aluminium');
  hit('element', 'sulphur', 'Sulfur');
  hit('bone', 'kneecap', 'Patella');
  hit('bone', 'shin bone', 'Tibia');
  hit('nfl', 'Niners', 'San Francisco 49ers');
  hit('nfl', 'bucs', 'Tampa Bay Buccaneers');
  hit('nfl', 'NY Jets', 'New York Jets');
  hit('constellation', 'Scorpio', 'Scorpius');
  hit('moon', 'luna', 'The Moon');
  hit('best-picture', 'Twelve Years a Slave', '12 Years a Slave');
  hit('best-picture', 'Kramer versus Kramer', 'Kramer vs. Kramer');
  hit('us-capital', 'St Paul', 'Saint Paul');
});

test('match: one typo forgiven on answers of 6+ characters, flagged as a typo', () => {
  hit('moon', 'Ganymeed', 'Ganymede', true);          // swap
  hit('moon', 'Ganymde', 'Ganymede', true);           // missing letter
  hit('element', 'Molybdenun', 'Molybdenum', true);   // wrong letter
  hit('element', 'Nickle', 'Nickel', true);           // swap
  hit('us-capital', 'Tallahasee', 'Tallahassee', true);
  hit('africa', 'Mozambiqe', 'Mozambique', true);
  hit('shakespeare', 'Coriolanuss', 'Coriolanus', true);
  hit('game-number', 'Borderland 2', 'Borderlands 2', true);
  hit('constellation', 'Cassiopia', 'Cassiopeia', true);
});

test('match: short answers (under 6 characters) must be exact', () => {
  hit('moon', 'Io', 'Io');
  assert.equal(status('moon', 'Ioo'), 'miss');
  assert.equal(status('moon', 'Titen'), 'miss');      // Titan, 5 letters
  assert.equal(status('africa', 'Lybia'), 'miss');    // Libya, 5 letters
  assert.equal(status('africa', 'Chda'), 'miss');
  assert.equal(status('element', 'Zinx'), 'miss');
  assert.equal(status('constellation', 'Lepos'), 'miss');
  assert.equal(status('moon', 'Titans'), 'miss', 'a 6-letter guess can\'t typo onto a 5-letter answer');
});

test('match: two typos are too many', () => {
  assert.equal(status('moon', 'Gnaymeed'), 'miss');
  assert.equal(status('element', 'Molibdenun'), 'miss');
  assert.equal(status('us-capital', 'Talahasee'), 'miss');
});

test('match: typo tolerance never changes a number', () => {
  assert.equal(status('game-number', 'Fallout 5'), 'miss');
  assert.equal(status('game-number', 'Halo 7'), 'miss');
  assert.equal(status('game-number', 'Portal 3'), 'miss');
  assert.equal(status('game-number', 'FIFA 24'), 'miss');
  assert.equal(status('game-number', 'Left 4 Dead'), 'miss', 'Left 4 Dead (no 2) does not end in a number');
  assert.equal(status('game-number', 'Final Fantasy XVII'), 'miss');
  assert.equal(status('shakespeare', 'Henry VI Part 4'), 'miss');
  assert.equal(status('shakespeare', 'Henry VI part 1'), 'match');
  assert.notEqual(match('shakespeare', 'Henry IV part 1').answer.name, 'Henry VI, Part 1');
  assert.equal(status('shakespeare', 'Edward II'), 'miss', 'Marlowe, not Shakespeare');
  assert.equal(status('best-picture', 'Gladiator II'), 'miss');
  assert.equal(status('best-picture', 'The Godfather Part III'), 'miss');
  assert.equal(status('best-picture', '13 Years a Slave'), 'miss');
  assert.equal(status('nfl', '48ers'), 'miss');
});

test('match: ambiguous guesses are rejected, exact or by typo', () => {
  const ny = match('nfl', 'New York');
  assert.equal(ny.status, 'ambiguous');
  assert.deepEqual(ny.candidates.map(a => a.name), ['New York Giants', 'New York Jets']);
  assert.equal(status('nfl', 'LA'), 'ambiguous');
  assert.equal(status('nfl', 'los angeles'), 'ambiguous');
  assert.equal(status('africa', 'Congo'), 'ambiguous');
  assert.equal(status('bone', 'ear bone'), 'ambiguous');
  assert.equal(status('shakespeare', 'Henry IV'), 'ambiguous');
  assert.equal(status('shakespeare', 'Henry VI'), 'ambiguous');
  // One typo away from two answers at once:
  assert.equal(status('africa', 'Bambia'), 'ambiguous');      // Gambia / Zambia
  assert.equal(status('element', 'Carium'), 'ambiguous');     // Cerium / Curium
  // ...but an exact key wins over a typo neighbour:
  hit('africa', 'Gambia', 'Gambia');
  hit('africa', 'Zambia', 'Zambia');
  hit('element', 'Terbium', 'Terbium');
  hit('element', 'Erbium', 'Erbium');
});

test('match: wrong answers, near-miss gibberish and decoys are rejected', () => {
  for (const [id, guess] of [
    ['game-number', 'Minecraft'], ['game-number', 'The Witcher 3'], ['game-number', 'asdfgh 2'],
    ['game-number', 'Halo 3 asdf'], ['africa', 'Brazil'], ['africa', 'Zaire'], ['africa', 'Iberia'],
    ['us-capital', 'Kansas City'], ['us-capital', 'Portland'], ['us-capital', 'Bostonn Mass'],
    ['element', 'Adamantium'], ['element', 'Steel'], ['element', 'Kryptonite'], ['element', 'Hydrogenn gas'],
    ['moon', 'Titanic'], ['moon', 'Europe'], ['moon', 'Pluto'], ['moon', 'Sun'],
    ['bone', 'Spine bone'], ['bone', 'Cartilage'], ['nfl', 'Oakland Raiders'], ['nfl', 'Pacers'], ['nfl', 'Redskins'],
    ['shakespeare', 'Hamnet'], ['shakespeare', 'Doctor Faustus'], ['constellation', 'Big Dipper'],
    ['constellation', 'Pleiades'], ['best-picture', 'La La Land'], ['best-picture', 'Avatar'], ['best-picture', 'Hamnet'],
    ['moon', 'zzzzzz'], ['moon', 'qwertyuiop'], ['element', 'xxxxxxxxx'], ['africa', 'aaaaaaa'],
    ['nfl', '!!!???'], ['moon', 'Gamymeed'], ['element', 'Ox'], ['element', 'gol'],
  ]) {
    const s = status(id, guess);
    assert.ok(s === 'miss' || s === 'empty', `${id}: ${guess} -> ${s}`);
  }
  assert.equal(status('moon', '   '), 'empty');
  assert.equal(status('moon', '...'), 'empty');
});

// ── Scoring ─────────────────────────────────────────────────────────────────────────────────
test('scoring: tier points, ranks and depth', () => {
  assert.equal(pointsFor('dirt'), 1);
  assert.equal(pointsFor('iron'), 20);
  assert.equal(pointsFor('painite'), 1000);
  assert.throws(() => pointsFor('bronze'));
  assert.equal(tierRank('dirt'), 0);
  assert.equal(tierRank('painite'), 7);
  assert.equal(depthFor(0), 0);
  assert.equal(depthFor(373), 373);
  assert.equal(depthFor(10, { ...CONFIG, metresPerPoint: 2.5 }), 25);
});

test('scoring: nichest answers, most niche first, excluding the one given', () => {
  const moon = byId('moon');
  const top = nichestAnswers(moon, 3);
  assert.deepEqual(top.map(a => a.name), ['Hippocamp', 'Aegaeon', 'Hiʻiaka']);
  const hippo = moon.answers.find(a => a.name === 'Hippocamp');
  assert.deepEqual(nichestAnswers(moon, 2, hippo).map(a => a.name), ['Aegaeon', 'Hiʻiaka']);
  for (const p of PROMPTS) {
    const ranks = nichestAnswers(p, 5).map(a => tierRank(a.tier));
    assert.deepEqual(ranks, [...ranks].sort((a, b) => b - a), p.id);
  }
});

// ── Runs ────────────────────────────────────────────────────────────────────────────────────
test('run: 7 distinct random prompts, 25-second deadline', () => {
  const run = startRun(PROMPTS, { now: 1000, rng: rng(3) });
  assert.equal(run.promptIds.length, 7);
  assert.equal(new Set(run.promptIds).size, 7);
  assert.equal(run.phase, 'asking');
  assert.equal(run.deadline, 26000);
  assert.equal(timeLeft(run, 1000), 25000);
  assert.equal(timeLeft(run, 30000), 0);
  const other = startRun(PROMPTS, { now: 0, rng: rng(99) });
  assert.notDeepEqual(other.promptIds, run.promptIds);
  assert.deepEqual(shuffled([1, 2, 3, 4], rng(5)).sort(), [1, 2, 3, 4]);
});

test('run: correct answer scores its tier, wrong answer caves in, empty guess is ignored', () => {
  let run = startRun(PROMPTS, { now: 0, rng: rng(1) });
  const prompt = currentPrompt(run, PROMPTS);
  const gold = prompt.answers.find(a => a.tier === 'gold');
  assert.equal(submitGuess(run, PROMPTS, '   ', 100), run, 'empty guess keeps the attempt');
  run = submitGuess(run, PROMPTS, gold.name, 5000);
  assert.equal(run.phase, 'result');
  assert.equal(run.results[0].status, 'match');
  assert.equal(run.results[0].points, 50);
  assert.equal(submitGuess(run, PROMPTS, gold.name, 5100), run, 'one attempt per prompt');
  assert.equal(totalPoints(run), 50);
  assert.equal(depthOf(run), 50);

  assert.equal(canAdvance(run, 5100), false, 'Enter is ignored briefly after an answer');
  assert.equal(canAdvance(run, 5400), true);
  run = advance(run, 6000);
  assert.equal(run.phase, 'asking');
  assert.equal(run.deadline, 31000, 'the next prompt gets a fresh 25 seconds');
  run = submitGuess(run, PROMPTS, 'qwertyuiop', 7000);
  assert.equal(run.results[1].status, 'miss');
  assert.equal(run.results[1].points, 0);
  assert.equal(totalPoints(run), 50);
});

test('run: timeouts score 0 and advance; late submissions count as timeouts', () => {
  let run = startRun(PROMPTS, { now: 0, rng: rng(2) });
  assert.equal(expire(run, 24999), run);
  run = expire(run, 25000);
  assert.equal(run.phase, 'result');
  assert.equal(run.results[0].status, 'timeout');
  assert.equal(run.results[0].points, 0);
  run = advance(run, 26000);
  const answer = currentPrompt(run, PROMPTS).answers[0];
  run = submitGuess(run, PROMPTS, answer.name, 26000 + 25000);
  assert.equal(run.results[1].status, 'timeout', 'a guess at the deadline is too late');
  assert.equal(totalPoints(run), 0);
});

test('run: a full 7-prompt run, scoring and summary', () => {
  let run = startRun(PROMPTS, { now: 0, rng: rng(7) });
  let now = 0;
  const plan = ['diamond', 'miss', 'timeout', 'dirt', 'empty-then-timeout', 'iron', 'typo'];
  let expected = 0;
  for (const step of plan) {
    const prompt = currentPrompt(run, PROMPTS);
    now += 3000;
    if (step === 'timeout') run = expire(run, run.deadline);
    else if (step === 'miss') run = submitGuess(run, PROMPTS, 'zzzzzzzz', now);
    else if (step === 'empty-then-timeout') run = submitGuess(run, PROMPTS, '', now);
    else if (step === 'typo') {
      const a = prompt.answers.find(x => x.name.length >= 8 && !/[0-9]/.test(x.name) && !/\b[ivx]+\b/i.test(x.name));
      run = submitGuess(run, PROMPTS, a.name.slice(0, -1), now);
      assert.equal(run.results.at(-1).typo, true);
      expected += pointsFor(a.tier);
    } else {
      const a = prompt.answers.find(x => x.tier === step) || prompt.answers[0];
      run = submitGuess(run, PROMPTS, a.name, now);
      expected += pointsFor(a.tier);
    }
    if (step === 'empty-then-timeout') {
      // an empty submission is ignored, so the prompt is still open until it times out
      assert.equal(run.phase, 'asking');
      run = expire(run, run.deadline);
    }
    now = Math.max(now, run.resultAt) + 1000;
    run = advance(run, now);
  }
  assert.equal(run.phase, 'done');
  assert.equal(run.results.length, 7);
  assert.equal(currentPrompt(run, PROMPTS), null);
  assert.equal(totalPoints(run), expected);
  assert.equal(advance(run, now + 1000), run);
  const rows = summarize(run, PROMPTS);
  assert.equal(rows.length, 7);
  rows.forEach((row, i) => {
    assert.equal(row.prompt.id, run.promptIds[i]);
    assert.equal(row.result, run.results[i]);
    assert.equal(row.nichest.length, CONFIG.summaryBestCount);
    assert.ok(!row.nichest.includes(row.result.answer));
  });
});

// ── Phase 2: presentation config, effects, timeout guard, sound ─────────────────────────────
const { OUTCOMES, ROCK_ZONES, FX_TIMING, MUTE_KEY } = await load('config.js');
const { effectFor, effectKey, advanceFor, zoneAt, mix, tunnelSegments, TUNNEL_START } = await load('fx.js');
const { ORE_SHAPES } = await load('art.js');
const { createSound, loadMuted } = await load('sound.js');
const { advanceGuardFor } = await load('run.js');

const RESULTS = [
  ...TIERS.map(t => ({ status: 'match', tier: t.id, points: t.points })),
  { status: 'miss', tier: null, points: 0 },
  { status: 'ambiguous', tier: null, points: 0 },
  { status: 'timeout', tier: null, points: 0 },
];

test('config: every tier has visual and sound parameters, escalating with rarity', () => {
  const shapes = new Set();
  for (const t of TIERS) {
    assert.ok(ORE_SHAPES.includes(t.fx.shape), `${t.id} shape`);
    shapes.add(t.fx.shape);
    for (const k of ['sparkles', 'glow', 'chips', 'advance', 'ores']) assert.equal(typeof t.fx[k], 'number', `${t.id}.fx.${k}`);
    assert.ok(t.fx.advance > 0 && t.fx.ores > 0);
    assert.ok(t.sfx.root > 0 && t.sfx.notes.length > 0 && ['sine', 'triangle', 'square', 'sawtooth'].includes(t.sfx.wave), t.id);
    assert.match(t.color, /^#[0-9a-f]{6}$/);
  }
  assert.equal(shapes.size, TIERS.length, 'every tier has its own shape (readable without colour)');
  for (let i = 1; i < TIERS.length; i++) {
    assert.ok(TIERS[i].fx.sparkles >= TIERS[i - 1].fx.sparkles, 'sparkles never drop as tiers rise');
    assert.ok(TIERS[i].fx.glow >= TIERS[i - 1].fx.glow);
    assert.ok(TIERS[i].fx.advance > TIERS[i - 1].fx.advance, 'the tunnel advances by tier rank');
  }
  const ladder = TIERS.filter(t => t.id !== 'painite');
  for (let i = 1; i < ladder.length; i++) {
    assert.ok(ladder[i].sfx.root > ladder[i - 1].sfx.root, 'reveal pitch rises with the tier');
    assert.ok(ladder[i].sfx.notes.length >= ladder[i - 1].sfx.notes.length, 'and gets brighter');
    assert.ok(ladder[i].sfx.shimmer >= ladder[i - 1].sfx.shimmer);
  }
  assert.deepEqual(TIERS.map(t => t.fx.celebrate), [null, null, null, null, null, null, 'diamond', 'painite']);
  assert.ok(FX_TIMING.celebrateMs.painite > FX_TIMING.celebrateMs.diamond, 'painite outlasts diamond');
  assert.deepEqual(Object.keys(OUTCOMES).sort(), ['ambiguous', 'miss', 'timeout']);
  for (const o of Object.values(OUTCOMES)) { assert.ok(o.name && o.color && o.fx); assert.equal(o.fx.advance, 0); }
  assert.ok(FX_TIMING.impactMs < FX_TIMING.revealMs && FX_TIMING.revealMs < CONFIG.advanceGuardMs, 'the reveal shows before Enter can skip it');
  assert.ok(CONFIG.timeoutGuardMs >= 1200);
  assert.equal(CONFIG.urgentSeconds, 5);
  assert.equal(MUTE_KEY, 'dig.muted');
});

test('config: rules are unchanged by Phase 2', () => {
  assert.deepEqual(TIERS.map(t => t.points), [1, 3, 8, 20, 50, 120, 300, 1000]);
  assert.equal(CONFIG.timerSeconds, 25);
  assert.equal(CONFIG.promptsPerRun, 7);
  assert.equal(CONFIG.minTypoLength, 6);
  assert.equal(CONFIG.maxTypoDistance, 1);
});

test('effects: every result type maps to one distinct effect', () => {
  const keys = RESULTS.map(effectKey);
  assert.equal(new Set(keys).size, 11);
  for (const r of RESULTS) {
    const e = effectFor(r);
    assert.ok(e.name && e.color && e.fx && e.durationMs > FX_TIMING.revealMs, e.key);
    assert.equal(e.points, r.points);
  }
  assert.equal(effectFor(RESULTS[6]).durationMs, FX_TIMING.revealMs + FX_TIMING.celebrateMs.diamond);
  assert.equal(advanceFor({ status: 'miss' }), 0);
  assert.equal(advanceFor({ status: 'timeout' }), 0);
  assert.equal(advanceFor({ status: 'ambiguous' }), 0);
  assert.equal(advanceFor({ status: 'match', tier: 'painite' }), TIERS.find(t => t.id === 'painite').fx.advance);
  assert.throws(() => effectFor({ status: 'bogus' }));
});

test('rock zones: sorted, darker and denser along the tunnel, blended at boundaries', () => {
  for (let i = 1; i < ROCK_ZONES.length; i++) {
    assert.ok(ROCK_ZONES[i].from > ROCK_ZONES[i - 1].from);
    assert.ok(ROCK_ZONES[i].dark > ROCK_ZONES[i - 1].dark);
    assert.ok(ROCK_ZONES[i].pebbles > ROCK_ZONES[i - 1].pebbles);
  }
  assert.equal(zoneAt(0).name, ROCK_ZONES[0].name);
  assert.equal(zoneAt(1000).name, ROCK_ZONES[ROCK_ZONES.length - 1].name);
  const b = ROCK_ZONES[2].from;
  assert.equal(zoneAt(b - 0.5).base, mix(ROCK_ZONES[1].base, ROCK_ZONES[2].base, 0.75));
  assert.ok(zoneAt(b - 1).dark > ROCK_ZONES[1].dark && zoneAt(b - 1).dark < ROCK_ZONES[2].dark);
  assert.equal(mix('#000000', '#ffffff', 0.5), '#808080');
});

test('tunnel segments: failures dig nothing, tiers dig by rank, segments are contiguous', () => {
  const results = [
    { status: 'match', tier: 'dirt', points: 1 }, { status: 'miss', points: 0 }, { status: 'match', tier: 'diamond', points: 50 },
    { status: 'timeout', points: 0 }, { status: 'ambiguous', points: 0 }, { status: 'match', tier: 'painite', points: 100 },
  ];
  const segs = tunnelSegments(results);
  assert.equal(segs.length, results.length);
  assert.equal(segs[0].x0, TUNNEL_START);
  for (let i = 1; i < segs.length; i++) assert.equal(segs[i].x0, segs[i - 1].x1);
  for (const [i, s] of segs.entries()) {
    assert.equal(s.index, i);
    assert.ok(Math.abs(s.x1 - s.x0 - advanceFor(results[i])) < 1e-9);
  }
  assert.deepEqual(segs.map(s => s.key), ['dirt', 'miss', 'diamond', 'timeout', 'ambiguous', 'painite']);
  // the longest possible run still ends inside the deepest zone's reach, so it always gets darker
  const allPainite = tunnelSegments(Array(CONFIG.promptsPerRun).fill({ status: 'match', tier: 'painite', points: 100 }));
  assert.ok(allPainite.at(-1).x1 > ROCK_ZONES.at(-1).from);
});

test('run: after a timeout, Enter is ignored for timeoutGuardMs; other results keep the short guard', () => {
  let run = startRun(PROMPTS, { now: 0, rng: rng(4) });
  run = expire(run, 25000);
  assert.equal(advanceGuardFor(run), 1200);
  for (const t of [25000, 25400, 26000, 26199]) assert.equal(canAdvance(run, t), false, `at +${t - 25000} ms`);
  assert.equal(canAdvance(run, 26200), true);
  run = advance(run, 26200);
  run = submitGuess(run, PROMPTS, 'zzzzzzzz', 27000);
  assert.equal(advanceGuardFor(run), CONFIG.advanceGuardMs);
  assert.equal(canAdvance(run, 27400), true);
  // a late submission is a timeout too, and gets the long guard
  run = advance(run, 27400);
  run = submitGuess(run, PROMPTS, 'anything', 27400 + 25000);
  assert.equal(canAdvance(run, 27400 + 25000 + 1000), false);
});

// A minimal stand-in for the WebAudio API (same idea as Stick the Landing's tests).
function fakeAudio() {
  const made = { contexts: 0, sources: [], oscFreqs: [] };
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} });
  const node = extra => ({ connect() {}, disconnect() {}, ...extra });
  class Ctx {
    constructor() { made.contexts++; this.state = 'running'; this.currentTime = 0; this.sampleRate = 8000; this.destination = node(); }
    createGain() { return node({ gain: param() }); }
    createBiquadFilter() { return node({ frequency: param(), Q: param(), type: '' }); }
    createBuffer(c, len) { return { getChannelData: () => new Float32Array(len) }; }
    source(extra) { return node({ ...extra, start() {}, stop() { made.sources.push(this); } }); }
    createOscillator() { const f = param(); const o = this.source({ frequency: { ...f, setValueAtTime: v => made.oscFreqs.push(v) }, type: '' }); return o; }
    createBufferSource() { return this.source({ buffer: null }); }
    resume() { this.state = 'running'; } suspend() { this.state = 'suspended'; }
  }
  const endAll = () => { for (const s of made.sources.splice(0)) s.onended?.(); };
  return { Ctx, made, endAll };
}
function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m };
}

test('sound: silent until a gesture unlocks it, every result type plays, nodes are released', () => {
  const { Ctx, made, endAll } = fakeAudio();
  const s = createSound({ AudioContextClass: Ctx, storage: memStorage() });
  assert.equal(s.playResult(RESULTS[0]), false, 'nothing before unlock');
  assert.equal(s.play('tick', 3), false);
  assert.equal(made.contexts, 0, 'no AudioContext before the first gesture');
  assert.equal(s.unlock(), true);
  s.unlock();
  assert.equal(made.contexts, 1, 'one context only');
  const counts = [], freqs = [];
  for (const r of RESULTS) {
    const before = s.stats().made;
    made.oscFreqs.length = 0;
    assert.equal(s.playResult(r), true, effectKey(r));
    counts.push(s.stats().made - before);
    freqs.push(made.oscFreqs.slice());
  }
  for (const n of ['strike', 'diamond', 'painite', 'caveIn', 'ambiguous', 'timeout', 'tick']) assert.equal(s.play(n), true, n);
  assert.equal(s.play('nope'), false);
  // dirt to diamond: rarer tiers make more sound
  for (let i = 1; i < 7; i++) assert.ok(counts[i] >= counts[i - 1], `tier ${i}`);
  // painite has a sound of its own: only it plays the low drone; diamond's fanfare is its own too
  freqs.forEach((f, i) => assert.equal(f.includes(73.4), i === 7, `drone only for painite (${effectKey(RESULTS[i])})`));
  assert.ok(counts[6] > counts[5] + 8, 'diamond adds a fanfare on top of its reveal');
  // every result type sounds different (its set of oscillator pitches)
  const sigs = freqs.map((f, i) => i === 10 ? f.join() : f.filter(x => x !== 1900 && x !== 140).sort().join());
  assert.equal(new Set(sigs).size, 11);
  endAll();
  assert.equal(s.stats().live, 0, 'every node ended and was released');
});

test('sound: mute is saved, survives a reload, and blocks the context and every sound', () => {
  const storage = memStorage();
  const { Ctx, made } = fakeAudio();
  const s = createSound({ AudioContextClass: Ctx, storage });
  assert.equal(s.isMuted(), false);
  s.setMuted(true);
  assert.equal(storage.getItem('dig.muted'), '1');
  assert.equal(s.unlock(), false, 'muted: no context is created');
  assert.equal(made.contexts, 0);
  const reloaded = createSound({ AudioContextClass: Ctx, storage });
  assert.equal(reloaded.isMuted(), true, 'mute persists');
  assert.equal(reloaded.playResult(RESULTS[6]), false);
  reloaded.setMuted(false);
  assert.equal(storage.getItem('dig.muted'), '0');
  assert.equal(reloaded.unlock(), true);
  assert.equal(reloaded.playResult(RESULTS[6]), true);
  reloaded.setMuted(true);
  assert.equal(reloaded.playResult(RESULTS[6]), false, 'muting after unlock silences it');
  assert.equal(loadMuted({ getItem() { throw new Error('blocked'); } }), false, 'unreadable storage falls back to sound on');
  assert.equal(createSound({ AudioContextClass: undefined, storage: memStorage() }).unlock(), false, 'no WebAudio: silent no-op');
});
