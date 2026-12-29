{
const $ = id => document.getElementById(id);
const KEY = 'typecast1', theme = id => THEMES.find(t => t.id === id);
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const pickOne = a => a[Math.floor(Math.random() * a.length)];
const sleepFor = { slow: 7500, normal: 4500, fast: 1300 };

let G = null;                 // the whole game, plain JSON, saved after every change
let dict, plain, names, lex = {}, fullIndex = null, ready = false;
let sel = -1, cursor = null, timer = 0, paused = false, shown = -1;
const prefs = { mode: 'play', level: 'hard', cast: ['grime', 'science'], sound: true, speed: 'normal', ...store.get(KEY + '-prefs') };
const savePrefs = () => store.set(KEY + '-prefs', prefs);

/* ---------- words and meanings ---------- */
const defs = {}, wanted = {};
self.addDefs = o => Object.assign(defs, o);
const loadScript = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); });
const loadDefs = l => wanted[l] ??= loadScript(`defs/${l.toLowerCase()}.js`).catch(() => { delete wanted[l]; });
const ODD = { NUCLEI: 'NUCLEUS', RADII: 'RADIUS', SPECTRA: 'SPECTRUM', GENERA: 'GENUS', LOAVES: 'LOAF', SEAMEN: 'SEAMAN', WOLVES: 'WOLF', MANS: 'MAN', IAMBI: 'IAMB' };
function lemmas(w) {
  if (ODD[w]) return [ODD[w]];
  const out = [], cut = n => w.slice(0, -n), stem = s => { out.push(s, s + 'E'); if (s.at(-1) === s.at(-2)) out.push(s.slice(0, -1)); };
  if (/IES$/.test(w)) out.push(cut(3) + 'Y');
  if (/S$/.test(w) && !/SS$/.test(w)) out.push(cut(1)); if (/ES$/.test(w)) out.push(cut(2));
  if (/IED$/.test(w)) out.push(cut(3) + 'Y'); if (/ED$/.test(w)) stem(cut(2));
  if (/ING$/.test(w)) stem(cut(3)); if (/ER$/.test(w)) stem(cut(2)); if (/EST$/.test(w)) stem(cut(3));
  return out.filter(x => x.length > 1);
}
function lookIn(book, w) {
  if (!book) return null;
  if (Object.hasOwn(book, w)) return { base: w, m: book[w] };
  const base = lemmas(w).find(x => Object.hasOwn(book, x));
  return base ? { base, m: book[base] } : null;
}
// Used only when neither the hand-written notes nor WordNet has an example sentence.
const FRAMES = {
  me: { n: ['I looked everywhere for the {w}.', 'Tell me more about the {w}.'], v: ['It takes practice to {w} well.'], a: ['It all seemed rather {w}.'] },
  grime: { n: ['Man wrote sixteen bars about the {w}.', 'Do not touch the {w}, fam.'], v: ['Watch me {w}, no long ting.'], a: ['That is bare {w}, you know.'] },
  science: { n: ['Please label the {w} in your diagram.', 'My thesis has a whole chapter on the {w}.'], v: ['Under pressure, things {w}. So do I.'], a: ['Write down that it looked {w}.'] },
  lit: { n: ['The {w} returns in the final chapter.', 'Critics still quarrel over the {w}.'], v: ['An author must sometimes {w}.'], a: ['The reviewers called it {w}.'] },
  food: { n: ['Who moved the {w}? Service in five!', 'Nobody leaves until the {w} is perfect.'], v: ['Watch closely, this is how you {w}.'], a: ['Send it back unless it is {w}.'] },
  sea: { n: ['Mind the {w}, ye clumsy dog!', 'I lost the {w} in a wager at Port Royal.'], v: ['Stop gawping and {w}!'], a: ['The voyage was long and {w}.'] },
  animals: { n: ['If we are patient, we may glimpse the {w}.', 'And here, at last, is the {w}.'], v: ['Watch how they {w} at dusk.'], a: ['Notice how {w} it is.'] },
  sport: { n: ['The gaffer wants to talk about the {w}.', 'We worked on the {w} all week.'], v: ['Get out there and {w}!'], a: ['The lads looked {w} today.'] },
  spooky: { n: ['The {w} was not there last night.', 'Speak softly near the {w}.'], v: ['By moonlight, all things {w}.'], a: ['How deliciously {w}.'] },
};
const cap = s => s[0].toUpperCase() + s.slice(1), low = w => names.has(w) ? w[0] + w.slice(1).toLowerCase() : w.toLowerCase();
function finish(hit, w, who) {
  if (!hit) return null;
  const [d, ex, pos = 'n'] = hit.m, b = hit.base, f = FRAMES[who] || FRAMES.me;
  const list = f[pos === 's' ? 'a' : pos] || [], n = [...b].reduce((a, c) => a + c.charCodeAt(0), 0);
  const made = names.has(b) ? `Everybody has heard of ${low(b)}.` : list.length ? cap(list[n % list.length].replace('{w}', low(b))) : '';
  return { base: b, d: cap(d), ex: ex || made };
}
function meaning(w, who) {
  const own = who !== 'me' && lookIn(MEANINGS[who], w);
  if (own) return finish(own, w, who);
  if (defs[w]) return finish({ base: w, m: defs[w] }, w, who);
  for (const t of THEMES) if (MEANINGS[t.id][w]) return finish({ base: w, m: MEANINGS[t.id][w] }, w, who);
  return finish(lookIn(defs, w), w, who);
}

