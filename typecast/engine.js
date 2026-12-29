// Rules, scoring and move finding. No page code in here.
const SIZE = 15, CENTRE = 112, RACK = 7;
const POINTS = { A:1,B:3,C:3,D:2,E:1,F:4,G:2,H:4,I:1,J:8,K:5,L:1,M:3,N:1,O:1,P:3,Q:10,R:1,S:1,T:1,U:1,V:4,W:4,X:8,Y:4,Z:10,'?':0 };
const COUNTS = { A:9,B:2,C:2,D:4,E:12,F:2,G:3,H:2,I:9,J:1,K:1,L:4,M:2,N:6,O:8,P:2,Q:1,R:6,S:4,T:6,U:4,V:2,W:2,X:1,Y:2,Z:1,'?':2 };
// T = triple word, D = double word, t = triple letter, d = double letter
const PREMIUM = ('T..d...T...d..T' + '.D...t...t...D.' + '..D...d.d...D..' + 'd..D...d...D..d' + '....D.....D....' +
  '.t...t...t...t.' + '..d...d.d...d..' + 'T..d...D...d..T' + '..d...d.d...d..' + '.t...t...t...t.' + '....D.....D....' +
  'd..D...d...D..d' + '..D...d.d...D..' + '.D...t...t...D.' + 'T..d...T...d..T').split('');
const WORD_X = { T: 3, D: 2 }, LETTER_X = { t: 3, d: 2 };

const maskOf = w => { let m = 0; for (let i = 0; i < w.length; i++) m |= 1 << (w.charCodeAt(i) - 65); return m; };
const bits = n => { let c = 0; while (n) { n &= n - 1; c++; } return c; };

// Turn a theme's base list into a full lexicon with regular endings.
// Only words in the verbs set get -ED and -ING, so nobody plays TEAED.
function buildLexicon(theme, dict, verbs) {
  const out = new Set();
  for (const raw of theme.words.split(/\s+/)) {
    const w = raw.toUpperCase();
    out.add(w);
    const forms = [], stem = w.slice(0, -1);
    if (/(S|X|Z|CH|SH)$/.test(w)) forms.push(w + 'ES'); else forms.push(w + 'S');
    if (/[^AEIOU]Y$/.test(w)) forms.push(stem + 'IES', stem + 'IED', w + 'ING');
    else if (/E$/.test(w)) forms.push(w + 'D', stem + 'ING');
    else if (/(^|[^AEIOU])[AEIOU][^AEIOUWXY]$/.test(w)) forms.push(w + w.at(-1) + 'ED', w + w.at(-1) + 'ING');
    else forms.push(w + 'ED', w + 'ING');
    if (w.length > 2) for (const f of forms) if ((verbs.has(w) || !/(D|ING)$/.test(f.slice(w.length - 1)) || f === w + 'S') && f.length <= SIZE && dict.has(f)) out.add(f);
  }
  return [...out].filter(w => w.length >= 2 && w.length <= SIZE).sort();
}
const indexWords = words => ({ words, masks: Int32Array.from(words, maskOf) });

function newBag(random = Math.random) {
  const bag = Object.entries(COUNTS).flatMap(([l, n]) => Array(n).fill(l));
  for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
  return bag;
}

// Walk outward from a square along one direction and return the run of tiles through it.
function runThrough(at, i, step) {
  const same = (a, b) => step === SIZE || Math.floor(a / SIZE) === Math.floor(b / SIZE);
  let s = i, e = i;
  while (s - step >= 0 && same(s, s - step) && at(s - step)) s -= step;
  while (e + step < 225 && same(e, e + step) && at(e + step)) e += step;
  const run = [];
  for (let k = s; k <= e; k += step) run.push(k);
  return run;
}

