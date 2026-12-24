{
const $ = id => document.getElementById(id);
const R = Rules, TAU = Math.PI * 2;
const cv = $('view'), cx = cv.getContext('2d'), input = $('word');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FONT = '900 100px "Azeret Mono", ui-monospace, Menlo, monospace';

// ---------- saved on this device ----------
const KEY = 'walking-on-words';
let save = { at: 0, best: {}, log: [], calm: false, sound: true };
try { save = { ...save, ...JSON.parse(localStorage.getItem(KEY)) }; } catch {}
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch {} };

// ---------- dictionary ----------
const dict = new Set([...R.COMMON, ...R.MODERN]);
let dictReady = false;
async function loadDict() {
  try {
    const res = await fetch('words.csv');
    if (!res.ok) throw new Error(res.status);
    const reader = res.body.getReader(), text = new TextDecoder();
    let rest = '', got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.length;
      const lines = (rest + text.decode(value, { stream: true })).split('\n');
      rest = lines.pop();
      for (const w of lines) dict.add(w);
      if (waiting) say(`Fetching the dictionary, ${Math.round(got / 1024)} KB so far.`);
    }
    if (rest) dict.add(rest);
  } catch { say('The big dictionary didn’t load, so only common words will hold for now. Reload to try again.'); }
  dictReady = true;
  if (waiting) { waiting = false; say(run.level.tip); lay(); }
}

// ---------- sound ----------
let ac;
function tone(freq, at, len, vol, type = 'sine') {
  if (!save.sound || !ac) return;
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at;
  o.type = type; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len);
  return o;
}
const TUNE = [0, 4, 7, 9, 7, 12, 9, 7, 4, 7, 12, 14, 16, 14, 12, 9];
const sfx = {
  knock: () => tone(150 + Math.random() * 50, 0, 0.09, 0.12, 'triangle'),
  bell: i => { const f = 392 * 2 ** (TUNE[i % TUNE.length] / 12); tone(f, 0, 1.6, 0.16); tone(f * 2.76, 0, 0.7, 0.05); tone(f * 5.4, 0, 0.3, 0.025); },
  fish: () => tone(260, 0, 0.22, 0.16)?.frequency.exponentialRampToValueAtTime(720, ac.currentTime + 0.18),
  zap: () => tone(190, 0, 0.35, 0.09, 'sawtooth')?.frequency.exponentialRampToValueAtTime(45, ac.currentTime + 0.3),
  plop: () => tone(320, 0, 0.18, 0.14)?.frequency.exponentialRampToValueAtTime(90, ac.currentTime + 0.16),
  win: () => [0, 4, 7, 12, 16].forEach((s, i) => tone(392 * 2 ** (s / 12), i * 0.11, 1.2, 0.12)),
};

