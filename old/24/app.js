'use strict';
/* יומית: משמרות ורווחים. Everything is kept on the phone, under names that start with "yomit." */
const VERSION = 24;
const KEY = 'yomit.data', KEY_OLD = 'yomit.before', KEY_BACKUP = 'yomit.backup', KEY_BROKEN = 'yomit.broken';
const KEY_DRAFT = 'yomit.draft', KEY_PASS = 'yomit.pass', KEY_PASSOK = 'yomit.passok', KEY_ALWAYS = 'yomit.always', KEY_TRIES = 'yomit.tries', KEY_LATER = 'yomit.installlater';
const KEY_GUIDE = 'yomit.guide', KEY_INSTALLED = 'yomit.installed';
const KEY_CODE = 'yomit.code', KEY_NOCODE = 'yomit.nocode';
const RATE = 45, WAGE_BAD = 'השכר לשעה לא נכון. כתוב מספר, למשל 45.';
const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const NUMBERS = ['אפס', 'אחת', 'שתיים', 'שלוש', 'ארבע', 'חמש', 'שש', 'שבע', 'שמונה', 'תשע', 'עשר', 'אחת עשרה', 'שתים עשרה'];
const ICONS = {
  days: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M8 3v4M16 3v4',
  sum: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  team: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-6 7-6s7 2 7 6M17 4a4 4 0 0 1 0 7M18 15c3 .6 4 3 4 6',
  more: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4v6M8 14v6', phone: 'M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM12 7v7M9 11.500l3 3 3-3',
  share: 'M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2', addbox: 'M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zM12 8v8M8 12h8', dots: 'M12 5v.01M12 12v.01M12 19v.01',
  pin: 'M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12zM12 11.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
  plus: 'M12 5v14M5 12h14', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  right: 'M9 5l7 7-7 7', left: 'M15 5l-7 7 7 7', edit: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3', bell: 'M12 4l9 16H3zM12 10v4M12 17v.01',
};

/* ---------- small helpers ---------- */
const $ = (id) => document.getElementById(id);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICONS[name]); s.append(p);
  return s;
}
const pad = (n) => String(n).padStart(2, '0');
const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => isoOf(new Date());
const dateOf = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const goodDate = (s) => typeof s === 'string' && /^20\d\d-\d\d-\d\d$/.test(s) && isoOf(dateOf(s)) === s;
const dayName = (iso) => { const d = dateOf(iso); return `יום ${DAYS[d.getDay()]}, ${d.getDate()} ב${MONTHS[d.getMonth()]}`.replace('יום שבת', 'שבת'); };
const monthName = (m) => `${MONTHS[+m.slice(5) - 1]} ${m.slice(0, 4)}`;
function moveMonth(m, by) {
  const to = isoOf(new Date(+m.slice(0, 4), +m.slice(5) - 1 + by, 1)).slice(0, 7);
  return to < '2020-01' || to > '2099-12' ? m : to;
}
/* Text that people type: no invisible or direction-changing characters, no endless spaces, no half emoji at the end. */
const tidy = (v, max = 60) => (typeof v === 'string' ? [...v.slice(0, 2000).replace(/\s+/gu, ' ').replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, '').trim()].slice(0, max).join('') : '');
const readable = (s) => /[\p{L}\p{N}]/u.test(s);

/* Money is counted in whole agorot, so sums never drift. */
const pay = (min, rate) => Math.round(min * Math.round(rate * 100) / 60);
const money = (agorot) => `\u2066₪${(agorot / 100).toLocaleString('en-US', { minimumFractionDigits: agorot % 100 ? 2 : 0, maximumFractionDigits: 2 })}\u2069`;
const clock = (min) => `\u2066${Math.floor(min / 60)}:${pad(min % 60)}\u2069`;
function hoursInWords(min) {
  const hr = Math.floor(min / 60), m = min % 60;
  const part = { 0: '', 15: ' ורבע', 30: ' וחצי' }[m];
  if (!hr) return m === 30 ? 'חצי שעה' : m === 15 ? 'רבע שעה' : `${m} דקות`;
  if (part === undefined) return `${hr === 1 ? 'שעה' : hr === 2 ? 'שעתיים' : `${NUMBERS[hr] || hr} שעות`} ו-${m} דקות`;
  if (hr === 1) return m ? `שעה${part}` : 'שעה אחת';
  if (hr === 2) return `שעתיים${part}`;
  return `${NUMBERS[hr] || hr}${part} שעות`;
}
/* A number that was typed: "45", "45.5", "45,5", "1,200", "₪800". An empty field is null and nonsense is NaN. */
function typed(text) {
  let t = String(text).replace(/[\s₪\p{Cf}]/gu, '');
  t = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
  if (!t) return null;
  return /^\d{1,6}(\.\d{1,2})?$/.test(t) ? Number(t) : NaN;
}

let toastTimer;
function toast(text) {
  if (H.on) return; /* while the app is stopped only one sentence is shown */
  const el = $('toast');
  /* An open window covers the whole page, so the message has to sit inside it. */
  ([...document.querySelectorAll('dialog[open]:not(.closing)')].pop() || document.body).append(el);
  el.textContent = text; void el.offsetWidth; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3400);
}

/* ---------- what is kept ---------- */
/* Rebuilds everything field by field, so a damaged or foreign file can't break the app. */
function clean(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.shifts) || !Array.isArray(raw.workers) || !Array.isArray(raw.places)) return null;
  const text = tidy, seen = new Set();
  /* Two things with the same id would be changed together, so the second one gets a new id. */
  const id = (v) => { const ok = typeof v === 'string' && /^[\w-]{1,40}$/.test(v) && !seen.has(v) ? v : uid(); seen.add(ok); return ok; };
  const num = (v, max, or) => (typeof v === 'number' && v >= 0 && v <= max ? v : or);
  const checks = (list) => (Array.isArray(list) ? list : []).filter((c) => c && text(c.text)).map((c) => ({ id: id(c.id), kind: text(c.kind, 10), row: typeof c.row === 'string' ? c.row : null, text: text(c.text, 300) }));
  const obj = (list) => list.filter((x) => x && typeof x === 'object');
  const places = obj(raw.places).map((p) => ({ id: id(p.id), name: text(p.name) || 'בלי שם', note: text(p.note, 120), gone: p.gone === true, checks: checks(p.checks) }));
  const workers = obj(raw.workers).map((w) => ({ id: id(w.id), name: text(w.name) || 'בלי שם', rate: num(w.rate, 9999, RATE), gone: w.gone === true }));
  const known = new Map([places, workers].map((list) => [list, new Set(list.map((x) => x.id))]));
  const has = (list, v) => (known.get(list).has(v) ? v : null);
  const shifts = obj(raw.shifts).filter((s) => goodDate(s.date)).map((s) => ({
    id: id(s.id), date: s.date, placeId: has(places, s.placeId), tip: num(s.tip, 999999, null), checks: checks(s.checks),
    rows: obj(Array.isArray(s.rows) ? s.rows : []).map((r) => ({ id: id(r.id), workerId: has(workers, r.workerId), min: Math.round(num(r.min, 1440, 0)), rate: num(r.rate, 9999, RATE) })),
  }));
  return { v: 1, places, workers, shifts };
}
const blank = () => ({ v: 1, places: [], workers: [], shifts: [] });
/* RULES THAT KEEP THE DATA SAFE. Every version must follow them:
   1. The names KEY and the database "yomit" never change, and an update never deletes or empties them.
   2. Only save() writes KEY. It never puts an empty list over shifts that another window saved.
   3. Every save is also copied to a second place, with one copy for each day. If KEY is missing or damaged, it is filled from there. */
let state = blank(), fresh = false;
let known = null; /* the text that this window last read or wrote */
const parsed = (text) => { try { return clean(JSON.parse(text)); } catch { return null; } };
const isEmpty = (d) => !d || (!d.shifts.length && !d.workers.length && !d.places.length);
const read = (key) => { if (DEMO) return FAKE.get(key) ?? null; try { return localStorage.getItem(keyOf(key)); } catch { return null; } };

/* The second place. */
async function copies(mode, work) {
  if (DEMO) throw new Error('demo');
  const db = await new Promise((ok, no) => {
    const r = indexedDB.open(TRY ? 'yomit.try' : 'yomit', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('copies');
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked'));
    setTimeout(() => no(new Error('slow')), 4000);
  });
  try {
    return await new Promise((ok, no) => {
      const t = db.transaction('copies', mode), q = work(t.objectStore('copies'));
      t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error);
    });
  } finally { db.close(); }
}
function mirror() {
  if (isEmpty(state) || !known) return Promise.resolve();
  const item = { saved: Date.now(), shifts: state.shifts.length, text: known };
  return copies('readwrite', (s) => {
    s.put(item, 'latest'); s.put(item, today());
    const q = s.getAllKeys();
    q.onsuccess = () => q.result.filter(goodDate).sort().slice(0, -14).forEach((k) => s.delete(k));
    return q;
  }).catch(() => { /* the main copy is saved anyway */ });
}

function load() {
  const raw = read(KEY);
  if (raw === null) return false;
  const data = parsed(raw);
  if (!data) { write(KEY_BROKEN, raw); return false; }
  state = data; known = raw;
  return true;
}
/* Used when the app opens: the main copy, and if there is none, the second one. */
async function openData() {
  if (load()) return;
  const damaged = read(KEY) !== null;
  let copy = null;
  try { copy = parsed((await copies('readonly', (s) => s.get('latest')))?.text); } catch { /* there is no second copy */ }
  if (copy) { state = copy; save(true); setTimeout(() => toast('המשמרות שוחזרו מהעותק האוטומטי'), 900); }
  else if (damaged) setTimeout(() => toast('המידע השמור היה פגום. אפשר לשחזר מקובץ גיבוי.'), 900);
  else fresh = read(KEY_NOCODE) === null;
}
/* Another window of the app saved something since we last looked: keep the changes of both. */
function merge(base, mine, theirs) {
  if (isEmpty(theirs)) return mine;
  const out = { v: 1 }, same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const k of ['places', 'workers', 'shifts']) {
    const [b, m, t] = [base, mine, theirs].map((d) => new Map((d?.[k] || []).map((x) => [x.id, x])));
    out[k] = [];
    for (const id of new Set([...t.keys(), ...m.keys()])) {
      const x = m.get(id), y = t.get(id), old = b.get(id);
      if (x && y) out[k].push(old && same(x, old) ? y : x);
      else if (x) { if (k !== 'shifts' || !old || !same(x, old)) out[k].push(x); }
      else if (!old || !same(y, old)) out[k].push(y);
    }
  }
  return out;
}
function save(replace) {
  if (DEMO) return false;
  try {
    const now = localStorage.getItem(keyOf(KEY));
    if (!replace && now !== null && now !== known) { const theirs = parsed(now); if (theirs) state = merge(parsed(known), state, theirs); }
    const text = JSON.stringify(state);
    localStorage.setItem(keyOf(KEY), text); known = text; fresh = false;
    mirror();
    return true;
  } catch { toast('לא הצלחתי לשמור בטלפון. עשה גיבוי לקובץ עכשיו.'); return false; }
}
const write = (key, value) => { if (DEMO) { if (value === null) FAKE.delete(key); else FAKE.set(key, value); return true; } try { if (value === null) localStorage.removeItem(keyOf(key)); else localStorage.setItem(keyOf(key), value); return true; } catch { return false; } };