// cells: [{i, l, b}]. Returns {error} or {score, words:[{w, score}], bingo}.
function judge(board, cells, dict) {
  if (!cells.length) return { error: 'Place some tiles first' };
  const put = new Map(cells.map(c => [c.i, c])), at = i => put.get(i) || board[i];
  const empty = !board.some(Boolean);
  const rows = new Set(cells.map(c => Math.floor(c.i / SIZE))), cols = new Set(cells.map(c => c.i % SIZE));
  if (rows.size > 1 && cols.size > 1) return { error: 'Tiles must sit in one line' };
  if (empty && !put.has(CENTRE)) return { error: 'The first word must cover the star' };
  let step = rows.size === 1 ? 1 : SIZE;
  if (cells.length === 1 && runThrough(at, cells[0].i, 1).length < 2) step = SIZE;
  const main = runThrough(at, cells[0].i, step);
  if (!cells.every(c => main.includes(c.i))) return { error: 'No gaps allowed in a word' };
  if (main.length < 2) return { error: empty ? 'The first word needs two letters or more' : 'Join onto a word already on the board' };
  const runs = [main, ...cells.map(c => runThrough(at, c.i, step === 1 ? SIZE : 1)).filter(r => r.length > 1)];
  if (!empty && runs.length === 1 && main.length === cells.length) return { error: 'Join onto a word already on the board' };
  const words = runs.map(run => {
    let sum = 0, times = 1;
    for (const i of run) {
      const c = at(i), v = c.b ? 0 : POINTS[c.l], p = put.has(i) ? PREMIUM[i] : '';
      sum += v * (LETTER_X[p] || 1); times *= WORD_X[p] || 1;
    }
    return { w: run.map(i => at(i).l).join(''), score: sum * times };
  });
  const bad = words.filter(x => !dict.has(x.w)).map(x => x.w);
  const bingo = cells.length === RACK;
  const score = words.reduce((a, x) => a + x.score, 0) + (bingo ? 50 : 0);
  return bad.length ? { error: `${bad.join(' and ')} ${bad.length > 1 ? 'are' : 'is'} not in the dictionary`, bad } : { score, words, bingo };
}

// Every legal placement of any word in lex. Side words only need to be in dict.
function findMoves(board, rack, lex, dict) {
  const moves = [], first = !board.some(Boolean);
  const have = new Int8Array(26); let blanks = 0, rackMask = 0;
  for (const l of rack) if (l === '?') blanks++; else { have[l.charCodeAt(0) - 65]++; rackMask |= 1 << (l.charCodeAt(0) - 65); }
  const at = i => board[i], left = new Int8Array(26);
  for (const dir of [0, 1]) {
    const cross = dir ? 1 : SIZE;
    // For each empty square: which letters fit the side word, and what that side word is worth.
    const fit = new Int32Array(225).fill(-1), side = new Int16Array(225).fill(-1);
    for (let i = 0; i < 225; i++) {
      if (board[i]) continue;
      const run = runThrough(at, i, cross);
      if (run.length < 2) continue;
      side[i] = run.reduce((a, k) => a + (k === i || board[k].b ? 0 : POINTS[board[k].l]), 0);
      const text = run.map(k => k === i ? '_' : board[k].l).join('');
      let m = 0;
      for (let c = 0; c < 26; c++) if (dict.has(text.replace('_', String.fromCharCode(65 + c)))) m |= 1 << c;
      fit[i] = m;
    }
    for (let line = 0; line < SIZE; line++) {
      const cell = p => dir ? p * SIZE + line : line * SIZE + p;
      const row = [], idx = []; let lineMask = 0, live = false;
      for (let p = 0; p < SIZE; p++) {
        const i = cell(p); idx.push(i); row.push(board[i] ? board[i].l.charCodeAt(0) - 65 : -1);
        if (board[i]) { lineMask |= 1 << row[p]; live = true; } else if (side[i] >= 0 || (first && i === CENTRE)) live = true;
      }
      if (!live) continue;
      const ok = rackMask | lineMask;
      for (let n = 0; n < lex.words.length; n++) {
        const missing = lex.masks[n] & ~ok;
        if (missing && (!blanks || bits(missing) > blanks)) continue;
        const w = lex.words[n], len = w.length;
        next: for (let s = 0; s + len <= SIZE; s++) {
          if ((s && row[s - 1] >= 0) || (s + len < SIZE && row[s + len] >= 0)) continue;
          left.set(have);
          let spare = blanks, touch = false, used = 0;
          for (let k = 0; k < len; k++) {
            const c = w.charCodeAt(k) - 65, i = idx[s + k];
            if (row[s + k] >= 0) { if (row[s + k] !== c) continue next; touch = true; continue; }
            if (!(fit[i] & (1 << c))) continue next;
            if (left[c]) left[c]--; else if (spare) spare--; else continue next;
            if (side[i] >= 0 || (first && i === CENTRE)) touch = true;
            used++;
          }
          if (!used || !touch) continue;
          // Second pass: build the cells and the score.
          left.set(have);
          const cells = []; let sum = 0, times = 1, extra = 0;
          for (let k = 0; k < len; k++) {
            const c = w.charCodeAt(k) - 65, i = idx[s + k];
            if (row[s + k] >= 0) { sum += board[i].b ? 0 : POINTS[w[k]]; continue; }
            const b = !left[c]; if (!b) left[c]--;
            const v = (b ? 0 : POINTS[w[k]]) * (LETTER_X[PREMIUM[i]] || 1), x = WORD_X[PREMIUM[i]] || 1;
            sum += v; times *= x;
            if (side[i] >= 0) extra += (side[i] + v) * x;
            cells.push({ i, l: w[k], b });
          }
          moves.push({ word: w, cells, score: sum * times + extra + (used === RACK ? 50 : 0) });
        }
      }
    }
  }
  return moves;
}