/* ---------- sound ---------- */
let ac;
function click(freq = 420, len = .06, when = 0) {
  if (!prefs.sound) return;
  try {
    ac ??= new AudioContext(); if (ac.state === 'suspended') ac.resume();
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + when;
    o.type = 'triangle'; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * .6, t + len);
    g.gain.setValueAtTime(.16, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len);
  } catch {}
}
const chime = n => [0, 1, 2, 3].slice(0, n > 35 ? 4 : 2).forEach(i => click(440 * 1.26 ** i, .16, i * .07));

/* ---------- setup screen ---------- */
const limits = () => prefs.mode === 'watch' ? [4, 4] : [1, 3];
function drawSetup() {
  const [min, max] = limits(); prefs.cast = prefs.cast.slice(-max);
  $('cast').innerHTML = THEMES.map(t => `<div class="poster ${prefs.cast.includes(t.id) ? 'on' : ''}" style="--c:${t.color}">
    <button data-id="${t.id}" aria-pressed="${prefs.cast.includes(t.id)}">${PORTRAITS(t.id)}<div><b>${t.name}</b><em>${t.theme}</em><small>${t.blurb}</small></div></button>
    <button class="peek" data-peek="${t.id}">See their words</button></div>`).join('');
  const n = prefs.cast.length, short = min - n;
  $('picked').textContent = short > 0 ? `Pick ${short} more` : prefs.cast.map(id => theme(id).name).join(', ') + (prefs.mode === 'play' ? ' against you' : '');
  $('start').disabled = !ready || short > 0;
  if (ready) $('start').textContent = prefs.mode === 'watch' ? 'Start the show' : 'Start game';
  $('resume').hidden = !(ready && G && !G.over);
  document.querySelectorAll('#setup input[type=radio]').forEach(i => i.checked = prefs[i.name] === i.value);
}
$('cast').onclick = e => {
  const peek = e.target.closest('[data-peek]'), b = e.target.closest('[data-id]');
  if (peek) return showWords(peek.dataset.peek);
  if (!b) return;
  const id = b.dataset.id, max = limits()[1];
  prefs.cast = prefs.cast.includes(id) ? prefs.cast.filter(x => x !== id) : [...prefs.cast, id].slice(-max);
  click(); savePrefs(); drawSetup(); document.querySelector(`[data-id=${id}]`).focus({ preventScroll: true });
};
$('setup').addEventListener('change', e => { if (e.target.type === 'radio') { prefs[e.target.name] = e.target.value; savePrefs(); drawSetup(); } });
$('shuffleCast').onclick = () => { prefs.cast = THEMES.map(t => t.id).sort(() => Math.random() - .5).slice(0, limits()[1]); savePrefs(); drawSetup(); };
$('start').onclick = () => newGame();
$('resume').onclick = () => openGame();