const worker = (id) => state.workers.find((w) => w.id === id);
const place = (id) => state.places.find((p) => p.id === id);
/* Two workers with the same name are told apart by the number that each one has on the server. */
const workerLabel = (w) => { if (state.workers.filter((x) => !x.gone && sameName(x.name, w.name)).length < 2) return w.name; const id = whoIs()[w.id], n = serverPeople().find((p) => p.id === id)?.num; return n ? `${w.name} (עובד ${n})` : w.name; };
const workerName = (id) => { const w = worker(id); return w ? workerLabel(w) : 'בלי שם'; };
const placeName = (id) => place(id)?.name || 'בלי מקום';

function sums(shifts) {
  const out = { wages: 0, tips: 0, min: 0, workers: new Map(), places: new Map() };
  for (const s of shifts) {
    const tip = Math.round((s.tip || 0) * 100);
    let here = tip;
    out.tips += tip;
    for (const r of s.rows) {
      const p = pay(r.min, r.rate), w = out.workers.get(r.workerId) || { min: 0, pay: 0 };
      w.min += r.min; w.pay += p; out.workers.set(r.workerId, w);
      out.wages += p; out.min += r.min; here += p;
    }
    out.places.set(s.placeId, (out.places.get(s.placeId) || 0) + here);
  }
  out.all = out.wages + out.tips;
  return out;
}
/* Everything that is marked "לבדוק". A row without a name is always on the list. */
function shiftChecks(s) {
  return [...s.checks.map((c) => ({ ...c, shift: s })),
    ...s.rows.filter((r) => !r.workerId).map((r) => ({ id: `name-${r.id}`, kind: 'name', row: r.id, shift: s, text: `חסר שם של עובד: ${clock(r.min)} שעות, ${money(pay(r.min, r.rate))}. מי עבד?` }))];
}
const allChecks = () => [...state.places.filter((p) => !p.gone).flatMap((p) => p.checks.map((c) => ({ ...c, place: p }))),
  ...[...state.shifts].sort((a, b) => a.date.localeCompare(b.date)).flatMap(shiftChecks)];
function approve(check) {
  const owner = check.shift || check.place;
  owner.checks = owner.checks.filter((c) => c.id !== check.id);
}

/* ---------- the back button of the phone ---------- */
/* Every screen or window that is open is a layer, and has one step in the browser's history. Back closes the top one.
   The arrow on the screen, the button of the phone and the swipe of the iPhone all do the same thing: they call back() of the top layer. */
const layers = [], KEY_RETURN = 'yomit.return';
const goBack = () => layers.at(-1)?.back();
const backButton = (press = goBack) => h('button', { type: 'button', class: 'back', onclick: press }, icon('right'), 'חזרה');
/* After the test world the app starts again, and nothing in the history moves until the same screens are open once more. */
let hold = false;
let depth = Number(history.state?.y) || 0, moving = 0;
history.scrollRestoration = 'manual';
/* Runs after everything that happens in one click, so closing one window and opening another changes nothing. */
let syncTimer;
function sync() { clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, 0); }
function syncNow() {
  if (moving || hold) return;
  while (depth < layers.length) { depth++; history.pushState({ y: depth }, ''); }
  if (depth > layers.length) {
    moving = setTimeout(() => { moving = 0; depth = Number(history.state?.y) || 0; }, 1000);
    history.go(layers.length - depth);
  }
}
window.addEventListener('popstate', (e) => {
  /* The link with the code was opened while the app is already open: start again, so the code is used. */
  if (/^#(k=|t)/.test(location.hash) || (location.hash === '#demo') !== DEMO) { location.reload(); return; }
  const to = Number(e.state?.y) || 0;
  if (moving) { clearTimeout(moving); moving = 0; depth = to; sync(); return; }
  const steps = Math.min(depth - to, layers.length);
  depth = to;
  for (let i = 0; i < steps; i++) { const before = layers.length; layers.at(-1).back(); if (layers.length >= before) break; }
  sync();
});
/* shown() is for a window that has to be up to date when the one above it closes. */
const dropLayer = (layer) => { const i = layers.indexOf(layer); if (i >= 0) { layers.splice(i, 1); if (i === layers.length) layers.at(-1)?.shown?.(); } sync(); };

/* ---------- windows ---------- */
function sheet(title, body, canClose) {
  const head = h('h1', { tabindex: '-1', autofocus: true }, title);
  const el = h('dialog', { closedby: 'none' }, h('div', { class: 'sheet-top' }, backButton(() => tryClose()), head), body);
  const close = () => {
    dropLayer(layer);
    if (el.classList.contains('closing')) return;
    document.body.append($('toast'));
    el.classList.add('closing');
    setTimeout(() => { el.close(); el.remove(); }, 190);
  };
  const tryClose = () => {
    const ok = canClose ? canClose() : true;
    if (ok === true) close(); else Promise.resolve(ok).then((yes) => yes && close());
  };
  const layer = { back: tryClose, shut: close };
  el.addEventListener('cancel', (e) => { if (e.target === el) { e.preventDefault(); tryClose(); } });
  el.addEventListener('close', () => { if (el.contains($('toast'))) document.body.append($('toast')); dropLayer(layer); el.remove(); });
  el.addEventListener('click', (e) => { if (e.target === el && e.clientY < el.getBoundingClientRect().top) tryClose(); });
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); tryClose(); }
    if (e.key === 'Enter' && e.target.matches('input:not([type=file])')) { e.preventDefault(); e.target.blur(); }
  });
  document.body.append(el); el.showModal(); head.focus();
  layers.push(layer); sync(); raiseHalt();
  return { el, close, tryClose, layer };
}
function ask(title, text, yes, danger) {
  return new Promise((done) => {
    const win = sheet(title, h('div', {}, h('p', {}, text),
      h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, onclick: () => { done(true); win.close(); } }, yes),
      h('button', { class: 'btn plain', onclick: () => { done(false); win.close(); } }, 'ביטול')), () => { done(false); return true; });
  });
}

/* ---------- screens ---------- */
const TITLES = { sidur: 'סידור עבודה', home: 'יומית', days: 'כל המשמרות', sum: 'סיכום חודשי', more: 'הגדרות' };
let tab = 'home', month = today().slice(0, 7), installEvent = null;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const inMonth = () => state.shifts.filter((s) => s.date.startsWith(month));

function draw(still) {
  const main = $('main');
  main.className = still ? 'still' : '';
  main.replaceChildren(...{ home: homeScreen, days: daysScreen, sum: sumScreen, more: teamShell ? teamMoreScreen : moreScreen, sidur: sidurScreen }[tab]().filter(Boolean));
  drawHead();
}
/* The main screen has nothing to go back to, so there the picture is shown instead of the arrow. */
function drawHead() {
  document.querySelector('header').replaceChildren(layers.some((l) => l.screen) ? backButton() : h('img', { src: 'icon-192.png', alt: '', width: '42', height: '42' }), h('h1', { id: 'title' }, TITLES[tab]));
}
/* Each screen remembers the one before it, with its month and the place it was scrolled to. "again" opens the window that was open there. */
function go(to, again) {
  if (to === 'home') { for (const l of layers.filter((x) => x.screen)) layers.splice(layers.indexOf(l), 1); }
  else if (to !== tab) {
    const from = { tab, month, y: window.scrollY }, layer = { screen: true, back: () => {
      dropLayer(layer); tab = from.tab; month = from.month; draw(); window.scrollTo(0, from.y); again?.();
    } };
    layers.push(layer);
  }
  tab = to; draw(); window.scrollTo(0, 0); sync();
}

/* ---------- home ---------- */
const people = (shifts) => { const rows = shifts.flatMap((s) => s.rows); return new Set(rows.filter((r) => r.workerId).map((r) => r.workerId)).size + rows.filter((r) => !r.workerId).length; };
const stat = (name, value) => h('div', {}, h('span', {}, name), h('b', {}, value));
function homeScreen() {
  const now = today(), hour = new Date().getHours();
  const day = state.shifts.filter((s) => s.date === now), t = sums(day);
  const sofar = state.shifts.filter((s) => s.date.startsWith(now.slice(0, 7)) && s.date <= now), m = sums(sofar);
  const show = (to) => () => { month = now.slice(0, 7); go(to); };
  const tile = (name, sub, pic, open, cls = '') => h('button', { class: `tile glass ${cls}`, onclick: open }, icon(pic), h('span', {}, h('strong', {}, name), h('small', {}, sub)));
  return [
    h('section', { class: 'hello' }, h('h2', {}, hour < 5 ? 'לילה טוב' : hour < 12 ? 'בוקר טוב' : hour < 18 ? 'צהריים טובים' : 'ערב טוב'), h('p', {}, dayName(now))),
    installBanner(), knockCard(), newsCard(),
    h('button', { class: 'sum-card glass', onclick: () => (day.length === 1 ? openShift(day[0]) : show('days')()) },
      h('span', { class: 'sum-name' }, 'היום'),
      day.length ? h('span', { class: 'split' }, stat('עבדו', String(people(day))), stat('שעות', clock(t.min)), stat('הרווחנו', money(t.all))) : h('span', { class: 'none' }, 'עוד לא נרשמה משמרת היום')),
    h('button', { class: 'sum-card glass', onclick: show('sum') },
      h('span', { class: 'sum-name' }, `${MONTHS[+now.slice(5, 7) - 1]} עד עכשיו`), h('strong', {}, money(m.all)),
      h('span', { class: 'split' }, stat('שעות', clock(m.min)), stat('עבודה', money(m.wages)), stat('טיפים', money(m.tips)))),
    teamOn() && bossPhone() && toSend().any ? h('button', { class: 'card glass alert', onclick: async () => { openTeam(); await loadTeam(); if (isBoss()) openSend(); } }, icon('share'), h('span', {}, h('b', {}, 'יש שעות שעוד לא בשרת'), h('small', {}, 'הן יעברו רק אם תאשר')), icon('left')) : null,
    state.shifts.length || read(KEY_MODE) === 'team' ? null : h('section', { class: 'card glass alert' }, h('h2', {}, 'חסרות המשמרות מדצמבר?'), h('p', {}, 'אפשר להחזיר אותן עם הקוד שבסוף הקישור.'), h('button', { class: 'btn', onclick: openCode }, 'להחזיר את המשמרות')),
    h('div', { class: 'tiles' },
      tile('משמרת חדשה', 'לרשום מי עבד, כמה שעות וכמה טיפ', 'plus', () => { month = now.slice(0, 7); openShift(null); }, 'wide main'),
      tile('משמרות ושעות', 'משמרות שנרשמו, סיכום חודשי והעברה לשרת', 'days', openHours, 'wide'),
      teamOn() && topPhone() ? tile('סיכום עובדים', 'שעות, שכר וטיפים של כל עובד, לפי שבוע או חודש', 'sum', async () => { openTeam(); await loadTeam(); if (isBoss()) openPay(); }, 'wide') : null,
      teamOn() ? tile('סידור עבודה', 'מי עובד מתי, ומי לקח איזו משמרת', 'team', openTeam, 'wide') : null,
      tile('הגדרות', 'גיבוי, סיסמה, התקנה והתנתקות', 'more', show('more'), 'wide')),
    checksBanner(), backupBanner(), reportTile()];
}
const topPhone = () => { bossPhone(); return isBoss(); };
const bossPhone = () => { try { const d = JSON.parse(read(KEY_TEAMLAST)).data; T.data ||= d; return d.me.role === 'manager'; } catch { return false; } };
/* Chrome tells us when the app can be installed. The iPhone never does, so there we explain how. */
function installBanner() {
  if (NEXT) return null; /* the icon belongs to the regular version */
  if (standalone() || (read(KEY_INSTALLED) && !installEvent) || Date.now() - (Number(read(KEY_LATER)) || 0) < 7 * 864e5 || !(installEvent || apple)) return null;
  return h('section', { class: 'card glass alert install' }, h('div', { class: 'top' }, icon('phone'), h('span', {}, h('b', {}, 'להתקין את יומית בטלפון?'), h('small', {}, 'יהיה לה אייקון במסך הבית, כמו כל אפליקציה'))),
    h('div', { class: 'pair' }, h('button', { class: 'btn', onclick: install }, 'התקנה'), h('button', { class: 'btn', onclick: () => { write(KEY_LATER, String(Date.now())); draw(true); } }, 'לא עכשיו')));
}
/* Returns true if the person agreed to install. */
async function install() {
  if (!installEvent) { openGuide(); return false; }
  const e = installEvent; installEvent = null;
  let yes = false;
  try { await e.prompt(); yes = (await e.userChoice).outcome === 'accepted'; if (!yes) write(KEY_LATER, String(Date.now())); } catch { toast('ההתקנה לא נפתחה. אפשר להתקין מהתפריט של כרום.'); }
  if (ready || teamShell) draw(true);
  return yes;
}