// ---------- run state ----------
let run, letters, pts, walker, bits, bolts, queue, cam, mode, waiting = false, focused = false, T = 0, bellCount = 0;
const later = (dt, fn) => queue.push({ at: T + dt, fn });
const say = text => { $('say').textContent = text; };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function begin(n) {
  run = R.start(n);
  letters = []; bits = []; bolts = []; queue = []; bellCount = 0;
  pts = [{ x: -1, y: 0, col: -1, ready: 0 }];
  walker = { i: 0, t: 1, x: -1, y: 0, dir: 1 };
  cam = null; mode = 'play';
  save.at = n; keep();
  input.value = ''; $('end').hidden = true;
  say(run.level.tip);
  drawLevels(); hud();
}
function hud() {
  const l = run.level;
  $('name').textContent = l.name;
  $('bells').textContent = `Bells ${run.bells}/${l.bells}`;
  $('fish').textContent = l.fish ? `Fish ${run.fish}/${l.fish}` : '';
  const near = [];
  for (let i = 0; i < 14; i++) { const it = l.sky[run.len + i] || l.sea[run.len + i]; if (it) near.push(`${it} at letter ${i + 1}`); }
  $('ahead').textContent = near.length ? 'Coming up: ' + near.join(', ') + '.' : '';
}
function lay() {
  const word = input.value.toLowerCase().replace(/[^a-z]/g, '');
  if (mode !== 'play' || !word) return;
  if (!dictReady && !dict.has(word)) { waiting = true; say('Fetching the dictionary.'); return; }
  const from = run.len, out = R.lay(run, word, dict);
  input.value = '';
  if (out.error) {
    [...word].forEach((ch, i) => letters.push({ ch, col: from + i, born: T - 1, sink: T + i * 0.03, loose: true }));
    say(out.error === 'used' ? `You’ve already used “${word}”. Each word holds once per crossing.` : `“${word}” isn’t in the dictionary, so it sank.`);
    later(0.35, () => { splash(from + word.length / 2, 10); sfx.plop(); });
    return;
  }
  out.letters.forEach(({ ch, col, hit }, i) => {
    const l = { ch, col, hit, born: T + i * 0.045, sink: null };
    letters.push(l);
    const struck = hit === 'cloud' || hit === 'jelly';
    if (!struck && col < run.level.length)
      pts.push({ x: col + (R.shape(ch) === 'tall' ? glyph(ch).stem : 0.5), y: R.shape(ch) === 'tall' ? 1 : 0, col, ready: l.born + 0.22 });
    later(i * 0.045 + 0.16, () => land(l));
  });
  if (R.bridged(run)) {
    const end = run.level.length;
    for (const x of [end + 0.9, end + 1.8, end + 2.7]) pts.push({ x, y: 0, col: Infinity, ready: 0 });
  }
  const got = out.letters.map(l => l.hit).filter(Boolean), n = k => got.filter(g => g === k).length;
  const bad = [n('cloud') && 'Lightning took a tall letter', n('jelly') && 'A jellyfish stung a hanging letter'].filter(Boolean);
  const good = [n('bell') && plural(n('bell'), 'bell', 'bells'), n('fish') && plural(n('fish'), 'fish', 'fish')].filter(Boolean);
  if (bad.length) say(bad.join('. ') + (run.level.pace && !save.calm ? '. The tide jumped closer.' : '.'));
  else if (good.length) say(`“${word}” caught ${good.join(' and ')}.`);
  hud();
}
function land(l) {
  sfx.knock(); splash(l.col + 0.5, 3);
  if (l.ch === 'i' || l.ch === 'j') bits.push({ x: l.col + 0.5, y: -1.35, vx: 1.6 + Math.random() * 2, vy: -4.5, r: 0.13, c: '#e3321f', dot: true });
  if (l.hit === 'bell') sfx.bell(bellCount++);
  if (l.hit === 'fish') { sfx.fish(); splash(l.col + 0.5, 8); }
  if (l.hit === 'cloud') { bolts.push({ col: l.col, t: T }); l.sink = T + 0.12; sfx.zap(); }
  if (l.hit === 'jelly') { l.stung = true; l.sink = T + 0.18; sfx.zap(); }
}
function splash(col, n) {
  if (still) return;
  for (let i = 0; i < n; i++) bits.push({ x: col + (Math.random() - 0.5) * 0.7, y: 0, vx: (Math.random() - 0.5) * 5, vy: -3 - Math.random() * 5, r: 0.04 + Math.random() * 0.06, c: '#fff8e1' });
}
function verse(words) {
  const lines = [[]];
  for (const w of words) {
    if (lines.at(-1).join(' ').length + w.length > 24) lines.push([]);
    lines.at(-1).push(w === 'i' ? 'I' : w);
  }
  const text = lines.map(l => l.join(' ')).join('\n');
  return text ? text[0].toUpperCase() + text.slice(1) + '.' : '';
}
const score = e => `${plural(e.caught, 'catch', 'catches')} out of ${e.total}, ${e.strikes ? plural(e.strikes, 'strike', 'strikes') : 'no strikes'}.`;
function finish(won) {
  mode = 'over';
  const l = run.level, e = { name: l.name, words: run.words, caught: run.bells + run.fish, total: l.bells + l.fish, strikes: run.strikes, on: new Date().toLocaleDateString() };
  const text = verse(run.words);
  $('endTitle').textContent = won ? (e.caught === e.total && !e.strikes ? 'A perfect crossing' : `Across on ${plural(run.words.length, 'word', 'words')}`) : 'The tide caught you';
  $('endScore').textContent = won ? score(e) : `You got ${Math.min(99, Math.round(run.len / l.length * 100))}% of the way over.`;
  $('endVerse').innerHTML = text.replace(/\n/g, '<br>');
  if (won) {
    save.best[l.n] = Math.max(save.best[l.n] || 0, Math.max(5, Math.round(e.caught / e.total * 100) - e.strikes * 5));
    save.log = [e, ...save.log].slice(0, 24);
    keep(); drawLevels(); drawLog();
  }
  const buttons = won
    ? [['Next crossing', () => begin(l.n + 1)], ['Cross again', () => begin(l.n)], ['Copy the words', copy(text)]]
    : [['Try again', () => begin(l.n)], ['Try with a calm sea', () => { save.calm = $('calm').checked = true; begin(l.n); }]];
  $('endRow').replaceChildren(...buttons.map(([label, fn], i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; if (!i) b.className = 'go';
    b.disabled = true;
    b.onclick = () => { fn(b); if (!label.startsWith('Copy')) input.focus({ preventScroll: true }); };
    return b;
  }));
  $('end').hidden = false;
  // Hold the buttons a moment, so a word still being typed doesn't press one.
  setTimeout(() => { for (const b of $('endRow').children) b.disabled = false; $('endRow').firstChild.focus({ preventScroll: true }); }, 700);
}
const copy = text => b => navigator.clipboard.writeText(text).then(() => { b.textContent = 'Copied'; }, () => { b.textContent = 'Couldn’t copy'; });

function drawLevels() {
  const names = [...R.PLAN.map((p, i) => [i, String(i + 1), p.name]), [Math.max(R.PLAN.length, save.at), 'Open sea', 'Open sea']];
  $('levels').replaceChildren(...names.map(([n, label, title]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.title = title; b.setAttribute('aria-label', label === title ? title : `Crossing ${label}, ${title}`);
    b.setAttribute('aria-current', n === run.level.n);
    if (save.best[n]) { const i = document.createElement('i'); i.style.setProperty('--done', Math.min(100, save.best[n]) + '%'); b.append(i); }
    b.onclick = () => { begin(n); input.focus({ preventScroll: true }); };
    return b;
  }));
}
function drawLog() {
  $('none').hidden = save.log.length > 0;
  $('log').replaceChildren(...save.log.map(e => {
    const li = document.createElement('li'), p = document.createElement('p'), s = document.createElement('small');
    p.className = 'verse'; p.style.whiteSpace = 'pre-line'; p.textContent = verse(e.words);
    s.textContent = `${e.name}, ${e.on}. ${score(e)}`;
    li.append(p, s);
    return li;
  }));
}