function showWords(id) {
  if (!ready) return;
  const t = theme(id), all = lex[id].words;
  $('wordsTitle').textContent = `${t.name}'s words`; $('wordsNote').textContent = `${all.length.toLocaleString()} words. ${t.theme}, and nothing else.`;
  $('find').value = '';
  const draw = () => {
    const q = $('find').value.trim().toUpperCase(), hits = all.filter(w => w.startsWith(q));
    $('wordList').innerHTML = hits.slice(0, 80).map(w => { const m = meaning(w, id); return `<p><b>${w}</b> ${m ? (m.base !== w ? `(from ${m.base.toLowerCase()}) ` : '') + m.d : ''}</p>`; }).join('') + (hits.length > 80 ? `<p>${hits.length - 80} more. Type to narrow the list.</p>` : hits.length ? '' : '<p>Not one of theirs.</p>');
  };
  $('find').oninput = draw; draw(); $('wordsBox').showModal();
}

/* ---------- game flow ---------- */
const cur = () => G.players[G.turn], mine = () => !G.over && !cur().id;
const colour = p => p.id ? theme(p.id).color : '#1d1a2b', nameOf = p => p.id ? theme(p.id).name : 'You';
const quip = (p, kind, w, n) => pickOne(theme(p.id).lines[kind]).replace(/\{w\}/g, w).replace(/\{n\}/g, n);
const save = () => store.set(KEY, G);

function newGame() {
  const bag = newBag(), ids = [...prefs.cast].sort(() => Math.random() - .5);
  if (prefs.mode === 'play') ids.unshift(null);
  G = { board: Array(225).fill(null), bag, turn: 0, level: prefs.level, over: false, log: [], idle: 0, passes: 0, pend: {}, players: ids.map(id => ({ id, rack: bag.splice(0, RACK), score: 0 })) };
  const p = pickOne(G.players.filter(x => x.id));
  G.hello = { p: G.players.indexOf(p), say: pickOne(theme(p.id).lines.hello) };
  openGame(1500);
}
function openGame(wait) {
  sel = -1; cursor = null; paused = false; shown = G.log.length - 1; $('msg').textContent = '';
  $('setup').hidden = true; $('game').hidden = false; scrollTo(0, 0);
  draw(); next(wait);
}
function next(wait) {
  clearTimeout(timer); save();
  if (G.over || paused || !cur().id) return;
  timer = setTimeout(cpuTurn, wait ?? sleepFor[prefs.speed]);
}
function cpuTurn() {
  const p = cur(), move = chooseMove(G.board, p.rack, lex[p.id], dict, G.level, G.bag.length);
  if (move) return commit(move.cells);
  const out = G.bag.length >= RACK ? chooseSwap(p.rack, lex[p.id], G.bag.length) : [];
  out.length ? swapTiles(out) : passTurn();
}
function commit(cells) {
  const p = cur(), r = judge(G.board, cells, dict);
  if (r.error) { say(r.error); return false; }
  for (const c of cells) { G.board[c.i] = { l: c.l, b: c.b, p: G.turn }; p.rack.splice(p.rack.indexOf(c.b ? '?' : c.l), 1); }
  p.rack.push(...G.bag.splice(0, RACK - p.rack.length));
  p.score += r.score; G.idle = G.passes = 0; G.pend = {};
  const w = r.words[0].w, entry = { p: G.turn, w, n: r.score, cells: cells.map(c => c.i), also: r.words.slice(1).map(x => x.w), bingo: r.bingo };
  if (p.id) entry.say = quip(p, r.score >= 30 ? 'big' : 'play', w, r.score);
  const robbed = G.players.findIndex((x, i) => i !== G.turn && x.id && lex[x.id].set.has(w) && !(p.id && lex[p.id].set.has(w) && Math.random() < .6));
  if (robbed >= 0) entry.steal = { p: robbed, say: quip(G.players[robbed], 'steal', w, r.score) };
  chime(r.score); record(entry);
  if (!p.rack.length) return finishGame(G.turn), true;
  advance(); return true;
}
function record(entry) { G.log.push(entry); shown = G.log.length - 1; if (entry.w) loadDefs(entry.w[0]).then(() => drawCard()); }
function swapTiles(out) {
  const p = cur();
  for (const l of out) p.rack.splice(p.rack.indexOf(l), 1);
  p.rack.push(...G.bag.splice(0, out.length)); G.bag.push(...out);
  for (let i = G.bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [G.bag[i], G.bag[j]] = [G.bag[j], G.bag[i]]; }
  G.idle++; G.passes = 0; record({ p: G.turn, act: `swapped ${out.length} tile${out.length > 1 ? 's' : ''}`, say: p.id && quip(p, 'swap') });
  G.idle >= G.players.length * 2 ? finishGame(-1) : advance();
}
function passTurn() {
  const p = cur(); G.idle++; G.passes++;
  record({ p: G.turn, act: 'passed', say: p.id && quip(p, 'pass') });
  G.passes >= G.players.length || G.idle >= G.players.length * 2 ? finishGame(-1) : advance();
}
function advance() { G.pend = {}; sel = -1; cursor = null; G.turn = (G.turn + 1) % G.players.length; $('msg').textContent = ''; draw(); next(); }
function finishGame(out) {
  clearTimeout(timer); let pot = 0; G.pend = {};
  G.players.forEach((p, i) => { if (i === out) return; const left = p.rack.reduce((a, l) => a + POINTS[l], 0); p.score -= left; pot += left; });
  if (out >= 0) G.players[out].score += pot;
  G.over = true; save(); draw(); drawOver(); $('overBox').showModal();
}
function drawOver() {
  const rank = [...G.players].sort((a, b) => b.score - a.score), top = rank[0].score, first = rank.filter(p => p.score === top);
  $('overTitle').textContent = first.length > 1 ? 'A tie at the top' : first[0].id ? `${nameOf(first[0])} wins` : 'You win!';
  $('ranks').innerHTML = rank.map(p => `<li style="--c:${colour(p)}">${PORTRAITS(p.id || 'me')}<p>${nameOf(p)}${p.id ? `<br>${pickOne(theme(p.id).lines[p.score === top ? 'win' : 'lose'])}` : ''}</p><b>${p.score}</b></li>`).join('');
  const b = G.log.filter(e => e.w).sort((x, y) => y.n - x.n)[0];
  $('best').textContent = b ? `Best word: ${b.w} for ${b.n}, by ${nameOf(G.players[b.p]).replace('You', 'you')}.` : '';
}