/* ---------- how to install ---------- */
const agent = navigator.userAgent;
const phone = apple ? 'iphone' : /Android/.test(agent) ? 'android' : 'other';
/* Pages that open inside other apps, and other browsers, can't always install, and each keeps its own shifts. */
const wrongBrowser = phone === 'iphone' ? /CriOS|FxiOS|EdgiOS|OPiOS|GSA|FBAN|FBAV|Instagram|Line\//.test(agent) || !/Safari/.test(agent)
  : phone === 'android' && (/SamsungBrowser|Firefox|EdgA|OPR|; wv\)|FBAN|FBAV|Instagram/.test(agent) || !/Chrome/.test(agent));
let linkCode = null, guideDraw = null;
async function isInstalled() {
  if (standalone()) { write(KEY_INSTALLED, '1'); return true; }
  if (read(KEY_INSTALLED) && !installEvent) return true;
  if (!navigator.getInstalledRelatedApps) return false;
  try { return (await Promise.race([navigator.getInstalledRelatedApps(), new Promise((r) => setTimeout(() => r([]), 1200))])).length > 0; } catch { return false; }
}
/* Small drawings of what is seen on the phone. The place to press has a pulsing ring. */
const ghost = (n) => Array.from({ length: n }, () => h('i', { class: 'ghost' }));
const drawing = (...kids) => h('div', { class: 'drawing', 'aria-hidden': 'true' }, ...kids);
const step = (n, text, more, pic) => h('li', { class: 'step' }, h('b', { class: 'num' }, String(n)), h('div', {}, h('strong', {}, text), more ? h('small', {}, more) : null, pic));
function guideSteps(kind) {
  /* Chrome puts the three dots on the left when the phone is in Hebrew or Arabic, and on the right in other languages. */
  const dir = /^(he|iw|ar|fa)/i.test(navigator.language) ? 'rtl' : 'ltr';
  if (kind === 'iphone') return [
    step(1, 'לחץ על כפתור השיתוף', 'ריבוע עם חץ למעלה, בתחתית המסך. לא רואה אותו? לחץ קודם על שלוש הנקודות.', drawing(h('div', { class: 'page' }, ghost(2)), h('div', { class: 'bar bottom' }, icon('right'), icon('left'), h('span', { class: 'press-here' }, icon('share')), icon('days')))),
    step(2, 'בחר "הוסף למסך הבית"', 'אם לא רואים, גלול קצת למטה.', drawing(h('div', { class: 'menu' }, ghost(1), h('span', { class: 'press-here row-here' }, 'הוסף למסך הבית', icon('addbox')), ghost(1)))),
    step(3, 'לחץ "הוסף" למעלה', 'האייקון של יומית יופיע במסך הבית.', drawing(h('div', { class: 'bar', dir }, h('i', { class: 'ghost' }), h('span', { class: 'press-here word' }, 'הוסף')), h('div', { class: 'page app' }, h('img', { src: 'icon-192.png', alt: '', width: '46', height: '46' }), 'יומית')))];
  return [
    step(1, 'לחץ על שלוש הנקודות', 'למעלה, בפינה של כרום.', drawing(h('div', { class: 'bar', dir }, h('i', { class: 'address', dir: 'ltr' }, 'liortv.github.io'), h('span', { class: 'press-here' }, icon('dots'))), h('div', { class: 'page' }, ghost(2)))),
    step(2, 'בחר "הוסף למסך הבית"', 'לפעמים כתוב "התקנת האפליקציה".', drawing(h('div', { class: 'menu' }, ghost(1), h('span', { class: 'press-here row-here' }, icon('phone'), 'הוסף למסך הבית'), ghost(1)))),
    step(3, 'לחץ "התקנה"', 'האייקון של יומית יופיע במסך הבית.', drawing(h('div', { class: 'page app' }, h('img', { src: 'icon-192.png', alt: '', width: '46', height: '46' }), 'יומית', h('span', { class: 'press-here word' }, 'התקנה'))))];
}
/* Shown on the first visit, and from the settings. The promise ends when the window is closed. */
function openGuide(kind = phone, preview = false) {
  const box = h('div', {});
  const win = sheet('יומית במסך הבית', box), forTeam = teamShell || tab === 'sidur', link = forTeam ? teamLink() : null;
  const seen = () => { write(KEY_GUIDE, '1'); write(KEY_LATER, String(Date.now())); };
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(hereLink() + (forTeam ? linkOf(link) : linkCode ? `#k=${linkCode}` : '')); toast('הקישור הועתק'); } catch { toast('ההעתקה לא הצליחה. פתח שוב את הקישור שקיבלת.'); }
  };
  guideDraw = () => {
    const own = state.shifts.some((s) => !/^s\d+$/.test(s.id)), last = h('button', { class: 'btn', onclick: () => { seen(); win.close(); } }, 'אחר כך');
    const top = h('div', { class: 'guide-top' }, h('img', { src: 'icon-192.png', alt: '', width: '72', height: '72' }), h('p', {}, 'ככה יומית נפתחת בלחיצה אחת, כמו כל אפליקציה בטלפון.'));
    const parts = standalone() && !preview ? [h('p', { class: 'fine' }, 'יומית כבר מותקנת בטלפון הזה.')]
      : installEvent && !preview ? [h('button', { class: 'btn primary big', onclick: async () => { seen(); if (await install()) win.close(); else guideDraw?.(); } }, 'התקן')]
      : kind === 'other' ? [h('p', { class: 'fine' }, 'פתח את הקישור בטלפון, ושם יופיע ההסבר המתאים.')]
      : [wrongBrowser && kind === phone && !preview ? h('div', { class: 'check' }, h('b', {}, kind === 'iphone' ? 'קודם פותחים בספארי' : 'קודם פותחים בכרום'), h('p', {}, kind === 'iphone' ? 'העתק את הקישור, פתח את ספארי והדבק אותו למעלה.' : 'העתק את הקישור, פתח את כרום והדבק אותו למעלה.'), h('button', { class: 'btn primary', onclick: copyLink }, 'העתקת הקישור')) : null,
        h('ol', { class: 'guide' }, ...guideSteps(kind)),
        /* The iPhone gives the installed app a storage of its own, so it has to be opened with the code once more. */
        kind === 'iphone' && forTeam ? h('div', { class: 'check' }, h('b', {}, 'אחרי ההתקנה'), h('p', {}, 'פתח את יומית מהאייקון, לחץ "סידור עבודה", והקלד שם את השם והקוד שקיבלת.'), link?.code ? h('p', {}, `השם: ${link.name}`) : null, link?.code ? h('p', { class: 'code', dir: 'ltr' }, niceCode(link.code)) : null)
        : kind === 'iphone' ? h('div', { class: 'check' }, h('b', {}, 'בפתיחה הראשונה מהאייקון'), h('p', {}, 'באייפון האפליקציה שבמסך הבית מתחילה מחדש: בוחרים סיסמה ומקלידים את הקוד', linkCode ? ':' : ' שבסוף הקישור.'), linkCode ? h('p', { class: 'code', dir: 'ltr' }, linkCode) : null,
          own ? h('p', {}, 'משמרות שהוספת כאן לא עוברות לבד. עשה קודם גיבוי בהגדרות, ושחזר אותו באפליקציה.') : null) : null];
    box.replaceChildren(...[top, ...parts, last].filter(Boolean));
  };
  guideDraw();
  return new Promise((done) => win.el.addEventListener('close', () => { guideDraw = null; seen(); if ((ready || teamShell) && !document.querySelector('dialog[open]')) draw(true); done(); }));
}

const monthBar = () => h('div', { class: 'month glass' },
  h('button', { 'aria-label': 'החודש הקודם', onclick: () => { month = moveMonth(month, -1); draw(); } }, icon('right')),
  h('strong', { 'aria-live': 'polite' }, monthName(month)),
  h('button', { 'aria-label': 'החודש הבא', onclick: () => { month = moveMonth(month, 1); draw(); } }, icon('left')));
const hero = (t, name = 'סך הכל בחודש') => h('section', { class: 'hero glass' }, h('span', {}, name), h('strong', {}, money(t.all)),
  h('div', { class: 'split' },
    h('div', {}, h('span', {}, 'שעות'), h('b', {}, clock(t.min))),
    h('div', {}, h('span', {}, 'עבודה'), h('b', {}, money(t.wages))),
    h('div', {}, h('span', {}, 'טיפים'), h('b', {}, money(t.tips)))));