// ---------- drawing ----------
let W, H, dpr, cw, base, xh, A, D, sprites = {};
function resize() {
  const w = cv.parentNode.clientWidth;
  if (!w) return;
  W = w; cw = Math.max(32, Math.min(W / 18, 56));
  H = W < 600 ? 264 : Math.max(cw * 8, Math.min(innerHeight * 0.5, cw * 9));
  dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.height = H + 'px';
  base = H * 0.68;
  cx.font = FONT;
  const k = cw / cx.measureText('m').width;
  xh = cx.measureText('x').actualBoundingBoxAscent * k * 1.04;
  A = xh * 2.35; D = xh * 1.25;
  sprites = {}; cam = null;
}
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };

// Each letter is cut just past its bowl and the stem stretched, so tall ones tower and hanging ones reach down.
function glyph(ch) {
  if (sprites[ch]) return sprites[ch];
  const c = cw * dpr, x = xh * dpr, pad = Math.ceil(c * 0.3), w = Math.ceil(c + pad * 2), up = Math.ceil(A * dpr + pad), dn = Math.ceil(D * dpr + pad), h = up + dn;
  const raw = canvas(w, h), r = raw.getContext('2d'), out = canvas(w, h), o = out.getContext('2d');
  r.font = FONT; const k = c / r.measureText('m').width * 1.04;
  r.font = FONT.replace('100px', 100 * k + 'px'); r.textAlign = 'center'; r.fillText(ch, w / 2, up);
  const m = r.measureText(ch), kind = R.shape(ch), hi = Math.round(up - x * ('ij'.includes(ch) ? 1.01 : 1.1)), lo = Math.round(up + x * 0.09);
  const part = (y0, y1, to0, to1) => { if (y1 > y0 && to1 > to0) o.drawImage(raw, 0, y0, w, y1 - y0, 0, to0, w, to1 - to0); };
  part(hi, lo, hi, lo);
  if (kind === 'tall') {
    const grow = Math.max(0, Math.round(A * dpr - m.actualBoundingBoxAscent));
    part(hi, hi + 1, hi - grow, hi + 1); part(grow, hi, 0, hi - grow); if (grow < hi) part(0, hi, -grow, hi - grow);
  }
  if (kind === 'hang') {
    const grow = Math.max(0, Math.round(D * dpr - m.actualBoundingBoxDescent));
    part(lo - 1, lo, lo - 1, lo + grow); part(lo, h, lo + grow, h + grow);
  } else part(lo, h, lo, h);
  let stem = 0.5;
  if (kind === 'tall') {
    const line = o.getImageData(0, Math.round(up - (x + A * dpr) / 2), w, 1).data;
    let sum = 0, n = 0;
    for (let i = 0; i < w; i++) if (line[i * 4 + 3] > 128) { sum += i; n++; }
    if (n) stem = (sum / n - pad) / c;
  }
  // Flat red, a lit top edge and a dark lower edge.
  const edge = (dy, colour) => {
    const e = canvas(w, h), g = e.getContext('2d');
    g.drawImage(out, 0, 0); g.globalCompositeOperation = 'destination-out'; g.drawImage(out, 0, dy);
    g.globalCompositeOperation = 'source-in'; g.fillStyle = colour; g.fillRect(0, 0, w, h);
    return e;
  };
  const px = Math.max(2, Math.round(c * 0.07)), light = edge(px, '#ff9a78'), dark = edge(-px, '#a81c14');
  o.globalCompositeOperation = 'source-in'; o.fillStyle = '#e3321f'; o.fillRect(0, 0, w, h);
  o.globalCompositeOperation = 'source-over'; o.drawImage(dark, 0, 0); o.drawImage(light, 0, 0);
  return (sprites[ch] = { img: out, stem, ox: pad / dpr, oy: up / dpr, w: w / dpr, h: h / dpr });
}

const X = col => col * cw - cam;
const wave = (x, a = 1) => (still ? 0 : (Math.sin(x * 0.021 + T * 1.3) + Math.sin(x * 0.047 - T * 0.9) * 0.6) * cw * 0.05 * a);
function blob(g, list, fill) { g.fillStyle = fill; g.beginPath(); for (const [x, y, r] of list) { g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); } g.fill(); }
function label(g, n, x, y, fill, s) { g.fillStyle = fill; g.font = `800 ${Math.max(13, s * 0.36)}px "Azeret Mono", ui-monospace, monospace`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, x, y); g.textBaseline = 'alphabetic'; }