/* ---------- drawing ---------- */
const tile = (l, b, c, cls = '') => `<div class="tile ${b ? 'blank' : ''} ${cls}" style="--c:${c}">${l === '?' ? '' : l}<i>${b || l === '?' ? '' : POINTS[l]}</i></div>`;
const LABEL = { T: '3W', D: '2W', t: '3L', d: '2L' };
function draw() {
  const watch = G.players.every(p => p.id), last = shown >= 0 && G.log[shown]?.cells || [];
  $('game').classList.toggle('watch', watch); $('mine').hidden = watch; $('pause').hidden = !watch || G.over; $('pause').textContent = paused ? 'Resume' : 'Pause';
  $('bagCount').textContent = `${G.bag.length} tiles in the bag`;
  $('soundBtn').textContent = prefs.sound ? 'Sound on' : 'Sound off'; $('soundBtn').setAttribute('aria-pressed', prefs.sound); $('speed').value = prefs.speed;
  $('players').style.setProperty('--n', G.players.length);
  $('players').innerHTML = G.players.map((p, i) => `<li class="${!G.over && i === G.turn ? 'turn' : ''}" style="--c:${colour(p)}">${PORTRAITS(p.id || 'me')}<b>${p.score}</b><span>${nameOf(p)}</span></li>`).join('');
  $('board').innerHTML = G.board.map((t, i) => {
    const q = G.pend[i], pr = PREMIUM[i], c = cursor && cursor.i === i ? ` cur ${cursor.d === SIZE ? 'down' : ''}` : '';
    const inner = t ? tile(t.l, t.b, colour(G.players[t.p]), last.includes(i) ? 'last' : '') : q ? tile(q.l, q.b, '#1d1a2b', 'pend') : i === CENTRE ? '' : LABEL[pr] || '';
    return `<div class="sq ${pr === '.' ? '' : pr}${i === CENTRE && !t && !q ? ' star' : ''}${c}" role="gridcell" data-i="${i}">${inner}</div>`;
  }).join('');
  if (!watch) drawRack();
  drawCard(); drawLog();
}
function drawRack() {
  const me = G.players.find(p => !p.id), used = new Set(Object.values(G.pend).map(c => c.k)), n = used.size;
  $('rack').innerHTML = Array.from({ length: RACK }, (_, k) => me.rack[k] && !used.has(k) ? `<button class="tile ${k === sel ? 'sel' : ''}" data-k="${k}" aria-label="${me.rack[k] === '?' ? 'Blank' : me.rack[k]}">${me.rack[k] === '?' ? '' : me.rack[k]}<i>${POINTS[me.rack[k]] || ''}</i></button>` : '<span></span>').join('');
  $('play').disabled = !mine() || !n; $('recall').disabled = !n; $('hint').disabled = $('pass').disabled = !mine(); $('swap').disabled = !mine() || G.bag.length < 1;
  if (n && mine()) { const r = judge(G.board, pending(), dict); $('msg').textContent = r.error || `${r.words.map(x => x.w).join(', ')}: ${r.score} points${r.bingo ? ', all seven tiles!' : ''}`; }
  else if (!$('msg').dataset.hold) $('msg').textContent = G.over ? 'Game over' : mine() ? 'Your turn' : `${nameOf(cur())} is thinking`;
}
function say(text) { const m = $('msg'); m.textContent = text; m.dataset.hold = 1; clearTimeout(say.t); say.t = setTimeout(() => { delete m.dataset.hold; if (G && !$('mine').hidden) drawRack(); }, 2600); }
function drawCard() {
  const e = G.log[shown];
  if (!e) { const h = G.hello, p = G.players[h.p]; $('card').style.setProperty('--c', colour(p)); $('card').innerHTML = `<header>${PORTRAITS(p.id)}<p>${h.say}</p></header><div class="in"><h3>First word</h3><p>Every word played gets a definition and an example here.</p></div>`; return; }
  const p = G.players[e.p], m = e.w && meaning(e.w, p.id || 'me');
  $('card').style.setProperty('--c', colour(p));
  $('card').innerHTML = `<header>${PORTRAITS(p.id || 'me')}<p>${e.say || (e.w ? `You played ${e.w}.` : `You ${e.act}.`)}</p></header><div class="in">` + (e.w
    ? `<h3>${e.w} <small>${e.n} points${e.bingo ? ', all seven tiles' : ''}</small></h3><p>${m ? (m.base !== e.w ? `From ${low(m.base)}. ` : '') + m.d.replace(/\.?$/, '.') : wanted[e.w[0]] ? 'In the dictionary, but no definition on file.' : 'Looking it up.'}</p>${m && m.ex ? `<p class="ex">“${m.ex}”</p>` : ''}${e.also.length ? `<p class="also">Also made ${e.also.join(', ')}</p>` : ''}${e.steal ? `<p class="steal">${nameOf(G.players[e.steal.p])}: “${e.steal.say}”</p>` : ''}`
    : `<h3>${e.act[0].toUpperCase() + e.act.slice(1)}</h3>`) + '</div>';
}
function drawLog() {
  $('log').innerHTML = G.log.map((e, i) => `<li><button data-n="${i}" style="--c:${colour(G.players[e.p])}"><u></u><b>${e.w || nameOf(G.players[e.p]) + ' ' + e.act}</b>${e.w ? e.n : ''}</button></li>`).reverse().join('') || '<li class="empty">Nothing yet. Tap a word later to see its meaning again.</li>';
}
$('log').onclick = e => { const b = e.target.closest('[data-n]'); if (!b) return; shown = +b.dataset.n; draw(); const w = G.log[shown].w; if (w) loadDefs(w[0]).then(drawCard); if (innerWidth <= 860) $('card').scrollIntoView({ block: 'nearest' }); };