const line = (name, middle, amount, cls = '') => h('div', { class: `line ${cls}` }, h('span', {}, name), h('small', {}, middle), h('b', {}, amount));

function checksBanner() {
  const n = allChecks().length;
  return n ? h('button', { class: 'card glass alert', onclick: openChecks }, icon('bell'), h('span', {}, h('b', {}, n === 1 ? 'דבר אחד לבדוק' : `${n} דברים לבדוק`), h('small', {}, 'לחץ כדי לראות ולתקן')), icon('left')) : null;
}
function backupBanner() {
  if (!state.shifts.length) return null;
  const last = Number(read(KEY_BACKUP)) || 0;
  if (!last) { write(KEY_BACKUP, String(Date.now() - 7 * 864e5)); return null; }
  return Date.now() - last > 14 * 864e5 ? h('button', { class: 'card glass', onclick: () => go('more') }, icon('more'), h('span', {}, h('b', {}, 'כדאי לעשות גיבוי'), h('small', {}, 'כדי שלא יאבד כלום'))) : null;
}
function dayCard(date, shifts) {
  const t = sums(shifts);
  const workers = shifts.length > 1 ? [...t.workers].map(([id, w]) => line(workerName(id), clock(w.min), money(w.pay))) : null;
  return h('section', { class: 'card glass' },
    h('div', { class: 'top' }, h('h2', {}, dayName(date)), h('strong', {}, money(t.all))),
    shifts.map((s) => h('button', { class: 'shift', onclick: () => openShift(s) },
      h('div', { class: 'shift-place' }, icon('pin'), placeName(s.placeId), shiftChecks(s).length ? h('span', { class: 'tag' }, 'לבדוק') : null, h('small', {}, 'עריכה')),
      s.rows.map((r) => line(workerName(r.workerId), `${clock(r.min)} שעות`, money(pay(r.min, r.rate)))),
      line('טיפ', '', s.tip === null ? 'לא נרשם' : money(Math.round(s.tip * 100))))),
    workers ? h('div', { class: 'shift' }, h('b', {}, 'סיכום היום לכל עובד'), workers) : null,
    h('p', { class: 'sums' }, `עבודה ${money(t.wages)} + טיפים ${money(t.tips)} = ${money(t.all)}`), addToDay(date));
}
const addToDay = (date) => h('button', { class: 'btn plus', onclick: () => openShift(null, null, { date }) }, icon('plus'), 'הוסף משמרת');
function daysScreen() {
  const list = inMonth(), byDate = new Map();
  for (const s of [...list].sort((a, b) => b.date.localeCompare(a.date))) byDate.set(s.date, [...(byDate.get(s.date) || []), s]);
  const now = today();
  return [monthBar(), checksBanner(),
    now.startsWith(month) && !byDate.has(now) ? h('section', { class: 'card glass' }, h('h2', {}, `היום, ${dayName(now)}`), h('p', {}, 'עוד לא נרשמה משמרת.'), addToDay(now)) : null,
    ...[...byDate].map(([d, s]) => dayCard(d, s)),
    list.length ? null : h('section', { class: 'empty glass' }, h('h2', {}, 'אין משמרות בחודש הזה'), h('p', {}, 'לחץ על "משמרת חדשה" כדי להוסיף.')),
    h('button', { class: 'add', onclick: () => openShift(null) }, icon('plus'), 'משמרת חדשה')];
}
function sumScreen() {
  const list = inMonth(), t = sums(list);
  if (!list.length) return [monthBar(), h('section', { class: 'empty glass' }, h('h2', {}, 'אין משמרות בחודש הזה'), h('p', {}, 'אפשר לעבור לחודש אחר עם החצים.'))];
  const days = new Set(list.map((s) => s.date)).size;
  return [monthBar(), hero(t),
    h('section', { class: 'card glass' }, h('h2', {}, 'לפי עובד'),
      [...t.workers].sort((a, b) => b[1].pay - a[1].pay).map(([id, w]) => line(workerName(id), `${clock(w.min)} שעות`, money(w.pay))),
      line('סך טיפים', '', money(t.tips)), line('סך הכל', '', money(t.all), 'total')),
    h('section', { class: 'card glass' }, h('h2', {}, 'לפי מקום'), h('p', {}, `עבודה וטיפים, ${days === 1 ? 'יום עבודה אחד' : `${days} ימי עבודה`}`),
      [...t.places].sort((a, b) => b[1] - a[1]).map(([id, sum]) => line(placeName(id), '', money(sum)))),
    checksBanner()];
}
/* A button in a menu: its name, and under it a small line that says what it does. */
const menuRow = (title, sub, open, cls = '', off = false) => h('button', { class: `item ${cls}`, disabled: off, onclick: () => open() }, h('span', {}, title, h('small', {}, sub)), icon('left'));
const item = (title, sub, open, tag) => h('button', { class: 'item', onclick: open }, h('span', {}, title, ' ', tag ? h('i', { class: 'tag' }, 'לבדוק') : null, h('small', {}, sub)), icon('edit'));
/* A menu is a window with everything that belongs together. What is opened from it comes back to it. */
const wideTile = (name, sub, pic, open, cls = '') => h('button', { class: `tile glass wide ${cls}`, onclick: () => open() }, icon(pic), h('span', {}, h('strong', {}, name), h('small', {}, sub)));
const why1 = (text) => h('small', {}, text); /* the small line inside a button */
function openHours() {
  const box = h('div', { class: 'tiles menu-tiles' }), to = (screen) => () => { win.close(); month = today().slice(0, 7); go(screen, openHours); };
  const fill = () => box.replaceChildren(...[wideTile('משמרות שנרשמו', 'לראות ולתקן ימים קודמים', 'days', to('days')), wideTile('סיכום חודשי', 'כמה כל עובד הרוויח בחודש', 'sum', to('sum')),
    teamOn() && isTop(lastRole()) ? wideTile('העברת שעות לשרת', sendHint(), 'share', async () => { await loadTeam(); if (isBoss() && !T.offline) openSend(); else toast(why(T.offline ? 'net' : 'manager')); }) : null].filter(Boolean));
  const win = sheet('משמרות ושעות', h('div', {}, box, h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
  win.layer.shown = fill; fill();
}
/* Where the hours are written, the list of the phone is shown, and it is the same as the one on the server. Without the hours, straight from the server. */
function openPlaces() {
  const box = h('div', {}); let error = '';
  const fill = () => {
    const list = (onPhone() ? state.places : T.places || []).filter((p) => !p.gone);
    box.replaceChildren(error ? h('p', { class: 'error' }, error) : '', h('p', {}, list.length ? 'לחץ על מקום כדי לשנות או למחוק.' : 'עוד אין מקומות.'), list.length ? h('section', { class: 'card glass' }, list.map((p) => item(p.name, p.note, () => (onPhone() ? openPlace(p) : farPlace(p, load)), p.checks?.length))) : '');
  };
  const load = async () => { fill(); const r = await syncPlaces(); error = r?.error && r.error !== 'manager' ? (onPhone() && r.error === 'net' ? 'אין אינטרנט. מה שתשנה יישמר בטלפון, ויעבור לשרת אחר כך.' : why(r.error)) : ''; if (win.el.isConnected) fill(); };
  const win = sheet('מקומות העבודה', h('div', {}, h('button', { class: 'btn primary', onclick: () => (onPhone() ? openPlace(null) : farPlace(null, load)) }, '+ מקום חדש', why1('שם, וגם כתובת אם רוצים')), box, h('p', {}, 'הרשימה משותפת למתכנת ולמנהל.'), h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
  win.layer.shown = load; load();
}
/* A place on the server only, for whoever came just for the schedule. */
function farPlace(p, done) {
  const name = h('input', { type: 'text', id: 'f-name', maxlength: '60', autocomplete: 'off' }), note = h('input', { type: 'text', id: 'f-note', maxlength: '120', autocomplete: 'off' }), error = h('p', { class: 'error', role: 'alert' });
  name.value = p?.name || ''; note.value = p?.note || '';
  const send = async (b, gone) => {
    if (!readable(tidy(name.value))) { error.textContent = 'צריך לכתוב שם.'; return; }
    b.disabled = true; const r = await call('place_save', { p_token: teamToken(), p_id: p?.id || null, p_name: gone ? p.name : tidy(name.value), p_note: gone ? p.note : tidy(note.value, 120), p_gone: gone }); b.disabled = false;
    if (r.error) { error.textContent = why(r.error); return; }
    win.close(); toast(gone ? 'נמחק' : 'נשמר'); done();
  };
  const win = sheet(p ? 'עריכת מקום' : 'מקום חדש', h('div', {}, h('label', { for: 'f-name' }, 'שם המקום'), name, h('label', { for: 'f-note' }, 'כתובת או הערה (לא חובה)'), note, error,
    h('button', { class: 'btn primary', onclick: (e) => send(e.currentTarget, false) }, 'שמירה'),
    p ? h('button', { class: 'btn danger', onclick: async (e) => { const b = e.currentTarget; if (await ask(`למחוק את ${p.name}?`, 'המשמרות שכבר נרשמו שם יישארו. המקום רק לא יופיע במשמרות חדשות.', 'כן, למחוק', true)) send(b, true); } }, 'מחיקה') : null,
    h('button', { class: 'btn plain', onclick: () => win.close() }, 'ביטול')));
}
function moreScreen() {
  const last = Number(read('yomit.backup.real')) || 0;
  /* Android phones don't always know that a backup is JSON, so files of an unknown kind can be picked too. */
  const restore = h('input', { type: 'file', accept: '.json,.txt,application/json,text/plain,application/octet-stream', 'aria-label': 'שחזור מקובץ', onchange: (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) restoreFile(f); } });
  const always = read(KEY_ALWAYS) === '1';
  return [
    h('section', { class: 'card glass' }, h('h2', {}, 'גיבוי'),
      h('p', {}, last ? `גיבוי אחרון: ${dayName(isoOf(new Date(last)))}` : 'עוד לא נעשה גיבוי. המשמרות שמורות בטלפון הזה.'),
      menuRow('שמירת גיבוי לקובץ', 'קובץ עם כל השמות והסכומים, לשמור אצלך', downloadBackup),
      canShareFile() ? menuRow('שליחת הגיבוי', 'בוואטסאפ או במייל. שלח רק לעצמך או למשפחה', shareBackup) : null,
      menuRow('עותקים אוטומטיים', 'הטלפון שומר לבד עותק מכל יום, 14 ימים אחורה', openCopies),
      h('div', { class: 'btn file' }, 'שחזור מקובץ', restore), h('p', {}, 'מחזיר את המשמרות מקובץ גיבוי ששמרת.'),
      read(KEY_OLD) ? menuRow('ביטול השחזור', 'חזרה למה שהיה לפני השחזור האחרון', undoRestore) : null),
    h('section', { class: 'card glass' }, h('h2', {}, 'סיסמה'),
      h('button', { class: 'item', role: 'switch', 'aria-checked': String(always), onclick: () => { write(KEY_ALWAYS, always ? null : '1'); draw(true); } },
        h('span', {}, 'לבקש סיסמה בכל כניסה', h('small', {}, always ? 'פועל' : 'כבוי. הטלפון זוכר את הסיסמה')), h('i', { class: 'switch' })),
      menuRow('שינוי הסיסמה', 'הסיסמה שפותחת את יומית בטלפון הזה', changePass)),
    h('section', { class: 'card glass' }, h('h2', {}, 'התקנה במסך הבית'),
      installEvent && !standalone() ? menuRow('התקנת האפליקציה', 'מוסיף את יומית למסך הבית', install) : null,
      menuRow('איך להתקין', 'הסבר קצר, צעד אחרי צעד', () => openGuide())),
    h('section', { class: 'card glass' }, h('h2', {}, 'המשמרות מדצמבר'), menuRow('להחזיר עם קוד', 'אם חסרות משמרות מההתחלה: הקוד נמצא בסוף הקישור', openCode)),
    h('p', { class: 'version' }, `יומית, גרסה ${VERSION}. ${teamOn() ? 'שעות ושכר עוברים לשרת רק אחרי אישור.' : 'המידע נשמר רק בטלפון.'}`), accountCard()];
}

/* ---------- editing a shift ---------- */
/* What is being typed is kept too, so nothing is lost if the phone closes the app in the middle. */
function openShift(shift, unsaved, start = {}) {
  const isNew = !shift;
  const lastShift = [...state.shifts].sort((a, b) => b.date.localeCompare(a.date))[0];
  const livePlaces = () => state.places.filter((p) => !p.gone);
  const draft = unsaved || (shift ? JSON.parse(JSON.stringify(shift)) : {
    id: uid(), date: start.date || (start.workerId || today().startsWith(month) ? today() : `${month}-01`), tip: null, checks: [],
    rows: worker(start.workerId) ? [{ id: uid(), workerId: start.workerId, min: 300, rate: worker(start.workerId).rate }] : [],
    placeId: place(lastShift?.placeId)?.gone === false ? lastShift.placeId : livePlaces()[0]?.id || null,
  });
  const before = unsaved ? JSON.stringify(shift) : JSON.stringify(draft);
  const dirty = () => JSON.stringify(draft) !== before;
  const keep = () => write(KEY_DRAFT, dirty() ? JSON.stringify({ id: shift?.id || null, draft }) : null);
  const box = h('div', {}), places = h('div', { class: 'chips' }), rows = h('div', {}), adders = h('div', { class: 'chips' }), checks = h('div', {});
  const total = h('strong', {}), split = h('span', {}), error = h('p', { class: 'error', role: 'alert' });
  const date = h('input', { type: 'date', id: 'f-date', min: '2020-01-01', max: '2099-12-31', onchange: () => { draft.date = date.value; keep(); } });
  date.value = draft.date;
  const tip = h('input', { type: 'text', inputmode: 'decimal', id: 'f-tip', placeholder: 'כמה טיפ היה?', autocomplete: 'off', oninput: () => { draft.tip = typed(tip.value); count(); } });
  tip.value = draft.tip === null ? '' : draft.tip;

  function count() {
    error.textContent = ''; keep();
    const t = sums([{ ...draft, tip: draft.tip || 0, rows: draft.rows.map((r) => ({ ...r, rate: r.rate || 0 })) }]);
    total.textContent = money(t.all); split.textContent = `עבודה ${money(t.wages)}, טיפ ${money(t.tips)}`;
  }
  function drawPlaces() {
    const list = state.places.filter((p) => !p.gone || p.id === draft.placeId);
    places.replaceChildren(...list.map((p) => h('button', { 'aria-pressed': String(p.id === draft.placeId), onclick: () => { draft.placeId = p.id; drawPlaces(); keep(); } }, p.name)),
      h('button', { onclick: () => openPlace(null, (p) => { draft.placeId = p.id; drawPlaces(); keep(); }) }, '+ מקום חדש'));
  }
  function rowBox(r) {
    const words = h('p', { class: 'words' }), out = h('output', {});
    const hour = h('select', { 'aria-label': 'שעות', onchange: () => set(+hour.value * 60 + +minute.value) }, Array.from({ length: 25 }, (_, i) => h('option', { value: String(i) }, String(i))));
    const minute = h('select', { 'aria-label': 'דקות', onchange: () => set(+hour.value * 60 + +minute.value) });
    const show = () => {
      const m = r.min % 60, list = Array.from({ length: 12 }, (_, i) => i * 5);
      if (!list.includes(m)) list.push(m);
      minute.replaceChildren(...list.sort((a, b) => a - b).map((x) => h('option', { value: String(x) }, pad(x))));
      hour.value = String(Math.floor(r.min / 60)); minute.value = String(m);
      words.textContent = hoursInWords(r.min); out.textContent = money(pay(r.min, r.rate || 0)); count();
    };
    const set = (min) => { r.min = Math.max(0, Math.min(1440, min)); show(); };
    const rate = h('input', { type: 'text', inputmode: 'decimal', id: `rate-${r.id}`, autocomplete: 'off', oninput: () => { r.rate = typed(rate.value); show(); } });
    rate.value = r.rate;
    const who = h('select', { 'aria-label': 'עובד', onchange: () => {
      const had = r.workerId; r.workerId = who.value || null;
      if (had && r.workerId) { r.rate = worker(r.workerId).rate; rate.value = r.rate; }
      drawAdders(); show();
    } }, r.workerId ? null : h('option', { value: '' }, 'בחר עובד'),
    state.workers.filter((w) => !w.gone || w.id === r.workerId).map((w) => h('option', { value: w.id }, workerLabel(w))));
    who.value = r.workerId || '';
    show();
    const el = h('div', { class: 'row' },
      h('div', { class: 'row-top' }, who, h('button', { 'aria-label': 'הסרת העובד מהמשמרת', onclick: () => { draft.rows = draft.rows.filter((x) => x !== r); el.remove(); drawAdders(); count(); } }, icon('trash'))),
      h('div', { class: 'time' }, h('button', { 'aria-label': 'חצי שעה פחות', onclick: () => set(r.min - 30) }, '−'), hour, h('b', {}, ':'), minute, h('button', { 'aria-label': 'חצי שעה יותר', onclick: () => set(r.min + 30) }, '+')),
      words, h('div', { class: 'row-foot' }, h('label', { for: `rate-${r.id}` }, '₪ לשעה'), rate, out));
    return el;
  }
  function add(w) {
    const r = { id: uid(), workerId: w.id, min: draft.rows.at(-1)?.min ?? 300, rate: w.rate };
    draft.rows.push(r); rows.append(rowBox(r)); drawAdders();
  }
  function drawAdders() {
    const used = new Set(draft.rows.map((r) => r.workerId));
    /* The quickest way: the same people and hours as last time. */
    const again = isNew && !draft.rows.length ? (lastShift?.rows || []).filter((r) => worker(r.workerId)?.gone === false) : [];
    adders.replaceChildren(...(again.length ? [h('button', { class: 'again', onclick: () => {
      for (const r of again) { const copy = { ...r, id: uid(), rate: worker(r.workerId).rate }; draft.rows.push(copy); rows.append(rowBox(copy)); }
      drawAdders();
    } }, `כמו בפעם הקודמת: ${again.map((r) => workerName(r.workerId)).join(', ')}`)] : []),...state.workers.filter((w) => !w.gone && !used.has(w.id)).map((w) => h('button', { onclick: () => add(w) }, `+ ${workerLabel(w)}`)),
      ...notOnPhone().map((p) => h('button', { onclick: () => openRate(p, add) }, `+ ${nameTag(p)}`)));
  }
  function drawChecks() {
    checks.replaceChildren(...draft.checks.map((c) => h('div', { class: 'check' }, h('span', { class: 'tag' }, 'לבדוק'), h('p', {}, c.text),
      h('button', { class: 'btn', onclick: () => { draft.checks = draft.checks.filter((x) => x !== c); drawChecks(); keep(); } }, 'בדקתי, זה נכון'))));
  }
  async function store() {
    const fail = (t) => { error.textContent = t; };
    if (!goodDate(draft.date)) return fail('צריך לבחור תאריך.');
    if (!draft.placeId) return fail('צריך לבחור מקום עבודה.');
    if (!draft.rows.length && !draft.tip) return fail('צריך להוסיף לפחות עובד אחד.');
    if (draft.rows.some((r) => r.min === 0)) return fail('יש עובד עם 0 שעות.');
    if (draft.rows.some((r) => r.rate === null || !(r.rate <= 9999))) return fail('השכר לשעה לא נכון. כתוב מספר, למשל 45.');
    if (draft.tip !== null && !(draft.tip <= 999999)) return fail('הטיפ לא נכון. כתוב מספר, למשל 800.');
    if (draft.date !== shift?.date && dateOf(draft.date) - new Date() > 31 * 864e5 && !await ask('התאריך רחוק', `בחרת ${dayName(draft.date)} ${draft.date.slice(0, 4)}. זה נכון?`, 'כן, זה נכון')) return undefined;
    /* What was corrected no longer needs checking. */
    const old = shift ? JSON.parse(before) : null;
    draft.checks = draft.checks.filter((c) => {
      const row = draft.rows.find((r) => r.id === c.row), was = old?.rows.find((r) => r.id === c.row);
      if (c.kind === 'tip') return draft.tip === null;
      if (c.kind === 'date') return draft.date === old?.date;
      if (c.row) return !!row && row.rate === was?.rate && row.min === was?.min;
      return true;
    });
    const previous = state.shifts;
    state.shifts = isNew ? [...previous, draft] : previous.map((s) => (s.id === shift.id ? draft : s));
    if (!save()) { state.shifts = previous; return undefined; }
    write(KEY_DRAFT, null);
    month = draft.date.slice(0, 7); win.close(); draw(true); toast(`נשמר: ${dayName(draft.date)}`);
    return undefined;
  }
  async function remove() {
    if (!await ask('למחוק את המשמרת?', `${dayName(shift.date)}, ${placeName(shift.placeId)}. אי אפשר לבטל את זה.`, 'כן, למחוק', true)) return;
    state.shifts = state.shifts.filter((s) => s.id !== shift.id); save(); write(KEY_DRAFT, null); win.close(); draw(true); toast('המשמרת נמחקה');
  }
  drawPlaces(); drawAdders(); drawChecks(); rows.append(...draft.rows.map(rowBox)); count();
  box.append(checks, h('label', { for: 'f-date' }, 'תאריך'), date, h('div', { class: 'label' }, 'מקום'), places,
    h('div', { class: 'label' }, 'מי עבד וכמה שעות'), rows, h('div', { class: 'label' }, 'הוספת עובד למשמרת'), adders,
    teamOn() ? h('p', { class: 'hint' }, `חסר מישהו? עובד חדש מוסיפים במקום אחד: סידור עבודה, למטה, עובדים.`) : null,
    h('label', { for: 'f-tip' }, 'טיפ של היום (₪)'), tip,
    isNew ? null : h('button', { class: 'btn danger', onclick: remove }, 'מחיקת המשמרת'),
    h('div', { class: 'foot' }, h('div', { class: 'top' }, split, total), error,
      h('div', { class: 'pair' }, h('button', { class: 'btn primary', onclick: store }, 'שמירה'), h('button', { class: 'btn', onclick: () => win.tryClose() }, 'סגירה'))));
  /* box may hold a null text node when there is no delete button */
  [...box.childNodes].forEach((n) => n.nodeType === 3 && n.remove());
  const win = sheet(isNew ? 'משמרת חדשה' : 'עריכת משמרת', box, () => !dirty() || ask('לצאת בלי לשמור?', 'השינויים שעשית לא יישמרו.', 'לצאת בלי לשמור', true).then((yes) => { if (yes) write(KEY_DRAFT, null); return yes; }));
}
function resumeDraft() {
  let kept = null;
  try { kept = JSON.parse(read(KEY_DRAFT)); } catch { /* damaged; it is dropped below */ }
  const shift = state.shifts.find((s) => s.id === kept?.id) || null;
  const draft = kept?.draft && (shift || !kept.id) ? clean({ places: state.places, workers: state.workers, shifts: [kept.draft] })?.shifts[0] : null;
  if (!draft) { write(KEY_DRAFT, null); return; }
  openShift(shift, draft); toast('המשכנו מאיפה שעצרת. לא לשכוח לשמור.');
}

/* ---------- workers and places ---------- */
/* Only for a worker that is on this phone and not on the server. Everyone else is in "כל העובדים", and a new one is added in openAdd (team.js). */
function openWorker(w) {
  const name = h('input', { type: 'text', id: 'f-name', maxlength: '60', autocomplete: 'off' }), rate = h('input', { type: 'text', inputmode: 'decimal', id: 'f-rate', autocomplete: 'off' });
  const error = h('p', { class: 'error', role: 'alert' });
  name.value = w.name; rate.value = w.rate;
  const store = () => {
    const n = tidy(name.value), r = typed(rate.value);
    if (!readable(n)) { error.textContent = 'צריך לכתוב שם.'; return; }
    if (state.workers.some((x) => !x.gone && x !== w && x.name === n)) { error.textContent = 'כבר יש עובד בשם הזה.'; return; }
    if (r === null || !(r <= 9999)) { error.textContent = WAGE_BAD; return; }
    w.name = n; w.rate = r; save(); win.close(); draw(true); toast('נשמר');
  };
  const remove = async () => {
    if (!await ask(`להוריד את ${w.name} מהרשימה?`, 'המשמרות שכבר נרשמו והסכומים שלהן יישארו. השם רק לא יופיע במשמרות חדשות.', 'כן, להוריד', true)) return;
    w.gone = true; save(); win.close(); draw(true); toast('ירד מהרשימה');
  };
  const win = sheet('עריכת עובד', h('div', {}, h('label', { for: 'f-name' }, 'שם'), name, h('label', { for: 'f-rate' }, 'שכר לשעה (₪)'), rate,
    h('p', {}, 'שכר חדש ישפיע על משמרות חדשות. במשמרת שכבר נרשמה משנים את השכר בתוך המשמרת.'), error,
    h('button', { class: 'btn primary', onclick: store }, 'שמירה'), h('button', { class: 'btn danger', onclick: remove }, 'להוריד מהרשימה'),
    h('button', { class: 'btn plain', onclick: () => win.close() }, 'ביטול')));
}
function openPlace(p, then) {
  const name = h('input', { type: 'text', id: 'f-name', maxlength: '60', autocomplete: 'off' }), note = h('input', { type: 'text', id: 'f-note', maxlength: '120', autocomplete: 'off' });
  const error = h('p', { class: 'error', role: 'alert' });
  name.value = p?.name || ''; note.value = p?.note || '';
  const store = () => {
    const n = tidy(name.value), about = tidy(note.value, 120);
    if (!readable(n)) { error.textContent = 'צריך לכתוב שם.'; return; }
    if (state.places.some((x) => !x.gone && x !== p && x.name === n)) { error.textContent = 'כבר יש מקום בשם הזה.'; return; }
    const item = p || { id: uid(), gone: false, checks: [] };
    if (p && (p.name !== n || p.note !== about)) item.checks = [];
    item.name = n; item.note = about;
    if (!p) state.places.push(item);
    save(); win.close(); draw(true); then?.(item); if (!then) toast('נשמר'); syncPlaces();
  };
  const remove = async () => {
    const used = state.shifts.some((s) => s.placeId === p.id);
    if (!await ask(`למחוק את ${p.name}?`, used ? 'המשמרות שכבר נרשמו שם יישארו. המקום רק לא יופיע במשמרות חדשות.' : 'המקום יימחק מהרשימה.', 'כן, למחוק', true)) return;
    if (used || kept(KEY_PLACES)[p.id]) p.gone = true; else state.places = state.places.filter((x) => x !== p);
    save(); win.close(); draw(true); toast('נמחק'); syncPlaces();
  };
  const checks = h('div', {}, (p?.checks || []).map((c) => h('div', { class: 'check' }, h('span', { class: 'tag' }, 'לבדוק'), h('p', {}, c.text))));
  const win = sheet(p ? 'עריכת מקום' : 'מקום חדש', h('div', {}, checks, h('label', { for: 'f-name' }, 'שם המקום'), name, h('label', { for: 'f-note' }, 'כתובת או הערה (לא חובה)'), note, error,
    h('button', { class: 'btn primary', onclick: store }, 'שמירה'), p ? h('button', { class: 'btn danger', onclick: remove }, 'מחיקה') : null,
    h('button', { class: 'btn plain', onclick: () => win.close() }, 'ביטול')));
}

/* ---------- things to check ---------- */
function openChecks() {
  const list = h('div', {});
  const fill = () => {
    const all = allChecks();
    if (!all.length) { win?.close(); toast('הכול נבדק'); return; }
    list.replaceChildren(...all.map((c) => h('div', { class: 'check' }, h('b', {}, c.shift ? dayName(c.shift.date) : `מקום: ${c.place.name}`), h('p', {}, c.text),
      h('div', { class: c.kind === 'name' ? '' : 'pair' }, h('button', { class: 'btn', onclick: () => { if (c.shift) openShift(c.shift); else openPlace(c.place); } }, 'לתקן'),
        c.kind === 'name' ? '' : h('button', { class: 'btn', onclick: () => { approve(c); save(); draw(true); fill(); } }, c.kind === 'tip' ? 'לא היה טיפ' : 'זה נכון')))));
  };
  let win = null;
  fill();
  win = sheet('לבדוק', h('div', {}, list, h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה'))); win.layer.shown = fill;
}

/* ---------- backup ---------- */
const backupText = () => JSON.stringify({ app: 'yomit', saved: new Date().toISOString(), data: state });
const backupFile = (ext, type) => new File([backupText()], `yomit-backup-${today()}.${ext}`, { type });
function canShareFile() { try { return !!navigator.canShare?.({ files: [new File(['x'], 'x.txt', { type: 'text/plain' })] }); } catch { return false; } }
function backedUp(text) { write(KEY_BACKUP, String(Date.now())); write('yomit.backup.real', String(Date.now())); draw(true); toast(text); }
function downloadBackup() {
  const url = URL.createObjectURL(backupFile('json', 'application/json'));
  const a = h('a', { href: url, download: `yomit-backup-${today()}.json` });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  backedUp(apple ? 'הגיבוי מוכן. שמור אותו ב"קבצים".' : 'הגיבוי נשמר בתיקיית ההורדות של הטלפון');
}
async function shareBackup() {
  try { await navigator.share({ files: [backupFile('txt', 'text/plain')] }); backedUp('הגיבוי נשלח'); }
  catch (e) { if (e.name !== 'AbortError') toast('השליחה לא הצליחה. נסה "שמירת גיבוי לקובץ".'); }
}
async function restoreFile(file) {
  let data = null;
  try { if (file.size < 2e7) { const j = JSON.parse(await file.text()); if (j?.app === 'yomit') data = clean(j.data); } } catch { /* handled below */ }
  if (!data) { toast('זה לא קובץ גיבוי של יומית'); return; }
  if (!await ask('לשחזר מהקובץ?', `בקובץ יש ${data.shifts.length} משמרות. הן יחליפו את ${state.shifts.length} המשמרות שבטלפון.`, 'כן, לשחזר')) return;
  replaceAll(data);
}
function replaceAll(data) {
  write(KEY_OLD, JSON.stringify(state));
  const old = state; state = data;
  if (!save(true)) { state = old; return; }
  draw(true); toast('השחזור הצליח');
}
async function openCopies() {
  let list = [];
  try {
    const keys = (await copies('readonly', (s) => s.getAllKeys())).filter(goodDate).sort().reverse();
    for (const k of keys) list.push([k, await copies('readonly', (s) => s.get(k))]);
  } catch { list = []; }
  const win = sheet('עותקים אוטומטיים', h('div', {}, h('p', {}, list.length ? 'לחץ על יום כדי לחזור למה שהיה שמור בו.' : 'עוד אין עותקים.'),
    list.map(([k, c]) => item(dayName(k), `${c.shifts} משמרות`, async () => {
      const data = parsed(c.text);
      if (!data) { toast('העותק הזה פגום'); return; }
      if (await ask('לחזור לעותק הזה?', `${dayName(k)}: ${data.shifts.length} משמרות. הן יחליפו את ${state.shifts.length} המשמרות שיש עכשיו.`, 'כן, לחזור')) { win.close(); replaceAll(data); }
    })), h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
}
async function undoRestore() {
  let data = null;
  try { data = clean(JSON.parse(read(KEY_OLD))); } catch { /* handled below */ }
  if (!data || !await ask('לחזור למה שהיה?', `יחזרו ${data.shifts.length} המשמרות שהיו לפני השחזור.`, 'כן, לחזור')) return;
  const now = JSON.stringify(state); state = data; save(true);
  try { localStorage.setItem(keyOf(KEY_OLD), now); } catch { /* fine */ }
  draw(true); toast('חזרנו למה שהיה');
}

/* ---------- the prepared data: encrypted in start.json, opened with a code ---------- */
async function unlock(code) {
  const key = code.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (key.length !== 12) return null;
  const box = await (await fetch(`${ROOT}start.json`)).json();
  const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(box.salt), iterations: box.rounds }, base, 512));
  const mac = await crypto.subtle.importKey('raw', bits.slice(32), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const iv = bytes(box.iv), data = bytes(box.data), signed = new Uint8Array(iv.length + data.length);
  signed.set(iv); signed.set(data, iv.length);
  if (!await crypto.subtle.verify('HMAC', mac, bytes(box.mac), signed)) return null;
  const aes = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-CBC', false, ['decrypt']);
  return expand(JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, aes, data))));
}
/* start.json holds short lists: a day is [date, tip, [[worker number or null, minutes, rate]], [[kind, row number or null, text]]] */
function expand(s) {
  const workers = s.workers.map(([name, rate], i) => ({ id: `w${i}`, name, rate }));
  return clean({
    workers, places: [{ id: 'p0', name: s.place.name, note: s.place.note, checks: [{ id: 'cp', kind: 'place', text: s.place.check }] }],
    shifts: s.days.map(([date, tip, rows, checks = []], d) => ({
      id: `s${d}`, date, placeId: 'p0', tip, rows: rows.map(([w, min, rate], i) => ({ id: `s${d}r${i}`, workerId: w === null ? null : `w${w}`, min, rate })),
      checks: checks.map(([kind, row, text], i) => ({ id: `s${d}c${i}`, kind, row: row === null ? null : `s${d}r${row}`, text })),
    })),
  });
}
/* The prepared shifts that are not in the app: neither the same one, nor one that was typed again by hand. */
function missingFrom(data) {
  const mark = (s, d) => `${s.date} ${s.rows.map((r) => `${d.workers.find((w) => w.id === r.workerId)?.name || ''}${r.min}`).sort().join()}`;
  const ids = new Set(state.shifts.map((s) => s.id)), marks = new Set(state.shifts.map((s) => mark(s, state)));
  return data.shifts.filter((s) => !ids.has(s.id) && !marks.has(mark(s, data)));
}
/* Adds shifts and never replaces any. Workers and places with the same name are not added twice. */
function addShifts(data, shifts) {
  const next = JSON.parse(JSON.stringify(state)), to = {};
  for (const k of ['workers', 'places']) for (const x of data[k]) {
    const here = next[k].find((y) => y.id === x.id) || next[k].find((y) => !y.gone && y.name === x.name);
    if (!here) next[k].push(x);
    to[x.id] = (here || x).id;
  }
  next.shifts.push(...shifts.map((s) => ({ ...s, placeId: to[s.placeId] || null, rows: s.rows.map((r) => ({ ...r, workerId: to[r.workerId] || null })) })));
  const old = state; state = next;
  if (save()) return true;
  state = old; return false;
}
/* The code from the link stays on the phone until the shifts are really saved. Returns how many were added. */
async function usePendingCode() {
  const code = read(KEY_CODE);
  if (!code) return 0;
  const data = await unlock(code);
  const missing = data ? missingFrom(data) : [];
  /* If some of the prepared shifts are here, the others were deleted on purpose, so they don't come back by themselves. */
  const add = missing.length && missing.length === data.shifts.length;
  if (add && !addShifts(data, missing)) return 0;
  write(KEY_CODE, null);
  if (!data) toast('הקוד שבקישור לא נכון');
  return add ? missing.length : 0;
}
async function useCode(code) {
  let data;
  try { data = await unlock(code); } catch { return 'לא הצלחתי לטעון. בדוק שיש אינטרנט ונסה שוב.'; }
  if (!data) return 'הקוד לא נכון. בדוק ונסה שוב.';
  const missing = missingFrom(data);
  if (!missing.length) return 'כל המשמרות מדצמבר כבר נמצאות באפליקציה.';
  if (state.shifts.length && !await ask('להוסיף את המשמרות החסרות?', `חסרות ${missing.length} משמרות מדצמבר. הן יתווספו, ומה שכבר רשום לא ישתנה.`, 'כן, להוסיף')) return 'לא הוספתי כלום.';
  if (!addShifts(data, missing)) return 'לא הצלחתי לשמור בטלפון.';
  go('home'); toast(`נוספו ${missing.length} משמרות`);
  return '';
}
function openCode() {
  const code = h('input', { type: 'text', id: 'f-code', dir: 'ltr', autocomplete: 'off', autocapitalize: 'none', spellcheck: false, placeholder: 'xxxx-xxxx-xxxx' }), error = h('p', { class: 'error', role: 'alert' });
  const start = h('button', { class: 'btn primary', onclick: async () => { start.disabled = true; error.textContent = ''; const bad = await useCode(code.value); start.disabled = false; if (bad) error.textContent = bad; else win.close(); } }, 'פתיחה');
  const win = sheet(state.shifts.length ? 'המשמרות מדצמבר' : 'ברוך הבא ליומית', h('div', {}, h('p', {}, 'הקלד את הקוד שבסוף הקישור, והמשמרות מדצמבר ייטענו.'), h('label', { for: 'f-code' }, 'קוד פתיחה'), code, error, start,
    h('button', { class: 'btn plain', onclick: () => { write(KEY_NOCODE, '1'); fresh = false; win.close(); } }, state.shifts.length ? 'סגירה' : 'להמשיך בלי קוד')));
}

/* ---------- the password ---------- */
/* It keeps curious people out of an open phone. Only a scrambled mark of it is stored, never the password. */
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
async function scramble(pass, salt, rounds) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: rounds }, base, 256));
}
function savedPass() {
  try { const p = JSON.parse(read(KEY_PASS)); return p && typeof p.salt === 'string' && p.rounds >= 1e5 && p.rounds <= 1e7 && /^[0-9a-f]{64}$/.test(p.mark) ? p : null; } catch { return null; }
}
async function setPass(pass) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16))), rounds = 300000;
  return write(KEY_PASS, JSON.stringify({ salt, rounds, mark: await scramble(pass, salt, rounds) })) && write(KEY_PASSOK, '1') && write(KEY_TRIES, null);
}
const passField = (id, label, kind) => h('input', { type: 'password', id, 'aria-label': label, placeholder: label, autocomplete: kind, maxlength: '100', autocapitalize: 'none' });
function eye(...fields) {
  const b = h('button', { type: 'button', class: 'btn plain', onclick: () => { const show = fields[0].type === 'password'; for (const f of fields) f.type = show ? 'text' : 'password'; b.textContent = show ? 'להסתיר את הסיסמה' : 'להראות את הסיסמה'; } }, 'להראות את הסיסמה');
  return b;
}
/* The two fields where a new password is chosen, on the first screen and in the settings. */
function newPass(button, done) {
  const one = passField('p-one', 'סיסמה', 'new-password'), two = passField('p-two', 'אותה סיסמה שוב', 'new-password');
  const error = h('p', { class: 'error', role: 'alert' }), ok = h('button', { class: 'btn primary', type: 'submit' }, button);
  return h('form', { onsubmit: async (e) => {
    e.preventDefault();
    if ([...one.value].length < 4) { error.textContent = 'צריך לפחות 4 מספרים או אותיות.'; return; }
    if (one.value !== two.value) { error.textContent = 'שתי הסיסמאות לא אותו דבר. נסה שוב.'; return; }
    ok.disabled = true;
    let saved = false;
    try { saved = await setPass(one.value); } catch { /* reported below */ }
    ok.disabled = false;
    if (saved) done(); else error.textContent = 'לא הצלחתי לשמור בטלפון.';
  } }, one, two, error, ok, eye(one, two));
}
function changePass() {
  const win = sheet('סיסמה חדשה', h('div', {}, newPass('שמירה', () => { win.close(); toast('הסיסמה הוחלפה'); }), h('button', { class: 'btn plain', onclick: () => win.close() }, 'ביטול')));
}
/* Resolves with false when the person went back to the screen before it, which is possible only if there was one. */
function lockScreen(canLeave) {
  return new Promise((open) => {
    const box = h('div', { class: 'lock-box' }), bar = h('div', { class: 'lock-bar' }, backButton()), el = h('div', { id: 'lock' }, bar, box), steps = [];
    const end = (ok) => { for (const l of steps.splice(0)) dropLayer(l); el.classList.add('opened'); setTimeout(() => el.remove(), 350); open(ok); };
    const step = (back) => { const l = { back: () => { steps.splice(steps.indexOf(l), 1); dropLayer(l); back(); bar.hidden = !steps.length; } }; steps.push(l); layers.push(l); sync(); bar.hidden = false; };
    const top = (title, text) => [h('img', { src: 'icon-192.png', alt: '', width: '92', height: '92' }), h('h1', {}, title), h('p', {}, text)];
    const done = () => end(true);
    const choose = () => box.replaceChildren(...top('בחר סיסמה', 'תקליד אותה פעם אחת, והטלפון יזכור. אפשר מספרים או אותיות.'), newPass('כניסה', done));
    const forgot = () => {
      const code = h('input', { type: 'text', dir: 'ltr', 'aria-label': 'קוד פתיחה', placeholder: 'xxxx-xxxx-xxxx', autocomplete: 'off', autocapitalize: 'none', maxlength: '40' });
      const error = h('p', { class: 'error', role: 'alert' }), ok = h('button', { class: 'btn primary', type: 'submit' }, 'המשך');
      box.replaceChildren(...top('שכחתי סיסמה', 'הקלד את הקוד שבסוף הקישור שקיבלת. המשמרות לא יימחקו.'), h('form', { onsubmit: async (e) => {
        e.preventDefault(); ok.disabled = true; let good = null;
        try { good = await unlock(code.value); error.textContent = good ? '' : 'הקוד לא נכון.'; } catch { error.textContent = 'לא הצלחתי לבדוק. נסה שוב.'; }
        ok.disabled = false; if (good) { step(forgot); choose(); }
      } }, code, error, ok, h('button', { class: 'btn plain', type: 'button', onclick: goBack }, 'חזרה')));
    };
    const enter = () => {
      const pass = passField('p-now', 'סיסמה', 'current-password'), error = h('p', { class: 'error', role: 'alert' }), ok = h('button', { class: 'btn primary', type: 'submit' }, 'כניסה');
      box.replaceChildren(...top('יומית', 'הקלד את הסיסמה שלך'), h('form', { onsubmit: async (e) => {
        e.preventDefault();
        /* After 5 mistakes there is a wait, so passwords can't be guessed quickly. */
        const [n, until] = (read(KEY_TRIES) || '0 0').split(' ').map((x) => Number(x) || 0), wait = Math.min(until - Date.now(), 60000);
        if (wait > 0) { error.textContent = `יותר מדי ניסיונות. נסה שוב בעוד ${Math.ceil(wait / 1000)} שניות.`; return; }
        ok.disabled = true;
        const p = savedPass(); let good = false;
        try { good = !!p && await scramble(pass.value, p.salt, p.rounds) === p.mark; } catch { /* counts as wrong */ }
        ok.disabled = false;
        if (good) { write(KEY_PASSOK, '1'); write(KEY_TRIES, null); done(); return; }
        write(KEY_TRIES, n + 1 >= 5 ? `0 ${Date.now() + 60000}` : `${n + 1} 0`);
        pass.value = ''; error.textContent = 'הסיסמה לא נכונה.';
      } }, pass, error, ok, eye(pass), h('button', { class: 'btn plain', type: 'button', onclick: () => { step(enter); forgot(); } }, 'שכחתי סיסמה')));
    };
    bar.hidden = true; if (canLeave) step(() => end(false));
    if (savedPass()) enter(); else choose();
    document.body.append(el);
  });
}