// Things in the sea and sky. s is one column's width, (x, y) the point a letter touches.
const draw = {
  bell(g, x, y, s, n, rung, swing = 0, rope = 0) {
    g.save(); g.translate(x, y - s * 1.05);
    if (rope) { g.strokeStyle = '#0c2a31'; g.lineWidth = Math.max(1.5, s * 0.04); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -rope); g.stroke(); }
    g.rotate(swing);
    blob(g, [[0, s * 0.95, s * 0.12]], '#e3321f');
    const body = () => { g.beginPath(); g.moveTo(-s * 0.46, s * 0.88); g.quadraticCurveTo(-s * 0.3, s * 0.72, -s * 0.3, s * 0.42); g.quadraticCurveTo(-s * 0.28, s * 0.06, 0, s * 0.04); g.quadraticCurveTo(s * 0.28, s * 0.06, s * 0.3, s * 0.42); g.quadraticCurveTo(s * 0.3, s * 0.72, s * 0.46, s * 0.88); g.closePath(); };
    body(); g.fillStyle = rung ? '#fff8e1' : '#13525e'; g.fill();
    g.save(); body(); g.clip(); g.fillStyle = rung ? '#ffe9ab' : '#0c2a31'; g.fillRect(s * 0.1, 0, s, s); g.restore();
    g.fillStyle = '#0c2a31'; g.fillRect(-s * 0.06, -s * 0.06, s * 0.12, s * 0.14);
    if (n) label(g, n, 0, s * 0.52, '#fff8e1', s);
    g.restore();
  },
  cloud(g, x, y, s, n) {
    blob(g, [[x - s * 0.32, y - s * 0.5, s * 0.3], [x + s * 0.05, y - s * 0.68, s * 0.38], [x + s * 0.36, y - s * 0.48, s * 0.28]], '#3d3357');
    g.fillRect(x - s * 0.5, y - s * 0.5, s, s * 0.28);
    g.fillStyle = '#fff8e1'; g.beginPath(); g.moveTo(x + s * 0.08, y - s * 0.24); g.lineTo(x - s * 0.16, y + s * 0.02); g.lineTo(x - s * 0.01, y + s * 0.02); g.lineTo(x - s * 0.08, y + s * 0.24); g.lineTo(x + s * 0.18, y - s * 0.06); g.lineTo(x + s * 0.03, y - s * 0.06); g.closePath(); g.fill();
    if (n) label(g, n, x, y - s * 0.56, '#fff8e1', s);
  },
  fish(g, x, y, s, n, turn = 0) {
    g.save(); g.translate(x, y); g.rotate(turn);
    g.fillStyle = '#ff9a78'; g.beginPath(); g.moveTo(s * 0.3, 0); g.lineTo(s * 0.62, -s * 0.24); g.lineTo(s * 0.54, 0); g.lineTo(s * 0.62, s * 0.24); g.closePath(); g.fill();
    g.fillStyle = '#ffd9b8'; g.beginPath(); g.ellipse(0, 0, s * 0.46, s * 0.27, 0, 0, TAU); g.fill();
    g.fillStyle = '#ff9a78'; g.beginPath(); g.ellipse(s * 0.02, s * 0.16, s * 0.36, s * 0.11, 0, 0, TAU); g.fill();
    blob(g, [[-s * 0.28, -s * 0.05, s * 0.05]], '#0c2a31');
    if (n) label(g, n, s * 0.05, 0, '#0c2a31', s);
    g.restore();
  },
  jelly(g, x, y, s, n, t = 0) {
    g.strokeStyle = '#ff8dbb'; g.lineWidth = s * 0.07; g.lineCap = 'round'; g.beginPath();
    for (let i = -2; i <= 2; i++) { const k = Math.sin(t * 2 + i) * s * 0.08; g.moveTo(x + i * s * 0.15, y); g.quadraticCurveTo(x + i * s * 0.15 + k, y + s * 0.25, x + i * s * 0.15 - k, y + s * (0.5 + (i % 2) * 0.06)); }
    g.stroke();
    g.fillStyle = '#ff4f94'; g.beginPath(); g.arc(x, y + s * 0.02, s * 0.42, Math.PI, 0); g.quadraticCurveTo(x, y + s * 0.2, x - s * 0.42, y + s * 0.02); g.fill();
    g.fillStyle = '#ffa3c8'; g.beginPath(); g.ellipse(x - s * 0.18, y - s * 0.24, s * 0.1, s * 0.05, -0.6, 0, TAU); g.fill();
    if (n) label(g, n, x + s * 0.03, y - s * 0.1, '#fff', s);
  },
};

