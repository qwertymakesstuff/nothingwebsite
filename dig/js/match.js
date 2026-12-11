// Answer matching for Dig: pure functions, no DOM.
//
// Rules (see HANDOFF.md):
//  1. normalize(): Unicode-decompose and drop accents, lower-case, "&" -> "and", drop apostrophes,
//     turn any other punctuation into a space, collapse spaces, drop a leading "the".
//  2. keyOf(): the normalized text with spaces removed, so "Spider-Man", "spider man" and
//     "spiderman" are one key.
//  3. An exact key match on a canonical name or alias wins. If that key belongs to two or more
//     answers ("New York" for the Giants and the Jets) the guess is ambiguous and is rejected.
//  4. Otherwise one typo (insert, delete, substitute or swap two neighbours) is forgiven, but only
//     when both the guess and the answer key have at least CONFIG.minTypoLength characters, and
//     the numbers in both are identical (digits and standalone Roman numerals), so "Fallout 5"
//     never becomes "Fallout 4" and "Henry VI" never becomes "Henry IV".
//  5. If the forgiven typo could mean two or more different answers, it is rejected as ambiguous.
//  6. A prompt's `decoys` (known wrong answers one typo from a real one, like "Titanic" next to
//     the moon Titania) are always rejected, before typo tolerance is tried.

import { CONFIG } from './config.js';

const SPECIAL = { 'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'ø': 'o', 'ł': 'l', 'đ': 'd', 'ð': 'd', 'þ': 'th', 'ı': 'i' };

export function normalize(text) {
  let s = String(text ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
  s = s.replace(/[ßæœøłđðþı]/g, ch => SPECIAL[ch]);
  s = s.replace(/&/g, ' and ').replace(/['’‘`´]/g, '');
  s = s.replace(/[^a-z0-9]+/g, ' ').trim();
  if (s.startsWith('the ')) s = s.slice(4);
  return s;
}

export function keyOf(text) {
  return normalize(text).replace(/ /g, '');
}

// Roman numerals 1-39 as standalone words (i, ii, iv, vi, ix, xiv, ...).
const ROMAN = /^(x{0,3})(ix|iv|v?i{0,3})$/;

// The numbers a normalized string contains, in order: every run of digits, plus every word that is
// a Roman numeral. Used to stop typo tolerance from changing which number someone meant.
export function numbersIn(normalized) {
  const out = [];
  for (const word of normalized.split(' ')) {
    if (!word) continue;
    if (ROMAN.test(word)) out.push(word);
    else for (const d of word.match(/\d+/g) || []) out.push(String(Number(d)));
  }
  return out;
}

// Optimal-string-alignment distance (Levenshtein plus swapping two neighbours), stopping early
// once every path is past `limit`.
export function editDistance(a, b, limit = Infinity) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let prev2 = null;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > limit) return limit + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}

// Builds the lookup for one prompt. Each answer gets a stable index; every canonical name and
// alias becomes a key pointing at the answers that use it.
export function buildIndex(prompt) {
  const byKey = new Map();
  const entries = [];
  prompt.answers.forEach((answer, i) => {
    for (const text of [answer.name, ...(answer.aliases || [])]) {
      const norm = normalize(text);
      const key = norm.replace(/ /g, '');
      if (!key) continue;
      if (!byKey.has(key)) {
        byKey.set(key, new Set());
        entries.push({ key, numbers: numbersIn(norm).join(' ') });
      }
      byKey.get(key).add(i);
    }
  });
  const decoys = new Set((prompt.decoys || []).map(keyOf).filter(Boolean));
  return { prompt, byKey, entries, decoys };
}

function result(status, index, ids, typo = false) {
  const answers = [...ids].sort((a, b) => a - b).map(i => index.prompt.answers[i]);
  if (status === 'match') return { status, answer: answers[0], typo };
  return { status, candidates: answers };
}

// Returns { status: 'empty' } | { status: 'match', answer, typo } |
//         { status: 'ambiguous', candidates } | { status: 'miss' }.
export function matchAnswer(index, guess, config = CONFIG) {
  const norm = normalize(guess);
  const key = norm.replace(/ /g, '');
  if (!key) return { status: 'empty' };

  const exact = index.byKey.get(key);
  if (exact) return result(exact.size === 1 ? 'match' : 'ambiguous', index, exact);

  if (key.length < config.minTypoLength || index.decoys.has(key)) return { status: 'miss' };
  const numbers = numbersIn(norm).join(' ');
  const near = new Set();
  for (const e of index.entries) {
    if (e.key.length < config.minTypoLength || e.numbers !== numbers) continue;
    if (editDistance(key, e.key, config.maxTypoDistance) <= config.maxTypoDistance) {
      for (const i of index.byKey.get(e.key)) near.add(i);
    }
  }
  if (near.size === 0) return { status: 'miss' };
  return result(near.size === 1 ? 'match' : 'ambiguous', index, near, true);
}