/* ---------- the keyboard ---------- */
/* Android makes the page shorter by itself. The iPhone only covers it, so windows are lifted here. */
if (window.visualViewport) {
  const fit = () => {
    const v = visualViewport, hidden = v.scale > 1.05 ? 0 : Math.max(0, Math.round(innerHeight - v.height - v.offsetTop));
    document.documentElement.style.setProperty('--kb', `${hidden > 80 ? hidden : 0}px`);
    document.documentElement.classList.toggle('kb', hidden > 80);
  };
  visualViewport.addEventListener('resize', fit); visualViewport.addEventListener('scroll', fit);
}
document.addEventListener('focusin', (e) => { if (e.target.matches('input:not([type=file], [type=date])')) setTimeout(() => { if (document.activeElement === e.target) e.target.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 350); });

/* ---------- start ---------- */
let lastTrouble = 0;
const trouble = () => { if (Date.now() - lastTrouble > 5000) { lastTrouble = Date.now(); toast('משהו השתבש, אבל המשמרות שמורות. סגור את האפליקציה ופתח שוב.'); } };
window.addEventListener('error', trouble); window.addEventListener('unhandledrejection', trouble);
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest?.('button');
  if (!b || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = b.getBoundingClientRect(), size = Math.max(box.width, box.height) * 1.6, i = h('i', { class: 'bubble' });
  Object.assign(i.style, { width: `${size}px`, height: `${size}px`, left: `${e.clientX - box.left - size / 2}px`, top: `${e.clientY - box.top - size / 2}px` });
  b.append(i); setTimeout(() => i.remove(), 650);
}, { passive: true });
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); if (NEXT) return; installEvent = e; write(KEY_INSTALLED, null); guideDraw?.(); if ((ready || teamShell) && ['more', 'home', 'sidur'].includes(tab) && !document.querySelector('dialog[open]') && !document.activeElement?.matches('input')) draw(true); });
window.addEventListener('appinstalled', () => { installEvent = null; write(KEY_INSTALLED, '1'); toast('האפליקציה הותקנה. היא במסך הבית.'); if (ready || teamShell) draw(true); });
window.addEventListener('storage', (e) => { if (e.key === keyOf(KEY) && ready && !document.querySelector('dialog[open]')) { load(); draw(true); } });