function isle(x0, x1) {
  const top = base - xh;
  cx.fillStyle = '#c98a3c'; cx.beginPath(); cx.moveTo(x0 - cw, H); cx.quadraticCurveTo(x0 - cw * 0.2, top, x0 + cw * 0.3, top); cx.lineTo(x1 - cw * 0.3, top); cx.quadraticCurveTo(x1 + cw * 0.2, top, x1 + cw, H); cx.fill();
  cx.fillStyle = '#fff1c9'; cx.beginPath(); cx.moveTo(x0 - cw * 0.2, top + cw * 0.4); cx.quadraticCurveTo(x0, top - 1, x0 + cw * 0.3, top - 1); cx.lineTo(x1 - cw * 0.3, top - 1); cx.quadraticCurveTo(x1, top - 1, x1 + cw * 0.2, top + cw * 0.4);
  for (let x = x1; x > x0; x -= cw * 0.7) cx.quadraticCurveTo(x - cw * 0.2, top + cw * 0.55, x - cw * 0.5, top + cw * 0.22);
  cx.fill();
}
function cottage(x) {
  const y = base - xh;
  cx.fillStyle = '#fff8e1'; cx.fillRect(x, y - cw * 1.1, cw * 1.7, cw * 1.1);
  cx.fillStyle = '#f0d79c'; cx.fillRect(x + cw * 1.15, y - cw * 1.1, cw * 0.55, cw * 1.1);
  cx.fillStyle = '#0c2a31'; cx.fillRect(x + cw * 1.25, y - cw * 2.1, cw * 0.24, cw * 0.7);
  cx.fillStyle = '#0f6b78'; cx.beginPath(); cx.moveTo(x - cw * 0.22, y - cw * 1.05); cx.lineTo(x + cw * 0.5, y - cw * 1.9); cx.lineTo(x + cw * 1.2, y - cw * 1.9); cx.lineTo(x + cw * 1.92, y - cw * 1.05); cx.fill();
  cx.fillStyle = '#e3321f'; cx.fillRect(x + cw * 0.72, y - cw * 0.72, cw * 0.36, cw * 0.72);
  cx.fillStyle = '#0c2a31'; cx.fillRect(x + cw * 0.22, y - cw * 0.78, cw * 0.3, cw * 0.3);
}
function lighthouse(x, lit) {
  const y = base - xh, h = Math.min(cw * 3.6, y - 34), s = cw;
  if (lit) { cx.fillStyle = '#fffbe6cc'; cx.beginPath(); cx.moveTo(x, y - h - s * 0.2); cx.lineTo(x - W, y - h - s * 2.2); cx.lineTo(x - W, y - h + s * 1.4); cx.fill(); }
  const body = () => { cx.beginPath(); cx.moveTo(x - s * 0.62, y); cx.lineTo(x - s * 0.36, y - h); cx.lineTo(x + s * 0.36, y - h); cx.lineTo(x + s * 0.62, y); cx.closePath(); };
  body(); cx.fillStyle = '#fff8e1'; cx.fill();
  cx.save(); body(); cx.clip();
  cx.fillStyle = '#e3321f'; for (let i = 0; i < 3; i++) cx.fillRect(x - s, y - h * (0.28 + i * 0.32), s * 2, h * 0.16);
  cx.fillStyle = '#0c2a3126'; cx.fillRect(x + s * 0.12, y - h, s, h); cx.restore();
  cx.fillStyle = lit ? '#fff' : '#f3c25a'; cx.fillRect(x - s * 0.24, y - h - s * 0.42, s * 0.48, s * 0.42);
  cx.fillStyle = '#0c2a31'; cx.fillRect(x - s * 0.48, y - h - s * 0.04, s * 0.96, s * 0.1);
  cx.beginPath(); cx.moveTo(x - s * 0.36, y - h - s * 0.42); cx.quadraticCurveTo(x, y - h - s * 0.95, x + s * 0.36, y - h - s * 0.42); cx.fill();
}
function person(x, y, s, stride, wet) {
  cx.save(); cx.translate(x, y); if (wet) cx.rotate(wet);
  cx.strokeStyle = '#0c2a31'; cx.lineWidth = s * 0.1; cx.lineCap = 'round';
  cx.beginPath(); cx.moveTo(-s * 0.08, -s * 0.3); cx.lineTo(-s * 0.08 - stride * s * 0.16, -s * 0.03); cx.moveTo(s * 0.08, -s * 0.3); cx.lineTo(s * 0.08 + stride * s * 0.16, -s * 0.03); cx.stroke();
  const coat = () => { cx.beginPath(); cx.moveTo(-s * 0.12, -s * 0.78); cx.quadraticCurveTo(-s * 0.3, -s * 0.5, -s * 0.3, -s * 0.22); cx.lineTo(s * 0.3, -s * 0.22); cx.quadraticCurveTo(s * 0.28, -s * 0.5, s * 0.12, -s * 0.78); cx.closePath(); };
  coat(); cx.fillStyle = '#fff'; cx.fill(); cx.lineWidth = s * 0.05; cx.stroke();
  cx.save(); coat(); cx.clip(); cx.fillStyle = '#bfe0de'; cx.fillRect(-s * 0.4, -s, s * 0.27, s); cx.restore();
  blob(cx, [[0, -s * 0.92, s * 0.2]], '#b5673c');
  blob(cx, [[s * 0.09, -s * 0.91, s * 0.03]], '#0c2a31');
  cx.fillStyle = '#0f6b78'; cx.beginPath(); cx.moveTo(-s * 0.36, -s * 0.94); cx.quadraticCurveTo(-s * 0.2, -s * 1.04, -s * 0.17, -s * 1.1); cx.quadraticCurveTo(0, -s * 1.32, s * 0.17, -s * 1.1); cx.quadraticCurveTo(s * 0.2, -s * 1.03, s * 0.28, -s * 0.99); cx.closePath(); cx.fill();
  cx.strokeStyle = '#0c2a31'; cx.lineWidth = s * 0.07; cx.beginPath(); cx.moveTo(s * 0.1, -s * 0.6); cx.lineTo(s * 0.32, -s * 0.44 - stride * s * 0.06); cx.stroke();
  cx.restore();
}

function put(ch, x, y, alpha, rot) {
  const g = glyph(ch);
  cx.globalAlpha = alpha;
  if (rot) { cx.save(); cx.translate(x + cw / 2, y); cx.rotate(rot); cx.drawImage(g.img, -cw / 2 - g.ox, -g.oy, g.w, g.h); cx.restore(); }
  else cx.drawImage(g.img, x - g.ox, y - g.oy, g.w, g.h);
  cx.globalAlpha = 1;
}
const surface = p => (p.y ? A : xh);