/* ---------- your turn ---------- */
const pending = () => Object.entries(G.pend).map(([i, c]) => ({ i: +i, l: c.l, b: c.b }));
const me = () => G.players.find(p => !p.id);
function put(k, i, then) {
  if (k < 0 || G.over || G.board[i] || G.pend[i]) return;
  const l = me().rack[k];
  const done = (letter, b) => { G.pend[i] = { l: letter, b, k }; sel = -1; click(); draw(); save(); then?.(); };
  if (l !== '?') return done(l, false);
  $('letters').innerHTML = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(x => `<button>${x}</button>`).join('');
  $('letters').onclick = e => { if (e.target.tagName === 'BUTTON') { $('blankBox').close(); done(e.target.textContent, true); } };
  $('blankBox').showModal();
}
const takeBack = i => { delete G.pend[i]; click(300); draw(); save(); };
function tapSquare(i) {
  if (G.pend[i]) return takeBack(i);
  if (G.board[i]) return;
  if (sel >= 0) return put(sel, i);
  if (mine()) { cursor = cursor?.i === i ? (cursor.d === 1 ? { i, d: SIZE } : null) : { i, d: cursor?.d || 1 }; draw(); }
}
// Dragging and tapping share one pointer handler.
let drag = null;
document.addEventListener('pointerdown', e => {
  if (!G || $('game').hidden || $('mine').hidden || e.button) return;
  const r = e.target.closest('#rack .tile'), q = e.target.closest('.pend'), s = e.target.closest('.sq');
  if (r) drag = { k: +r.dataset.k, x: e.clientX, y: e.clientY };
  else if (q) { const i = +s.dataset.i; drag = { k: G.pend[i].k, from: i, x: e.clientX, y: e.clientY }; }
  else if (s) drag = { sq: +s.dataset.i, x: e.clientX, y: e.clientY };
  if (drag && drag.k !== undefined && e.target.hasPointerCapture?.(e.pointerId)) e.target.releasePointerCapture(e.pointerId);
});
document.addEventListener('pointermove', e => {
  if (!drag || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 7 && !drag.ghost) return;
  if (drag.k === undefined) { drag = null; return; }
  if (!drag.ghost) { const l = drag.from !== undefined ? G.pend[drag.from].l : me().rack[drag.k]; const d = document.createElement('div'); d.innerHTML = tile(l, false, '#1d1a2b', 'ghost'); drag.ghost = d.firstChild; document.body.append(drag.ghost); }
  drag.ghost.style.left = e.clientX + 'px'; drag.ghost.style.top = e.clientY + 'px';
});
document.addEventListener('pointercancel', () => { drag?.ghost?.remove(); drag = null; });
document.addEventListener('pointerup', e => {
  if (!drag) return; const d = drag; drag = null;
  if (!d.ghost) {
    if (d.sq !== undefined) tapSquare(d.sq); else if (d.from !== undefined) takeBack(d.from); else { sel = sel === d.k ? -1 : d.k; drawRack(); }
    return;
  }
  d.ghost.remove();
  const over = document.elementFromPoint(e.clientX, e.clientY - 12) || document.body, s = over.closest('.sq'), r = over.closest('#rack .tile');
  const old = d.from !== undefined ? G.pend[d.from] : null;
  if (s && !G.board[s.dataset.i] && !G.pend[s.dataset.i]) {
    if (old) { delete G.pend[d.from]; G.pend[s.dataset.i] = old; click(); draw(); save(); } else put(d.k, +s.dataset.i);
  } else if (old && !s) takeBack(d.from);
  else if (r && !old) { const a = me().rack, k = +r.dataset.k; [a[d.k], a[k]] = [a[k], a[d.k]]; for (const c of Object.values(G.pend)) if (c.k === k) c.k = d.k; else if (c.k === d.k) c.k = k; draw(); save(); }
});
// Keyboard activation of rack tiles (a pointer click has detail > 0 and is handled above).
$('rack').onclick = e => { const b = e.target.closest('[data-k]'); if (b && !e.detail) { sel = sel === +b.dataset.k ? -1 : +b.dataset.k; drawRack(); } };
document.addEventListener('keydown', e => {
  if (!G || $('game').hidden || $('mine').hidden || !mine() || document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey || /SELECT|INPUT/.test(e.target.tagName)) return;
  if (e.key === 'Enter' && !e.target.closest('button') && pending().length) return playMine();
  if (e.key === 'Escape') { cursor = null; return recall(); }
  if (!cursor) return;
  const { d } = cursor, inLine = (a, b) => b >= 0 && b < 225 && (d === SIZE || Math.floor(a / SIZE) === Math.floor(b / SIZE));
  const arrows = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: SIZE, ArrowUp: -SIZE };
  if (arrows[e.key]) { e.preventDefault(); const s = arrows[e.key], n = cursor.i + s; if (n >= 0 && n < 225 && (Math.abs(s) > 1 || Math.floor(n / SIZE) === Math.floor(cursor.i / SIZE))) cursor = { i: n, d: Math.abs(s) }; return draw(); }
  if (e.key === 'Backspace') { e.preventDefault(); let n = G.pend[cursor.i] ? cursor.i : cursor.i - d; while (inLine(cursor.i, n) && G.board[n]) n -= d; if (inLine(cursor.i, n) && G.pend[n]) { cursor.i = n; takeBack(n); } return; }
  if (!/^[a-z]$/i.test(e.key)) return;
  const used = new Set(Object.values(G.pend).map(c => c.k)), rack = me().rack, L = e.key.toUpperCase();
  let i = cursor.i; while (inLine(cursor.i, i) && (G.board[i] || G.pend[i])) i += d;
  if (!inLine(cursor.i, i)) return;
  let k = rack.findIndex((l, n) => l === L && !used.has(n)), b = false;
  if (k < 0) { k = rack.findIndex((l, n) => l === '?' && !used.has(n)); b = true; }
  if (k < 0) return say(`You have no ${L}`);
  G.pend[i] = { l: L, b, k }; let n = i + d; while (inLine(i, n) && G.board[n]) n += d;
  cursor = { i: inLine(i, n) ? n : i, d }; click(); draw(); save();
});
const recall = () => { G.pend = {}; sel = -1; draw(); save(); };
const playMine = () => { if (mine()) commit(pending()); };
$('play').onclick = playMine; $('recall').onclick = recall;
$('mixup').onclick = () => { G.pend = {}; me().rack.sort(() => Math.random() - .5); sel = -1; click(); draw(); save(); };
$('pass').onclick = () => { if (mine()) passTurn(); };
$('hint').onclick = () => {
  G.pend = {}; fullIndex ??= indexWords([...plain]);
  const m = findMoves(G.board, me().rack, fullIndex, dict).sort((a, b) => b.score - a.score)[0];
  if (!m) { draw(); return say('No word fits. Try a swap.'); }
  const used = new Set();
  for (const c of m.cells) { const k = me().rack.findIndex((l, n) => l === (c.b ? '?' : c.l) && !used.has(n)); used.add(k); G.pend[c.i] = { l: c.l, b: c.b, k }; }
  sel = -1; cursor = null; draw(); save();
};
$('swap').onclick = () => {
  G.pend = {}; draw(); const out = new Set(), limit = G.bag.length;
  $('swapTiles').innerHTML = me().rack.map((l, k) => `<button class="tile" data-k="${k}" aria-pressed="false" aria-label="${l === '?' ? 'Blank' : l}">${l === '?' ? '' : l}<i>${POINTS[l] || ''}</i></button>`).join('');
  $('swapGo').disabled = true;
  $('swapTiles').onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; const k = +b.dataset.k; if (out.has(k)) out.delete(k); else if (out.size < limit) out.add(k); b.setAttribute('aria-pressed', out.has(k)); $('swapGo').disabled = !out.size; };
  $('swapGo').onclick = () => { $('swapBox').close(); swapTiles([...out].map(k => me().rack[k])); };
  $('swapBox').showModal();
};