/* Coming back to the app: a new day needs a new summary, and there may be a new version. */
let away = 0, worker2 = null, renew = false;
/* A version that was given to everyone is already on the phone, and the old one is still on the screen. One press starts the app again with the new one.
   An open window covers this, so nobody is stopped in the middle of writing. Whoever does not press gets it the next time the app opens. */
function showFresh() {
  if ($('strip')) return;
  const press = (e) => { e.currentTarget.disabled = true; e.currentTarget.textContent = 'רגע...'; try { sessionStorage.setItem(KEY_NEXTNOTE, 'עברת לגרסה החדשה. הכול נשאר שמור.'); } catch { /* only the note is lost */ } location.reload(); };
  document.documentElement.classList.add('demo');
  document.body.prepend(h('div', { id: 'strip', role: 'status' }, h('b', {}, 'אתה בגרסה ישנה'), h('button', { onclick: press }, 'לעבור לגרסה החדשה')));
}
const lookForNew = () => worker2?.update().catch(() => {});
setInterval(() => { if (!document.hidden) lookForNew(); }, 5 * 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) lookForNew(); });
const reload = () => { if (!document.querySelector('dialog[open]:not(#halt)') && !$('lock')) location.reload(); else renew = true; };
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { away = Date.now(); return; }
  if (!ready) return;
  if (read(KEY_ALWAYS) === '1' && Date.now() - away > 5 * 60000) { location.reload(); return; }
  if (renew) { reload(); return; }
  if (!document.querySelector('dialog[open]')) draw(true);
});