function paint() {
  const lv = run.level, typed = input.value, cursor = run.len + typed.length;
  const goal = Math.min((run.len + typed.length * 0.4) * cw - W * 0.36, (lv.length + 5) * cw - W);
  cam = cam === null || still ? goal : cam + (goal - cam) * 0.09;
  cx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Sky, sun, far shores
  const sky = cx.createLinearGradient(0, 0, 0, base);
  sky.addColorStop(0, '#ffc933'); sky.addColorStop(1, '#ffe594');
  cx.fillStyle = sky; cx.fillRect(0, 0, W, H);
  blob(cx, [[W * 0.74 - cam * 0.02, base - H * 0.12, H * 0.3]], '#fff3bd');
  for (const [k, c, h, gap] of [[0.08, '#f7b53c', 0.2, 460], [0.2, '#ec9a35', 0.11, 330]]) {
    cx.fillStyle = c; cx.beginPath(); cx.moveTo(0, base + 9);
    for (let i = Math.floor(cam * k / gap) - 1; i * gap - cam * k < W + gap; i++) {
      const x = i * gap - cam * k, s = 0.6 + ((i * 7919 % 13 + 13) % 13) / 18;
      cx.lineTo(x, base + 9); cx.quadraticCurveTo(x + gap * 0.22, base - H * h * s * 1.7, x + gap * 0.46, base - H * h * s * 0.45); cx.quadraticCurveTo(x + gap * 0.66, base - H * h * s, x + gap * 0.9, base + 9);
    }
    cx.lineTo(W, base + 9); cx.fill();
  }

  // Open water
  const sea = cx.createLinearGradient(0, base, 0, H);
  sea.addColorStop(0, '#12959a'); sea.addColorStop(1, '#07505c');
  cx.fillStyle = sea; cx.beginPath(); cx.moveTo(0, H);
  for (let x = 0; x <= W + 12; x += 12) cx.lineTo(x, base + wave(x + cam));
  cx.lineTo(W + 12, H); cx.fill();

  isle(X(-9), X(-0.2)); cottage(X(-4.6));
  isle(X(lv.length + 0.2), X(lv.length + 12)); lighthouse(X(lv.length + 3.6), mode !== 'play' && walker.i === pts.length - 1 && R.bridged(run));

  // One dot per column ahead, so letters can be counted
  for (let c = Math.max(cursor, 0); c < lv.length && X(c) < W; c++) blob(cx, [[X(c + 0.5), base - 5 + wave(X(c + 0.5) + cam), c === cursor ? 0 : 2.5]], '#fff8e1');

  // Everything the letters can touch
  const byCol = {}; for (const l of letters) if (!l.loose) byCol[l.col] = l;
  const sway = still ? 0 : 1;
  const slot = c => ({ x: X(c + 0.5), l: byCol[c], landed: byCol[c] && T > byCol[c].born + 0.16, n: c >= run.len && c - run.len < 14 ? c - run.len + 1 : '' });
  for (let c = Math.max(0, Math.floor(cam / cw) - 1); c < lv.length && X(c) < W + cw; c++) {
    if (!lv.sky[c]) continue;
    const { x, l, landed, n } = slot(c), over = typed[c - run.len], fits = over && R.touch(lv, over, c);
    if (lv.sky[c] === 'bell') {
      const rung = landed && l.hit === 'bell', t = l ? T - l.born : 0;
      const top = base - A - cw * 0.2;
      draw.bell(cx, x, top, cw, n, rung, rung ? Math.sin(t * 11) * 0.5 * Math.exp(-t * 1.4) * sway : fits ? Math.sin(T * 9) * 0.12 * sway : Math.sin(T + c) * 0.03 * sway, top);
      if (rung && t < 0.8) { cx.strokeStyle = `rgba(227,50,31,${1 - t / 0.8})`; cx.lineWidth = 3; for (const s of [0, Math.PI]) { cx.beginPath(); cx.arc(x, top - cw * 0.5, cw * (0.6 + t), s - 0.6, s + 0.6); cx.stroke(); } }
    }
    if (lv.sky[c] === 'cloud') draw.cloud(cx, x + (fits ? Math.sin(T * 40) * 2 * sway : 0), base - A - cw * 0.12, cw, n);
  }

  // The bridge
  for (const l of letters) {
    const x = X(l.col); if (x < -cw * 2 || x > W + cw) continue;
    let a = T - l.born, y = 0, rot = 0, alpha = 1;
    if (a < 0) { y = -cw * 0.55; alpha = 0.5; } else if (a < 0.16) y = -cw * 0.55 * (1 - (a / 0.16) ** 2); else if (!still) y = Math.sin((a - 0.16) * 26) * cw * 0.07 * Math.exp(-(a - 0.16) * 9);
    if (l.sink !== null && T > l.sink) { const s = T - l.sink; y += cw * (0.6 * s + 5 * s * s); rot = s * (l.col % 2 ? 0.5 : -0.5); alpha = Math.max(0, 1 - s * (l.stung ? 2 : 0.7)); }
    else if (tideOn() && l.col < run.front + 2 && !still) y += Math.sin(T * 45 + l.col) * 1.6;
    put(l.ch, x, base + y, alpha, rot);
  }
  if (mode === 'play') {
    const ok = typed.length > 0 && !run.words.includes(typed) && R.isWord(dict, typed);
    [...typed].forEach((ch, i) => put(ch, X(run.len + i), base - cw * 0.55, ok ? 0.72 : 0.38));
    if (focused && (still || T % 1 < 0.6)) { cx.fillStyle = '#e3321f'; cx.fillRect(X(cursor) + cw * 0.12, base - xh - cw * 0.1, 3, xh); }
  }
  if (tideOn()) tideWave(X(run.front + 1));

  // Near water, thin enough to see hanging letters through
  cx.fillStyle = 'rgba(15,138,143,.42)'; cx.beginPath(); cx.moveTo(0, H);
  for (let x = 0; x <= W + 12; x += 12) cx.lineTo(x, base + cw * 0.12 + wave(x * 1.3 + cam * 1.15 + 90, 1.3));
  cx.lineTo(W + 12, H); cx.fill();
  cx.strokeStyle = 'rgba(255,248,225,.55)'; cx.lineWidth = 2; cx.beginPath();
  for (let x = 0; x <= W + 12; x += 12) cx.lineTo(x, base + cw * 0.12 + wave(x * 1.3 + cam * 1.15 + 90, 1.3));
  cx.stroke();

  for (let c = Math.max(0, Math.floor(cam / cw) - 1); c < lv.length && X(c) < W + cw; c++) {
    if (!lv.sea[c]) continue;
    const { x, l, landed, n } = slot(c);
    if (lv.sea[c] === 'fish') {
      if (landed && l.hit === 'fish') { if (!l.sink) draw.fish(cx, x, base + D + cw * 0.3, cw, '', -Math.PI / 2 + Math.sin(T * 7) * 0.2 * Math.exp(-(T - l.born) * 0.7) * sway + Math.PI); }
      else draw.fish(cx, x + Math.sin(T * 0.9 + c) * cw * 0.08 * sway, base + D + cw * 0.05, cw, n);
    }
    if (lv.sea[c] === 'jelly') draw.jelly(cx, x, base + D * 0.88 + Math.sin(T * 1.2 + c) * cw * 0.05 * sway, cw, n, T * sway);
  }

  const air = walker.t < 1;
  person(X(walker.x), base - walker.y, cw * 0.86, air ? Math.sin(walker.t * Math.PI) : 0, walker.wet || 0);
  for (const b of bits) blob(cx, [[X(b.x), base + b.y * cw, b.r * cw]], b.c);
  for (const b of bolts) {
    const x = X(b.col + 0.5), y0 = base - A - cw * 0.3, y1 = base - xh * 0.4;
    cx.strokeStyle = '#fff'; cx.lineWidth = 5; cx.lineJoin = 'round'; cx.beginPath(); cx.moveTo(x, y0);
    for (let i = 1; i < 5; i++) cx.lineTo(x + (i % 2 ? 1 : -1) * cw * 0.2, y0 + (y1 - y0) * i / 5);
    cx.lineTo(x, y1); cx.stroke();
  }
  if (paused()) {
    cx.fillStyle = '#07505cb3'; cx.fillRect(0, 0, W, H);
    cx.fillStyle = '#fff8e1'; cx.font = `800 ${W < 600 ? 18 : 26}px "Azeret Mono", monospace`; cx.textAlign = 'center'; cx.fillText('Paused. Tap to carry on.', W / 2, H / 2);
  }
}
function tideWave(x) {
  if (x < -cw * 2) return;
  const y = h => base - A * h;
  cx.fillStyle = '#0d7a82'; cx.beginPath(); cx.moveTo(-9, H); cx.lineTo(-9, y(0.3));
  cx.quadraticCurveTo(x - cw * 2.4, y(0.3), x - cw * 0.9, y(0.85)); cx.quadraticCurveTo(x - cw * 0.2, y(1.2), x + cw * 0.75, y(0.86));
  cx.quadraticCurveTo(x - cw * 0.05, y(0.84), x - cw * 0.05, y(0.42)); cx.quadraticCurveTo(x, y(0.1), x + cw * 0.7, y(-0.05)); cx.lineTo(x + cw * 0.7, H); cx.fill();
  cx.strokeStyle = '#fff8e1'; cx.lineWidth = cw * 0.11; cx.lineCap = 'round'; cx.beginPath();
  cx.moveTo(x - cw * 0.9, y(0.85)); cx.quadraticCurveTo(x - cw * 0.2, y(1.2), x + cw * 0.75, y(0.86)); cx.stroke();
  blob(cx, [[x + cw * 0.72, y(0.84), cw * 0.13], [x + cw * 0.5, y(0.8), cw * 0.1], [x + cw * 0.9, y(0.74), cw * 0.07]], '#fff8e1');
}