// How good are the tiles a computer player keeps? Small nudges only.
function keepValue(rack, cells) {
  const rest = [...rack];
  for (const c of cells) rest.splice(rest.indexOf(c.b ? '?' : c.l), 1);
  let v = 0; const seen = {};
  for (const l of rest) { v += l === '?' ? 18 : l === 'S' ? 4 : l === 'Q' ? -6 : /[VWJXZ]/.test(l) ? -2 : 0; if (seen[l]) v -= 2; seen[l] = 1; }
  const vowels = rest.filter(l => /[AEIOU]/.test(l)).length;
  return v - 1.5 * Math.abs(vowels - rest.length * 0.42);
}

// Pick a move for a computer player, or null if its vocabulary has nothing.
function chooseMove(board, rack, lex, dict, level, bagLeft, random = Math.random) {
  const moves = findMoves(board, rack, lex, dict);
  if (!moves.length) return null;
  for (const m of moves) m.rank = m.score + (bagLeft ? keepValue(rack, m.cells) : 0);
  moves.sort((a, b) => b.rank - a.rank);
  if (level === 'easy') return moves[Math.floor(random() * Math.ceil(moves.length * 0.5))];
  return moves[0];
}

// Which tiles to throw back: keep the ones that already build toward a themed word.
function chooseSwap(rack, lex, bagLeft) {
  let best = [], bestV = -1;
  for (const w of lex.words) {
    if (w.length < 4 || w.length > 7) continue;
    const pool = rack.filter(l => l !== '?'), kept = [];
    for (const l of w) { const k = pool.indexOf(l); if (k >= 0) kept.push(pool.splice(k, 1)[0]); }
    const v = kept.length / w.length + kept.length * 0.1;
    if (kept.length < rack.length && v > bestV) { bestV = v; best = kept; }
  }
  const keep = [...best], out = [];
  for (const l of rack) { const k = keep.indexOf(l); if (l === '?') continue; if (k >= 0) keep.splice(k, 1); else out.push(l); }
  return out.slice(0, bagLeft);
}