let ready = false;
async function start() {
  if (DEMO) { startDemo(); return; }
  if (await otherVersion()) return;
  /* The code leaves the address at once, so it isn't seen or copied by mistake. */
  linkCode = location.hash.match(/^#k=([\w-]{12,20})$/)?.[1];
  const codeKept = linkCode ? write(KEY_CODE, linkCode) : true;
  const fromTeam = teamOn() && takeTeamLink(location.hash);
  const fromDemo = sessionStorage.getItem(KEY_RETURN) !== null; sessionStorage.removeItem(KEY_RETURN); hold = fromDemo;
  if (location.hash && codeKept) history.replaceState(history.state, '', location.pathname);
  sync();
  $('nav')?.remove();
  /* Is the app stopped? Known before anything is shown, unless there is no internet, and then what was known last time counts. */
  if (read(KEY_HALT) === '1') halt(true);
  if (navigator.onLine !== false) await Promise.race([askStatus(), new Promise((r) => setTimeout(r, 1500))]);
  await openData();
  mirror();
  if (!ROOT) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) { if (NEXT) reload(); else showFresh(); } });
    navigator.serviceWorker.register('sw.js').then((r) => { worker2 = r; }).catch(() => {});
  }
  /* The shifts are loaded and saved while the password is being typed, so closing the app here loses nothing. */
  const adding = usePendingCode().catch(() => { toast('המשמרות עוד לא נטענו. פתח שוב כשיש אינטרנט.'); return 0; });
  /* The guide comes once. On the iPhone it is before the password, because there the installed app asks for one again. */
  let guide = !NEXT && !await isInstalled() && read(KEY_GUIDE) === null && phone !== 'other';
  /* Who comes only for the schedule gets it at once, without a password. A phone that has hours on it always opens with the hours. */
  const mine = !isEmpty(state) || !!savedPass() || read(KEY_CODE) !== null || !!linkCode;
  if (fromTeam && !mine) write(KEY_MODE, 'team');
  let part = teamOn() ? read(KEY_MODE) || (mine ? 'mine' : null) : 'mine'; const asked = !part;
  for (;;) {
    part ||= await choosePart();
    if (part === 'team') {
      const left = showTeam(asked); if (fromDemo) await openDevAgain(); await afterTry(); if (guide) { guide = false; await openGuide(); }
      if (await left === 'back') { write(KEY_MODE, null); part = null; continue; }
    }
    if (guide && apple) { guide = false; await openGuide(); }
    const locked = !savedPass() || read(KEY_PASSOK) !== '1' || read(KEY_ALWAYS) === '1';
    if (!locked || await lockScreen(asked || part === 'team')) break;
    if (part !== 'team') { write(KEY_MODE, null); part = null; }
  }
  ready = true; draw(); if (teamToken()) syncPlaces(); await afterTry();
  if (fromDemo && hold) { go('sidur'); await openDevAgain(); }
  const pending = read(KEY_CODE) !== null, added = await adding;
  if (added) { draw(true); toast(`נטענו ${added} משמרות`); }
  if (guide && !apple) await openGuide();
  if (fromTeam && !teamShell && read(KEY_MODE) !== 'team') { openTeam(); return; }
  if (fresh && !pending && read(KEY_MODE) !== 'team') openCode();
  else if (read(KEY_DRAFT)) resumeDraft();
  navigator.storage?.persist?.().catch(() => {});
}
/* Another site must not show the app inside its own page. */
if (window.top === window.self) setTimeout(oldStart);