// ---------- time ----------
const tideOn = () => run.level.pace > 0 && !save.calm && run.words.length > 0;
const paused = () => mode === 'play' && tideOn() && !focused && !R.bridged(run);
function step(dt) {
  T += dt;
  queue = queue.filter(q => (q.at <= T ? (q.fn(), false) : true));
  if (mode === 'play' && tideOn()) {
    R.tick(run, dt);
    for (const l of letters) if (l.sink === null && l.col <= run.front) { l.sink = T; splash(l.col + 0.5, 5); }
  }
  letters = letters.filter(l => l.sink === null || T - l.sink < 1.4);
  for (const b of bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 16 * dt; }
  bits = bits.filter(b => b.y < (b.dot ? 0.4 : 0.1));
  bolts = bolts.filter(b => T - b.t < 0.22);

  const from = pts[walker.i], to = pts[walker.i + 1];
  if (mode === 'fall') { walker.vy = (walker.vy || -cw * 3) + cw * 22 * dt; walker.y -= walker.vy * dt; walker.wet = (walker.wet || 0) + dt * 4; return; }
  if (walker.t >= 1 && to && T >= to.ready && mode === 'play') walker.t = 0;
  if (walker.t < 1 && to) {
    walker.t = Math.min(1, walker.t + dt / Math.max(0.085, 0.2 - (pts.length - walker.i) * 0.008));
    const k = walker.t;
    walker.x = from.x + (to.x - from.x) * k;
    walker.y = surface(from) + (surface(to) - surface(from)) * k + 4 * k * (1 - k) * cw * 0.42;
    if (k === 1) walker.i++;
  } else { walker.x = from.x; walker.y = surface(from); }
  if (mode !== 'play') return;
  const on = pts[walker.i].col;
  if (tideOn() && on >= 0 && on <= run.front) {
    mode = 'fall'; walker.vy = 0; sfx.plop(); later(0.25, () => splash(walker.x, 18)); later(1, () => finish(false));
  } else if (R.bridged(run) && walker.i === pts.length - 1) { mode = 'won'; sfx.win(); later(1.1, () => finish(true)); }
}
let last = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!paused()) step(dt);
  paint();
  const l = run.level.length;
  $('done').style.width = Math.max(0, Math.min(100, walker.x / l * 100)) + '%';
  $('tide').style.width = tideOn() ? Math.max(0, Math.min(100, run.front / l * 100)) + '%' : '0';
  requestAnimationFrame(frame);
}