/* ---------- buttons ---------- */
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
$('rulesBtn').onclick = () => $('rulesBox').showModal();
$('soundBtn').onclick = () => { prefs.sound = !prefs.sound; savePrefs(); draw(); click(); };
$('speed').onchange = e => { prefs.speed = e.target.value; savePrefs(); next(); };
$('pause').onclick = () => { paused = !paused; draw(); next(600); };
const toSetup = () => { clearTimeout(timer); document.querySelectorAll('dialog[open]').forEach(d => d.close()); $('game').hidden = true; $('setup').hidden = false; drawSetup(); scrollTo(0, 0); };
$('quit').onclick = toSetup; $('recast').onclick = toSetup;
$('again').onclick = () => { $('overBox').close(); newGame(); };

/* ---------- start up ---------- */
async function boot(kept) {
  drawSetup();
  try { await Promise.all([loadScript('words.js'), loadScript('meanings.js')]); }
  catch { $('picked').textContent = 'The word list did not load. Refresh the page to try again.'; return; }
  plain = new Set(DICT_TEXT.split('\n')); names = new Set(NAMES_TEXT.split('\n')); dict = new Set([...plain, ...names]);
  const verbs = new Set(VERBS.split(' '));
  for (const t of THEMES) { const words = buildLexicon(t, plain, verbs); lex[t.id] = { ...indexWords(words), set: new Set(words) }; }
  for (const t of THEMES) for (const w of lex[t.id].words) dict.add(w);
  ready = true;
  const old = kept?.board ? kept : store.get(KEY);
  if (old?.board?.length === 225 && old.players?.every(p => !p.id || theme(p.id))) G = old;
  drawSetup();
  if (G && !G.over) { G.log.at(-1)?.w && loadDefs(G.log.at(-1).w[0]).then(() => drawCard()); openGame(); }
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => G);
if (hot?.ready) hot.ready(boot); else boot(hot?.data);
}