/* ---------- this is an older version, kept in old/<number>/ for a day with a problem ---------- */
/* Everything above is the version as it was. Added by tools/old.ps1: who may be here, the strip on top, and the way back. */
const oldRead = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const oldTry = () => { try { const x = JSON.parse(oldRead('yomit.oldtry')); return x?.v === VERSION ? x : null; } catch { return null; } };
const oldGuest = () => oldRead('yomit.back') === String(VERSION);
let oldFixed = null;
/* This phone may not be here any more, so it goes to the version of everyone. There it sees what is going on. */
function oldHome(note) { localStorage.removeItem('yomit.back'); moveTo('', note); }
/* The repaired version is loaded first, so that the one with the problem does not open again. */
async function oldLeave(b) {
  b.disabled = true; b.textContent = 'רגע...';
  try {
    const reg = await navigator.serviceWorker?.getRegistration(ROOT);
    if (reg) {
      await Promise.race([reg.update().catch(() => {}), new Promise((r) => setTimeout(r, 8000))]);
      const w = reg.installing || reg.waiting;
      if (w) await Promise.race([new Promise((r) => w.addEventListener('statechange', () => { if (w.state === 'activated' || w.state === 'redundant') r(); })), new Promise((r) => setTimeout(r, 10000))]);
    }
  } catch { /* it will load there */ }
  oldHome('חזרת לגרסה החדשה. הכול נשאר שמור.');
}
function oldStrip(text, name, press) {
  $('strip')?.remove(); document.documentElement.classList.add('demo');
  document.body.prepend(h('div', { id: 'strip', role: 'status' }, h('b', {}, text), name ? h('button', { onclick: (e) => press(e.currentTarget) }, name) : null));
}
/* The answer that the app gets every two seconds. */
function oldStatus(r) {
  if (r.stopped && (!r.open || (!oldTry() && r.back !== VERSION))) { oldHome(); return; }
  if (oldTry() || oldFixed === !r.stopped) return;
  oldFixed = !r.stopped;
  if (oldFixed) oldStrip('התקלה תוקנה!', 'לעבור לגרסה החדשה', oldLeave); else oldStrip(`גרסה ${VERSION}, זמנית עד שהתקלה תתוקן`);
}
function oldStart() {
  if (!DEMO && !oldTry() && !oldGuest()) { moveTo(''); return; }
  if (DEMO) { start(); return; }
  localStorage.removeItem('yomit.halt');
  if (oldTry()) oldStrip(`גרסה ${VERSION}, ניסיון רק אצלך`, 'סיימתי לנסות', () => { const to = oldTry()?.to === 'next/' ? 'next/' : ''; localStorage.removeItem('yomit.oldtry'); sessionStorage.setItem('yomit.oldtried', '1'); moveTo(to); });
  else oldStrip(`גרסה ${VERSION}, זמנית עד שהתקלה תתוקן`);
  start();
}