// ---------- controls ----------
function suggest() {
  if (mode !== 'play') return;
  input.value = R.suggest(run);
  if (tideOn()) run.front = Math.min(run.front + 2, Math.max(run.front, run.len - 2));
  say(tideOn() ? `Try “${input.value}”. The tide came two letters closer while you asked.` : `Try “${input.value}”. Press space to lay it.`);
}
input.addEventListener('input', () => {
  focused = true;
  ac ||= window.AudioContext && new AudioContext();
  const raw = input.value;
  if (mode !== 'play') { input.value = ''; return; }
  if (raw.includes('?')) { input.value = ''; suggest(); return; }
  const go = /\s/.test(raw.trimStart());
  input.value = raw.toLowerCase().replace(/[^a-z]/g, '');
  if (go) lay();
});
$('form').addEventListener('submit', e => { e.preventDefault(); lay(); input.focus({ preventScroll: true }); });
$('hint').onclick = () => { suggest(); input.focus({ preventScroll: true }); };
$('again').onclick = () => { begin(run.level.n); input.focus({ preventScroll: true }); };
for (const k of ['calm', 'sound']) { $(k).checked = save[k]; $(k).onchange = e => { save[k] = e.target.checked; keep(); if (mode === 'play') input.focus({ preventScroll: true }); }; }
input.onfocus = () => {
  focused = true;
  // On a phone the keyboard covers half the page, so bring the sea and the input up above it.
  if (W < 600) setTimeout(() => document.querySelector('.hud').scrollIntoView({ block: 'start' }), 250);
};
// Typing anywhere on the page goes to the bridge.
addEventListener('keydown', e => {
  if (mode === 'play' && /^[a-z?]$/i.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey && document.activeElement !== input) input.focus({ preventScroll: true });
});
input.onblur = () => { focused = false; };
cv.onclick = () => input.focus({ preventScroll: true });

const KEYS = [
  ['bell', [...R.TALL].join(' '), 'Tall letters reach the bells.'],
  ['fish', [...R.HANG].join(' '), 'Hanging letters hook the fish.'],
  ['cloud', 'No tall letters', 'Clouds strike them and break the bridge.'],
  ['jelly', 'No hanging letters', 'Jellyfish sting them. Small letters are safe everywhere.'],
];
function drawKey() {
  $('key').replaceChildren(...KEYS.map(([kind, head, text]) => {
    const li = document.createElement('li'), c = canvas(128, 128), d = document.createElement('div'), b = document.createElement('b');
    c.style.width = c.style.height = '64px'; c.setAttribute('aria-hidden', 'true');
    const g = c.getContext('2d'); g.scale(2, 2);
    g.fillStyle = kind === 'bell' || kind === 'cloud' ? '#ffd45c' : '#12959a'; g.beginPath(); g.arc(32, 32, 32, 0, TAU); g.fill();
    draw[kind](g, kind === 'fish' ? 28 : 32, { bell: 53, cloud: 44, fish: 32, jelly: 32 }[kind], 42, '');
    b.textContent = head; d.append(b, text); li.append(c, d);
    return li;
  }));
}

const watch = new ResizeObserver(() => { if (cv.parentNode.clientWidth !== W) resize(); });
Promise.race([document.fonts.load(FONT, 'abcdefghijklmnopqrstuvwxyz'), new Promise(r => setTimeout(r, 2500))]).catch(() => {}).then(() => {
  resize(); drawKey(); begin(save.at); drawLog(); loadDict();
  watch.observe(cv.parentNode);
  addEventListener('resize', () => resize());
  document.fonts.ready.then(() => resize());
  last = performance.now(); requestAnimationFrame(frame);
});
}
