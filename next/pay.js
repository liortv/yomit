'use strict';
/* Hours, wages and tips on the server. The dev and the manager see everyone, a leader what the manager allowed, and a worker only their own.
   That is decided inside the database (Row Level Security in server/setup.sql). Nothing here hides anything: it shows what came back.
   What is on the manager's phone is sent only after a press on "I approve", and nothing on the phone is changed or deleted by it. */
const KEY_SENT = 'yomit.sent', KEY_SENTMAP = 'yomit.sentmap';
const isBoss = () => isTop(T.data?.me?.role);
const agorot = (text) => { const n = typed(text); return n === null ? 0 : Math.round(n * 100); };
const wageOf = (r) => pay(r.min, (r.rate || 0) / 100);
const payTotal = (rows, tips) => { const wages = rows.reduce((n, r) => n + wageOf(r), 0); return { min: rows.reduce((n, r) => n + r.min, 0), wages, tips, all: wages + tips }; };
const tipsOf = (rows) => rows.reduce((n, r) => n + (r.tip || 0), 0);

/* ---------- the page of a worker, from every place where the name is written ---------- */
/* A name that can be pressed. Without a page that this person may see, it is only a name. */
const nameLink = (text, open, cls = '') => (open ? h('button', { type: 'button', class: `name-link ${cls}`, onclick: (e) => { e.stopPropagation(); open(); } }, text) : h('span', { class: cls }, text));
/* What opens after a press on this name, or null. The dev and the manager have a page for everyone, a worker only for themselves, and a leader for
   whoever the manager allowed. This only saves a press that leads nowhere: what comes back is decided by the server.
   p: { id } on the phone of the dev and the manager, and only a name on the others. day: which month to open. */
function pageOf(p, day = today()) {
  const me = T.data?.me; if (!me || !p) return null;
  const span1 = monthSpan(day.slice(0, 7));
  if (isTop(me.role)) { const x = (T.data.people || []).find((y) => (p.mine ? y.mine : y.id === p.id)); return x ? () => openPay(x, span1) : null; }
  if (p.mine) return () => openPay(undefined, span1);
  const x = me.role === 'leader' && !p.tag ? memberOf((y) => sameName(y.name, p.name)) : null;
  return x ? () => openMember(x, day) : null;
}
/* The same for lists where the server sends only a name. Two with one name: nobody is guessed. */
const pageOfName = (name) => { const l = (T.data?.people || []).filter((p) => sameName(p.name, name)); return l.length === 1 ? pageOf(l[0]) : null; };
/* Someone from the groups of this leader, with everything that the manager allowed to see. Not one, or more than one: null. */
function memberOf(is) {
  const out = new Map();
  if (T.led?.token === teamToken()) for (const g of T.led.groups) for (const y of g.members) if (is(y)) { const was = out.get(y.id) || y; out.set(y.id, { ...was, shifts: was.shifts || g.shifts, hours: was.hours || g.hours, wages: was.wages || g.wages }); }
  const l = [...out.values()]; return l.length === 1 && (l[0].shifts || l[0].hours || l[0].wages) ? l[0] : null;
}
async function loadLed() {
  const token = teamToken(), week = T.data?.week, g = await call('team', { p_token: token, p_week: week });
  if (token !== teamToken() || g.error) return;
  const now = { token, groups: g.groups }; if (JSON.stringify(now) === JSON.stringify(T.led)) return;
  T.led = now; redrawTeam();
}
const nDays = (n) => (n === 1 ? 'יום אחד' : `${n} ימים`), daysIn = (rows) => new Set(rows.map((x) => x.day)).size, shiftsIn = (rows) => new Set(rows.map((x) => x.shift)).size;
/* The short summary of a page: how many days, and where. */
function placeLines(rows) {
  const by = new Map(); for (const x of rows) { const k = x.place || 'בלי מקום'; by.set(k, [...(by.get(k) || []), x]); }
  return h('section', { class: 'card glass' }, h('h2', {}, 'כמה ואיפה'), line('ימי עבודה', '', String(daysIn(rows))), line('משמרות', '', String(shiftsIn(rows))),
    [...by].sort((a, b) => b[1].length - a[1].length).map(([k, l]) => line(k, nDays(daysIn(l)), `${clock(l.reduce((n, x) => n + x.min, 0))} שעות`)));
}
/* Hours that are on this phone, and are not on the server or changed after they were sent. They are counted, and the worker does not see them yet. */
function waitNote(rows, send) {
  const n = shiftsIn(rows.filter((x) => x.wait)); if (!n) return null;
  return h('section', { class: 'card glass alert-box' }, h('h2', {}, 'יש שעות שעוד לא בשרת'), h('p', {}, `${n === 1 ? 'משמרת אחת כאן עוד לא עברה' : `${n} משמרות כאן עוד לא עברו`} לשרת, או השתנו מאז. הן נספרות כאן, והעובד עוד לא רואה אותן.`), isBoss() ? h('button', { class: 'btn', onclick: send }, 'העברת שעות לשרת', why1('רק אחרי שתאשר')) : null);
}
/* ---------- one list: what is on the server and what is on this phone ---------- */
/* The phone where the hours are written. */
const holds = () => (DEMO ? isBoss() : ready && (!teamToken() || isTop(myRole())));
/* The rows of the server for these dates, with everything that this phone has and the server does not have yet, or has differently. So the page of a
   worker and the table are the same from every place. wait: not sent yet. far: the server has it. phone: the id of the shift on this phone.
   A tip that was shared counts only as long as the shift is the same on both sides, because the server shares it again after a change. */
function withPhone(r, s, hold = holds()) {
  if (!hold) return { ...r, rows: r.rows.map((x) => ({ ...x, far: true })), tips: r.tips.map((t) => ({ ...t, far: true })) };
  const link = whoIs(), job = toSend(link), waits = new Set(job.rows.map((x) => x.source)), there = new Map(r.rows.map((x) => [x.source, x])), here = new Set(), rows = [], tips = [];
  for (const y of state.shifts) {
    for (const w of y.rows) here.add(`${y.id}/${w.id}`);
    if (y.date < s.from || y.date > s.to) continue;
    const far = r.tips.find((t) => t.shift === y.id), amount = Math.round((y.tip || 0) * 100), on = (w) => there.get(`${y.id}/${w.id}`);
    const same = (far?.amount || 0) === amount && r.rows.filter((x) => x.shift === y.id).length === y.rows.length && y.rows.every((w) => on(w)?.min === w.min);
    for (const w of y.rows) {
      const x = on(w), source = `${y.id}/${w.id}`, person = link[w.workerId] || x?.person || null, time = (x?.starts ? x : y.add?.starts && y.add.min === w.min ? y.add : null);
      rows.push({ id: x?.id || source, source, shift: y.id, person, key: !person && w.workerId ? `phone ${w.workerId}` : null, name: w.workerId ? worker(w.workerId)?.name || '' : '', place: y.placeId ? placeName(y.placeId) : '', day: y.date, min: w.min, rate: Math.round(w.rate * 100),
        tip: same ? x.tip : null, added: !!y.add || !!x?.added, late: !!(y.add?.late || x?.late), ...(time && (!x || x.min === w.min) ? { starts: time.starts, ends: time.ends } : {}), wait: waits.has(source), far: !!x, phone: y.id });
    }
    if (amount) tips.push({ shift: y.id, day: y.date, place: y.placeId ? placeName(y.placeId) : '', amount, far: !!far && same });
  }
  /* What only the server has, for example from the phone of the other one. What was deleted here waits to be sent, and is not counted. */
  const cut = new Set(job.remove), cutTips = new Set(job.goneTips.map((t) => t.shift));
  for (const x of r.rows) if (!here.has(x.source) && !cut.has(x.source)) rows.push({ ...x, far: true });
  for (const t of r.tips) if (!cutTips.has(t.shift) && !state.shifts.some((y) => y.id === t.shift)) tips.push({ ...t, far: true });
  return { ...r, hold, rows: rows.sort((a, b) => a.day.localeCompare(b.day)), tips: tips.sort((a, b) => a.day.localeCompare(b.day)) };
}
/* The page of a worker from the screens of the hours on this phone. It is the same page as from everywhere else. */
function openLocal(id, m) {
  topPhone(); openPay(onServer(id) || { id: null, name: workerName(id), only: `phone ${id}` }, monthSpan(m), undefined, true);
}
const onServer = (id) => { const link = whoIs()[id]; return link ? serverPeople().find((x) => x.id === link) : undefined; };
const TWICE = 'כבר קיימת משמרת בתאריך הזה';
const twiceText = (list) => `${TWICE}${list?.length ? `: ${list.map((x) => `${x.name || 'בלי שם'}, ${dayName(x.day)}`).join('. ')}` : ''}.`;

/* ---------- a shift that the worker adds ---------- */
/* Only for whoever is asking. The server decides whose it is, what the wage is, and whether there already is one on that date. */
const canAdd = () => !!T.data?.me && !isTop(T.data.me.role) && !T.offline;
function openAdd1() {
  const id = crypto.randomUUID?.() || hex(crypto.getRandomValues(new Uint8Array(16))).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5'), first = addDays(today(), -90);
  const date = h('input', { type: 'date', id: 'a-date', min: first, max: today(), onchange: () => show() }), place1 = h('select', { id: 'a-place', onchange: () => { error.textContent = ''; } }, h('option', { value: '' }, 'טוען מקומות...'));
  const starts = h('input', { type: 'time', id: 'a-from', oninput: () => show() }), ends = h('input', { type: 'time', id: 'a-to', oninput: () => show() });
  const hour = h('select', { 'aria-label': 'שעות', onchange: () => show() }, Array.from({ length: 25 }, (_, i) => h('option', { value: String(i) }, String(i)))), minute = h('select', { 'aria-label': 'דקות', onchange: () => show() }, Array.from({ length: 12 }, (_, i) => h('option', { value: String(i * 5) }, pad(i * 5))));
  date.value = today(); hour.value = '5'; minute.value = '0';
  const out = h('p', { class: 'words', 'aria-live': 'polite' }), late = h('p', {}), error = h('p', { class: 'error', role: 'alert' }), how = h('div', {}); let byTime = true, places = null;
  const at = (t) => +t.slice(0, 2) * 60 + +t.slice(3), length1 = () => (byTime ? (starts.value && ends.value ? (at(ends.value) - at(starts.value) + 1440) % 1440 : 0) : +hour.value * 60 + +minute.value);
  const show = () => { const n = length1(); error.textContent = ''; out.textContent = n > 0 && n <= 1440 ? `${hoursInWords(n)}${byTime && ends.value < starts.value ? ', עד למחרת' : ''}` : ''; late.textContent = goodDate(date.value) && date.value < today() ? 'התאריך כבר עבר, אז המשמרת תסומן "נוספה מאוחר".' : ''; };
  const kind = (t) => { byTime = t; how.replaceChildren(h('div', { class: 'chips kinds', role: 'group', 'aria-label': 'איך לרשום את השעות' }, h('button', { 'aria-pressed': String(t), onclick: () => kind(true) }, 'התחלה וסיום'), h('button', { 'aria-pressed': String(!t), onclick: () => kind(false) }, 'מספר שעות')),
    t ? h('div', { class: 'pair' }, h('div', {}, h('label', { for: 'a-from' }, 'משעה'), starts), h('div', {}, h('label', { for: 'a-to' }, 'עד שעה'), ends)) : h('div', { class: 'time plain-time' }, hour, h('b', {}, ':'), minute)); show(); };
  const store = async (e) => {
    const b = e.currentTarget, n = length1();
    if (!goodDate(date.value)) { error.textContent = 'צריך לבחור תאריך.'; return; }
    if (date.value > today() || date.value < first) { error.textContent = WHY.day; return; }
    if (!places) { error.textContent = why('net'); loadPlaces(); return; }
    if (places.length && !place1.value) { error.textContent = 'צריך לבחור מקום.'; return; }
    if (byTime && (!starts.value || !ends.value)) { error.textContent = 'צריך לבחור שעת התחלה ושעת סיום.'; return; }
    if (n < 1 || n > 1440) { error.textContent = 'השעות לא נכונות.'; return; }
    b.disabled = true; error.textContent = '';
    const r = await call('shift_add', { p_token: teamToken(), p_id: id, p_day: date.value, p_place: place1.value || null, p_min: byTime ? null : n, p_starts: byTime ? starts.value : null, p_ends: byTime ? ends.value : null }); b.disabled = false;
    if (r.error) { error.textContent = r.error === 'net' ? 'אין חיבור, והמשמרת עוד לא נשמרה. בדוק את האינטרנט ולחץ שוב על שמירה.' : why(r.error); return; }
    win.close(); toast('המשמרת נשמרה. המנהל כבר רואה אותה.'); T.spanAt = 0; await loadTeam(weekOf(date.value));
  };
  const loadPlaces = async () => {
    const r = await call('add_places', { p_token: teamToken() }); if (!win.el.isConnected) return;
    if (r.error) { place1.replaceChildren(h('option', { value: '' }, 'לא הצלחתי לטעון')); error.textContent = why(r.error); return; }
    places = r.list; place1.replaceChildren(h('option', { value: '' }, places.length ? 'בחר מקום' : 'אין מקומות ברשימה'), ...places.map((p) => h('option', { value: p.id }, p.name))); if (places.length === 1) place1.value = places[0].id;
  };
  const win = sheet('הוספת משמרת', h('div', {}, h('label', { for: 'a-date' }, 'תאריך'), date, late, h('label', { for: 'a-place' }, 'מקום'), place1, h('div', { class: 'label' }, 'כמה עבדת'), how, out,
    h('p', {}, 'המשמרת נרשמת על שמך. המנהל והמתכנת רואים אותה מיד, והשכר מחושב לפי השכר האחרון שלך.'), error, h('button', { class: 'btn primary', onclick: store }, 'שמירה'), h('button', { class: 'btn plain', onclick: () => win.close() }, 'ביטול')));
  kind(true); loadPlaces();
}
async function cancelAdded(x, after) {
  if (!await ask('לבטל את המשמרת?', `${dayName(x.day)}, ${clock(x.min)} שעות${x.name && isBoss() ? `, ${x.name}` : ''}. היא תרד מהשעות ומהשכר.`, 'כן, לבטל', true)) return;
  const r = await call('shift_cancel', { p_token: teamToken(), p_hour: x.id });
  if (r.error) { toast(r.error === 'closed' ? 'עבר יותר מיום. רק המנהל יכול לבטל אותה.' : why(r.error)); return; }
  toast('המשמרת בוטלה'); T.spanAt = 0; T.addWait = true; await loadTeam(); await after();
}
/* What the workers added comes to this phone by itself, as something that was already sent, so the days and the sums here have it too. What was
   changed here by hand stays as it is, and what was deleted here does not come back. */
async function takeAdded() {
  const free = () => ready && !read(KEY_DRAFT) && !document.querySelector('dialog[open]');
  if (DEMO || !T.addWait || T.adding || T.taking || T.syncing || !isTop(myRole()) || !free()) return;
  T.adding = true; T.addWait = false;
  try {
    const token = teamToken(), r = await call('added', { p_token: token });
    if (r.error) { if (!['old', 'trial', 'manager'].includes(r.error)) T.addWait = true; return; }
    if (!r.rows.length) return;
    await loadTeam(); if (T.offline || !T.data || token !== teamToken() || !free()) { T.addWait = true; return; }
    const next = JSON.parse(JSON.stringify(state)), map = kept(KEY_SENTMAP), sent = sentNow(), link = whoIs(), changed = new Set(toSend(link).rows.map((x) => x.source)), took = new Map(), fresh1 = []; let n = 0;
    for (const f of r.rows) {
      const [sid, rid] = f.source.split('/'), s = next.shifts.find((x) => x.id === sid), row = s?.rows.find((x) => x.id === rid), was = sent.rows[f.source];
      if (f.gone) {
        if (!was || (row && changed.has(f.source))) continue;
        if (row) { s.rows = s.rows.filter((x) => x !== row); if (!s.rows.length && !s.tip) next.shifts = next.shifts.filter((x) => x !== s); n++; }
        delete sent.rows[f.source]; continue;
      }
      if (!row && (was || s)) continue;
      if (row && (!was || changed.has(f.source))) continue;
      let w = next.workers.find((x) => !x.gone && link[x.id] === f.person) || next.workers.find((x) => link[x.id] === f.person);
      if (!w) { w = { id: uid(), name: f.name, rate: f.rate / 100, gone: false }; next.workers.push(w); link[w.id] = map[w.id] = f.person; }
      let spot = f.place ? next.places.find((x) => sameName(x.name, f.place)) : null; if (f.place && !spot) { spot = { id: uid(), name: f.place, note: '', gone: false, checks: [] }; next.places.push(spot); }
      const add = { late: f.late, min: f.min, starts: f.starts, ends: f.ends }, rate = f.rate ? f.rate / 100 : row ? row.rate : w.rate;
      if (!row) { next.shifts.push({ id: sid, date: f.day, placeId: spot?.id || null, tip: null, checks: [], add, rows: [{ id: rid, workerId: w.id, min: f.min, rate }] }); fresh1.push(f); n++; } else {
        if (s.date === f.day && row.min === f.min && row.workerId === w.id && row.rate === rate) continue;
        if (s.rows.length === 1) s.date = f.day; Object.assign(row, { min: f.min, workerId: w.id, rate }); s.add = add; n++;
      }
      took.set(f.source, f);
    }
    if (n) { const old = state; state = clean(next); if (!save()) { state = old; T.addWait = true; return; } }
    write(KEY_SENTMAP, JSON.stringify(map)); write(KEY_SENT, JSON.stringify(sent));
    const job = toSend(); for (const x of job.rows) if (took.has(x.source) && alike(took.get(x.source), x)) job.sent.rows[x.source] = JSON.stringify(x);
    write(KEY_SENT, JSON.stringify(job.sent));
    if (n && !document.querySelector('dialog[open]')) { draw(true); if (fresh1.length) toast(fresh1.length === 1 ? `${fresh1[0].name}: נוספה משמרת, ${dayName(fresh1[0].day)}` : `נוספו ${fresh1.length} משמרות של עובדים`); }
  } finally { T.adding = false; }
}
/* Whether one of these workers already has another shift on this date, here or on the server. Without internet only this phone is asked, and the server
   asks again when the hours are sent. fresh: only who is new on this date in this shift. */
async function alreadyThere(draft, old) {
  const had = new Set((old?.rows || []).map((r) => `${old.date} ${r.workerId}`)), ids = draft.rows.map((r) => r.workerId).filter(Boolean), twice = new Set(ids.filter((id, i) => ids.indexOf(id) !== i && (old?.rows || []).filter((r) => r.workerId === id).length < 2)), fresh1 = ids.filter((id) => !had.has(`${draft.date} ${id}`));
  for (const id of fresh1) if (state.shifts.some((s) => s.id !== draft.id && s.date === draft.date && s.rows.some((r) => r.workerId === id))) twice.add(id);
  if (!twice.size && fresh1.length && teamToken() && isTop(myRole())) {
    const link = whoIs(), sent = sentNow(), r = await Promise.race([call('span', { p_token: teamToken(), p_from: draft.date, p_to: draft.date }), new Promise((ok) => setTimeout(() => ok({ error: 'net' }), 3000))]);
    for (const id of fresh1) if (link[id] && (r.rows || []).some((x) => x.person === link[id] && x.shift !== draft.id && !sent.rows[x.source] && !state.shifts.some((s) => s.id === x.shift))) twice.add(id);
  }
  return twice.size ? `${TWICE}: ${[...twice].map(workerName).join(', ')}.` : '';
}
/* The page of someone from the group, for the leader. The server sends only what the manager allowed. */
function openMember(p, day = today()) {
  let s = monthSpan(day.slice(0, 7)), turn = 0; const box = h('div', {}), week = T.week;
  const load = async () => {
    const mine = ++turn, at = s, [g, r] = await Promise.all([call('team', { p_token: teamToken(), p_week: week }), call('pay', { p_token: teamToken(), p_month: at.from })]);
    if (mine !== turn || !win.el.isConnected) return;
    if (g.error || r.error) { box.replaceChildren(h('p', { class: 'error' }, why(g.error || r.error)), h('button', { class: 'btn', onclick: load }, 'לנסות שוב')); return; }
    const rows = r.rows.filter((y) => !y.mine && y.person === p.id), at1 = g.shifts.filter((x) => x.person === p.id), wages = p.wages && rows.every((y) => y.rate !== null);
    box.replaceChildren(...[p.hours ? h('div', { class: 'month glass' }, h('button', { 'aria-label': 'החודש הקודם', onclick: () => { s = moveSpan(s, -1); load(); } }, icon('right')), h('strong', { 'aria-live': 'polite' }, at.name), h('button', { 'aria-label': 'החודש הבא', onclick: () => { s = moveSpan(s, 1); load(); } }, icon('left'))) : null,
      ...(!p.hours ? [] : rows.length ? [wages ? hero(payTotal(rows, tipsOf(rows)), inAll(at)) : h('section', { class: 'hero glass' }, h('span', {}, `שעות ${at.in}`), h('strong', {}, clock(rows.reduce((n, y) => n + y.min, 0)))), placeLines(rows), dayLines(rows), wages ? tipLines(rows, [], at) : null] : [h('section', { class: 'empty' }, h('h2', {}, `אין שעות רשומות ${at.in}`))]),
      p.shifts ? h('section', { class: 'card glass' }, h('h2', {}, 'בסידור, בשבוע שפתחת'), at1.length ? at1.map((x) => h('div', { class: 'shift' }, h('b', {}, dayName(x.day)), h('div', {}, `${hoursOf(x)} ${x.title}`))) : h('p', {}, 'אין משמרות בשבוע הזה.')) : null,
      h('p', {}, `המנהל פתח לך: ${[p.shifts && 'משמרות', p.hours && 'שעות', p.wages && 'שכר'].filter(Boolean).join(', ')}.`)].filter(Boolean));
  };
  const win = sheet(p.name, h('div', {}, box, h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
  box.append(h('p', {}, 'טוען...')); load();
}

/* ---------- seeing ---------- */
/* The time that is shown: a whole month, or a week from Sunday to Saturday. in: how it is said inside a sentence. */
const monthSpan = (m) => ({ kind: 'month', from: `${m}-01`, to: addDays(`${moveMonth(m, 1)}-01`, -1), name: monthName(m), in: `ב${monthName(m)}` });
const weekSpan = (w) => { const to = addDays(w, 6), text = `\u2066${shortDate(w)}\u2069 עד \u2066${shortDate(to)}\u2069`; return { kind: 'week', from: w, to, name: text, in: `בשבוע ${text}` }; };
const moveSpan = (s, by) => (s.kind === 'week' ? weekSpan(addDays(s.from, 7 * by)) : monthSpan(moveMonth(s.from.slice(0, 7), by)));
const inAll = (s) => (s.kind === 'week' ? 'סך הכול בשבוע' : 'סך הכול בחודש');
/* A server from before version 21 knows only whole months. */
async function askSpan(s) {
  const r = await call('span', { p_token: teamToken(), p_from: s.from, p_to: s.to });
  return r.error === 'old' && s.kind === 'month' ? call('pay', { p_token: teamToken(), p_month: s.from }) : r;
}
/* who: only this worker. changed: what to draw again under this window after something was corrected here. */
function openPay(who, span1, changed = () => {}, local = false) {
  let s = span1 || monthSpan(today().slice(0, 7)), turn = 0, p = who;
  const hold = local || holds(), box = h('div', {}), boss = isBoss() || hold, go1 = (to) => { s = to; load(); };
  /* From a month to the week of today if it is inside, and else to its first week. From a week to the month that most of it is in. */
  const turnTo = (k) => { if (s.kind === k) return; const d = today(), here = d >= s.from && d <= s.to; go1(k === 'week' ? weekSpan(weekOf(here ? d : s.from)) : monthSpan((here ? d : addDays(s.from, 3)).slice(0, 7))); };
  const kinds = () => h('div', { class: 'chips kinds', role: 'group', 'aria-label': 'שבוע או חודש' }, h('button', { 'aria-pressed': String(s.kind === 'week'), onclick: () => turnTo('week') }, 'לפי שבוע'), h('button', { 'aria-pressed': String(s.kind === 'month'), onclick: () => turnTo('month') }, 'לפי חודש'));
  const load = async () => {
    const mine = ++turn, at = s, none = { ok: true, role: 'manager', rows: [], tips: [], viewers: [] }; let top = !!teamToken() && (isBoss() || (hold && !T.data));
    /* What is on this phone is shown at once, and what the server says comes a moment later. */
    if (hold) fill({ ...none, state: top ? 'ask' : 'none' }, at);
    if (top && !T.data) { await loadTeam(); if (mine !== turn || !win.el.isConnected) return; top = isBoss(); if (!top) fill({ ...none, state: T.data ? 'none' : 'off' }, at); }
    if (!top && hold) return;
    if (p?.only?.startsWith?.('phone ')) p = onServer(p.only.slice(6)) || p;
    const r = await askSpan(at); if (mine !== turn || !win.el.isConnected) return;
    fill(hold && r.error === 'net' ? { ...none, state: 'off' } : r, at);
  };
  const fill = (from, at) => {
    const week = at.kind === 'week', r = from.error ? from : isTop(from.role) ? withPhone(from, at, hold) : from;
    box.replaceChildren(kinds(), h('div', { class: 'month glass' }, h('button', { 'aria-label': week ? 'השבוע הקודם' : 'החודש הקודם', onclick: () => go1(moveSpan(s, -1)) }, icon('right')), h('strong', { 'aria-live': 'polite' }, at.name), h('button', { 'aria-label': week ? 'השבוע הבא' : 'החודש הבא', onclick: () => go1(moveSpan(s, 1)) }, icon('left'))),
      ...(r.error ? [h('p', { class: 'error' }, r.error === 'out' ? 'הטלפון הזה לא מחובר לסידור.' : why(r.error)), h('button', { class: 'btn', onclick: load }, 'לנסות שוב')] : p ? [waitNote(r.rows.filter((x) => rowKey(x) === (p.only || p.id)), send), ...onePerson(r, p, at, after)] : isTop(r.role) ? [waitNote(r.rows, send), ...everyone(r, at, load)] : myself({ ...r, rows: r.rows.filter((x) => x.mine) }, at, load)).filter(Boolean));
  };
  const send = () => openSend();
  /* now: the worker as it is after the change, when the name changed or two became one. */
  const after = async (now) => { if (now) { p = now; win.el.querySelector('h1').textContent = nameTag(p); } changed(); if (p?.only) win.close(); else await load(); };
  const win = sheet(who ? nameTag(who) : boss ? 'סיכום עובדים' : 'השעות והשכר שלי', h('div', {}, box, h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
  win.layer.shown = load; if (boss) T.pays.add({ win, load }); /* something was changed in the window above it */
  box.append(h('p', {}, 'טוען...')); load();
}
/* ---------- the money inside each day of the schedule ---------- */
/* Only hours that were written, never a guess from the schedule. The server sends a worker only their own rows, and the tips of a day only to the manager and the dev. */
const sumText = (n) => `\u2066${(n / 100).toLocaleString('en-US', { minimumFractionDigits: n % 100 ? 2 : 0, maximumFractionDigits: 2 })}\u2069\u00A0₪`;
const hoursText = (min) => (min === 60 ? 'שעה אחת' : `${min % 60 ? clock(min) : min / 60} שעות`);
function dayMoney(day, shifts, d) {
  const r0 = weekPay(d), boss = isTop(d.me.role), r = r0 && boss ? withPhone(r0, { from: day, to: day }) : r0; if (!r) return null;
  const rows = r.rows.filter((x) => x.day === day && (boss || x.mine)), pool = r.tips.filter((t) => t.day === day).reduce((n, t) => n + t.amount, 0);
  /* One line for each worker and each rate, also when someone worked twice that day. */
  const lines = new Map();
  for (const x of rows) {
    const id = rowKey(x), k = `${boss ? id : 'me'} ${x.rate}`, l = lines.get(k);
    if (l) { l.min += x.min; l.sum += wageOf(x); l.late ||= x.late; } else lines.set(k, { late: x.late, when: x.starts ? hoursOf(x) : '', who: boss ? d.people.find((p) => p.id === id) || { name: x.name || 'בלי שם' } : d.me, min: x.min, rate: x.rate || 0, sum: wageOf(x) });
  }
  const there = new Set(rows.map(rowKey)), waits = new Map(shifts.flatMap((s) => s.who).filter((w) => (boss ? !there.has(w.id) : w.mine && !rows.length)).map((w) => [w.id || 'me', w]));
  if (!lines.size && !waits.size && !pool) return null;
  const wages = rows.reduce((n, x) => n + wageOf(x), 0), given = tipsOf(rows), known = rows.some((x) => x.tip !== null), tip = boss ? pool : given;
  return h('div', { class: 'day-money' }, [...lines.values()].map((l) => h('p', {}, nameLink(nameTag(l.who), pageOf(boss ? l.who : { mine: true }, day), 'strong-name'), ': ', `${hoursText(l.min)}${l.when ? ` (${l.when})` : ''}${l.rate ? ` × ${sumText(l.rate)} = ${sumText(l.sum)}` : ', עוד אין שכר'}`, l.late ? h('span', { class: 'tag late' }, LATE) : null)),
    [...waits.values()].map((w) => h('p', { class: 'wait' }, nameLink(nameTag(w), pageOf(w, day), 'strong-name'), ': ', 'עוד לא נרשמו שעות')),
    lines.size || pool ? [h('p', { class: 'ends' }, h('span', {}, boss ? 'הטיפ של היום' : 'הטיפ שלך'), h('span', {}, boss ? (pool ? sumText(pool) : 'לא נרשם') : known ? sumText(tip) : 'עוד לא נרשם לך')),
      boss && pool > given ? h('p', { class: 'wait' }, given ? `עוד לא חולקו ממנו ${sumText(pool - given)}` : 'הטיפ עוד לא חולק בין העובדים') : null,
      h('p', { class: 'ends all' }, h('b', {}, 'סך הכול ליום'), h('b', {}, sumText(wages + tip)))] : null);
}
/* Whose row it is. Hours that nobody connected belong to the one worker who has exactly that name, so one person is never two lines. */
function rowKey(x) {
  if (x.person) return x.person;
  if (x.key) return x.key; /* a worker of this phone who is not connected to anybody on the server */
  const l = x.name ? (T.data?.people || []).filter((p) => sameName(p.name, x.name)) : [];
  return l.length === 1 ? l[0].id : `name ${x.name}`;
}
const LATE = 'נוספה מאוחר';
/* All the days of one worker: the date, the place, the hours, the wage and the tip. fix: the button that corrects, only for the manager and the dev.
   undo: taking back a shift that the worker added, in the first day. */
const dayLines = (rows, fix, undo) => h('section', { class: 'card glass' }, h('h2', {}, 'ימי העבודה'), rows.map((x) => h('div', { class: 'shift' }, h('div', { class: 'top' }, h('b', {}, dayName(x.day)), x.rate === null ? null : h('strong', {}, x.rate ? money(wageOf(x)) : 'עוד אין שכר')),
  h('div', {}, [x.place || 'בלי מקום', `${clock(x.min)} שעות${x.starts ? ` (${hoursOf(x)})` : ''}`, x.rate ? `${money(x.rate)} לשעה` : ''].filter(Boolean).join(', ')), x.tip > 0 ? h('div', {}, `טיפ ${money(x.tip)}`) : null,
  x.late || x.wait ? h('div', { class: 'tags' }, x.late ? h('span', { class: 'tag late' }, LATE) : null, x.wait ? h('span', { class: 'tag free' }, 'עוד לא בשרת') : null) : null,
  fix ? h('button', { class: 'btn', onclick: () => fix(x) }, 'תיקון המשמרת') : undo && x.undo ? h('button', { class: 'btn', onclick: () => undo(x) }, 'ביטול המשמרת שהוספתי', why1('אפשר ביום הראשון. אחר כך רק המנהל')) : null)));
function tipLines(rows, tips, s, split) {
  const got = rows.filter((x) => x.tip > 0), wait = tips.filter((t) => rows.some((x) => x.shift === t.shift && x.tip === null)), of = (x) => tips.find((t) => t.shift === x.shift);
  const one = (day, place, text, t) => h('div', { class: 'shift' }, h('div', { class: 'top' }, h('b', {}, dayName(day)), h('strong', {}, text)), h('div', {}, place), t && split ? h('button', { class: 'btn', onclick: () => split(t) }, 'חלוקת הטיפ') : null);
  return h('section', { class: 'card glass' }, h('h2', {}, 'טיפים'), line(`סך הטיפים ${s.in}`, '', money(tipsOf(rows))), got.map((x) => one(x.day, x.place, money(x.tip), of(x))),
    ...(wait.length ? [h('p', {}, 'ימים שבהם היה טיפ לכולם ועוד לא חולק. הם לא נספרו למעלה:'), ...wait.map((t) => one(t.day, t.place, money(t.amount), t))] : []), got.length || wait.length ? null : h('p', {}, `אין טיפים ${s.in}.`));
}
function onePerson(r, who, s, after) {
  const rows = r.rows.filter((x) => rowKey(x) === (who.only || who.id)), all = T.data?.people || [], me = all.find((p) => p.id === who.id), boss = isBoss() || !!r.hold;
  const may = isBoss() && who.id && (me?.role !== 'dev' || T.data.me.role === 'dev');
  const split = (t) => shareTip(t, r, after), only = r.hold ? shiftsIn(rows.filter((x) => !x.phone)) : 0;
  const tipBox = !r.state ? tipLines(rows, r.tips, s, boss ? split : null) : h('section', { class: 'card glass' }, h('h2', {}, 'טיפים'), h('p', {}, r.state === 'ask' ? 'בודק בשרת איך הטיפים חולקו...' : r.state === 'off' ? 'אין עכשיו חיבור לשרת, ורק שם רשום כמה טיפ כל עובד קיבל. לכן הטיפים לא נספרו כאן.' : 'הטיפים נרשמים לכל היום ביחד. כמה כל עובד קיבל רואים רק אחרי שהשעות עוברות לשרת.'));
  return [rows.length ? hero(payTotal(rows, tipsOf(rows)), inAll(s)) : null,
    may ? h('div', { class: 'pair' }, h('button', { class: 'btn', onclick: () => renamePerson(who, after) }, 'שנה שם', why1('בכל המשמרות שלו')), h('button', { class: 'btn', onclick: () => openJoin(who, after) }, 'אחד עם עובד אחר', why1('אם נרשם פעמיים'))) : null,
    only ? h('p', {}, `${only === 1 ? 'משמרת אחת כאן נרשמה' : `${only} משמרות כאן נרשמו`} בטלפון אחר, ולא מופיעות ברשימה של הטלפון הזה.`) : null,
    who.only && isBoss() && !String(who.only).startsWith('phone ') ? h('p', {}, 'המשמרות האלה לא מחוברות לעובד. לחץ "תיקון המשמרת" ובחר מי עבד.') : null,
    ...(rows.length ? [placeLines(rows), dayLines(rows, boss ? (x) => fixRow(x, r, after) : null), tipBox] : [h('section', { class: 'empty' }, h('h2', {}, `אין משמרות ${s.in}`), r.state === 'ask' ? h('p', {}, 'בודק בשרת...') : null)])];
}
/* What the server already has is corrected there, and the phone hears of it. What is only on this phone is corrected here. */
function fixRow(x, r, after) {
  const s = x.phone && state.shifts.find((y) => y.id === x.phone);
  if (s && (!x.far || x.wait || r.state)) openShift(s); else openFix(x, r, after);
}
function shareTip(t, r, again) {
  if (!t.far) { toast('קודם מעבירים את המשמרת לשרת, ואז מחלקים את הטיפ.'); return; }
  splitTip(t, r.rows.filter((x) => x.shift === t.shift && x.far), again);
}
function myself(r, s, again) {
  if (!r.rows.length) return [h('section', { class: 'empty' }, h('h2', {}, `אין שעות רשומות ${s.in}`), h('p', {}, 'כאן מופיע מה שהמנהל העביר, ומשמרות שהוספת לבד.'))];
  return [hero(payTotal(r.rows, tipsOf(r.rows)), inAll(s)), placeLines(r.rows), h('p', {}, `רואים את זה: אתה, המנהל והמתכנת.${r.viewers.map((v) => ` ראש הצוות ${v.name} רואה את השעות${v.wages ? ' והשכר' : ', בלי השכר'}.`).join('')}`), dayLines(r.rows, null, (x) => cancelAdded(x, again)), tipLines(r.rows, [], s)];
}
/* The table of all the workers, for the manager and the dev: one line for each, also for whoever did not work this month. Every column adds up
   to the last line, so tips that nobody has divided yet have a line of their own. */
function everyone(r, s, again) {
  const by = new Map((T.data?.people || []).filter((p) => !isTop(p.role)).map((p) => [p.id, []]));
  for (const x of r.rows) { const k = rowKey(x); by.set(k, [...(by.get(k) || []), x]); }
  const personOf1 = (k) => T.data?.people?.find((x) => x.id === k), nameOf = (k, rows) => { const p = personOf1(k); return p ? nameTag(p) : rows.at(-1).name || 'בלי שם'; };
  const pool = r.tips.reduce((n, t) => n + t.amount, 0), given = tipsOf(r.rows), all = payTotal(r.rows, pool);
  const open = r.state ? [] : r.tips.filter((t) => r.rows.some((x) => x.shift === t.shift && x.tip === null));
  /* One worker, one date, two shifts: from before the server stopped it. Nothing is changed here, only shown to the dev. */
  const days = new Map(); if (T.data?.me?.role === 'dev') for (const x of r.rows) { const k = `${rowKey(x)} ${x.day}`; days.set(k, [...(days.get(k) || []), x]); }
  const two = [...days.values()].filter((l) => l.length > 1);
  if (!by.size && !r.tips.length) return [h('section', { class: 'empty' }, h('h2', {}, 'עוד אין עובדים'), h('p', {}, 'מוסיפים עובד ב"עובדים", עם "הוסף עובד".'))];
  const list = [...by].map(([k, rows]) => [k, rows, payTotal(rows, tipsOf(rows))]).sort((a, b) => b[2].min - a[2].min || nameOf(a[0], a[1]).localeCompare(nameOf(b[0], b[1]), 'he'));
  const see = (k, rows) => openPay(personOf1(k) || { id: null, name: nameOf(k, rows), only: k }, s, again), count = (rows) => new Set(rows.map((x) => x.shift)).size;
  const cells = (t) => [h('td', {}, clock(t.min)), h('td', {}, money(t.wages)), h('td', {}, money(t.tips))];
  return [hero(all, inAll(s)),
    r.state ? h('p', {}, r.state === 'ask' ? 'בודק בשרת איך הטיפים חולקו...' : 'אין עכשיו חיבור לשרת. כאן רק מה שרשום בטלפון הזה, ובלי חלוקת הטיפים.') : null,
    h('section', { class: 'card glass' }, h('p', {}, 'לחץ על עובד כדי לראות את הדף שלו, ולתקן שם או משמרת.'), h('table', { class: 'sums' },
      h('thead', {}, h('tr', {}, ['עובד', 'שעות', 'שכר', 'טיפים'].map((x) => h('th', { scope: 'col' }, x)))),
      h('tbody', {}, list.map(([k, rows, t]) => h('tr', { class: 'go', onclick: () => see(k, rows) }, h('th', { scope: 'row' }, h('button', {}, nameOf(k, rows)), h('small', {}, rows.length ? nShifts(count(rows)) : 'בלי משמרות'), personOf1(k) || !/^(name|phone) /.test(k) ? null : h('small', {}, 'לא מחובר לעובד')), cells(t))),
        pool > given ? h('tr', { class: 'rest' }, h('th', { scope: 'row' }, 'טיפים שעוד לא חולקו'), h('td', {}), h('td', {}), h('td', {}, money(pool - given))) : null),
      h('tfoot', {}, h('tr', {}, h('th', { scope: 'row' }, 'סך הכול', h('small', {}, nShifts(list.reduce((n, x) => n + count(x[1]), 0)))), cells(all))))),
    open.length ? h('section', { class: 'card glass alert-box' }, h('h2', {}, 'טיפים שעוד לא חולקו'), h('p', {}, 'הטיפ נכנס לשורה של העובד רק אחרי שמחלקים אותו.'), open.map((t) => h('div', { class: 'shift' }, h('div', { class: 'top' }, h('b', {}, dayName(t.day)), h('strong', {}, money(t.amount))), t.place ? h('div', {}, t.place) : null, h('button', { class: 'btn', onclick: () => shareTip(t, r, again) }, 'לחלק את הטיפ', why1('כמה כל עובד מקבל'))))) : null,
    two.length ? h('section', { class: 'card glass alert-box' }, h('h2', {}, 'אותו עובד פעמיים באותו תאריך'), h('p', {}, 'נרשם לפני שהמערכת התחילה לעצור כפילויות. שום דבר לא נמחק. אם זו טעות, אפשר לתקן בדף של העובד.'), two.map((l) => h('div', { class: 'shift' }, h('b', {}, `${l[0].name || 'בלי שם'}, ${dayName(l[0].day)}`), h('div', {}, l.map((x) => `${clock(x.min)} שעות`).join(' + '))))) : null];
}

/* ---------- correcting, only for the manager and the dev ---------- */
/* After every change here: who is on the server now, and the same change on this phone. */
const settle = async () => { await loadTeam(); await takeFixes(); };
function renamePerson(p, after) {
  const field = h('input', { type: 'text', id: 'p-new', maxlength: '40', autocomplete: 'off' }), error = h('p', { class: 'error', role: 'alert' }); field.value = p.name;
  const store = async (e) => {
    const b = e.currentTarget, n = tidy(field.value, 40); error.textContent = '';
    if (!readable(n)) { error.textContent = 'צריך לכתוב שם.'; return; }
    b.disabled = true; const r = await call('person_name', { p_token: teamToken(), p_person: p.id, p_name: n }); b.disabled = false;
    if (r.error === 'name') {
      const other = serverPeople().find((x) => x.id !== p.id && sameName(x.name, n));
      error.textContent = 'כבר יש עובד בשם הזה. אם זה אותו אדם, סגור כאן ולחץ "אחד עם עובד אחר". אם זה אדם אחר, הוסף שם משפחה.';
      if (other) error.append(h('button', { class: 'btn', onclick: () => { win.close(); openJoin(p, after, other.id); } }, `זה אותו אדם, לאחד עם ${other.name}`));
      return;
    }
    if (r.error) { error.textContent = why(r.error); return; }
    await settle(); win.close(); toast('השם השתנה'); await after({ ...p, ...serverPeople().find((x) => x.id === p.id), name: n });
  };
  const win = sheet('שנה שם', h('div', {}, h('label', { for: 'p-new' }, 'השם הנכון'), field, h('p', {}, 'השם משתנה בכל המשמרות שלו ובסידור. המשמרות, הכסף והקוד נשארים שלו.'), error,
    h('button', { class: 'btn primary', onclick: store }, 'שמירה'), h('button', { class: 'btn plain', onclick: () => win.close() }, 'ביטול')));
}
/* Two that are one person. The one who stays is the manager, or whoever already has a code, so nobody who can enter now is locked out. */
function openJoin(p, after, first) {
  const box = h('div', {}, h('p', {}, 'טוען...')), error = h('p', { class: 'error', role: 'alert' });
  const win = sheet('אחד עם עובד אחר', h('div', {}, box, error, h('button', { class: 'btn plain', onclick: () => win.close() }, 'ביטול')));
  const join = async (me, o) => {
    const stay = isTop(me.role) ? me : isTop(o.role) ? o : o.coded !== me.coded ? (o.coded ? o : me) : o.id === first ? o : me, go = stay === me ? o : me, call1 = (sure) => call('person_merge', { p_token: teamToken(), p_from: go.id, p_to: stay.id, p_sure: sure });
    const same = sameName(go.name, stay.name), a = same ? 'הרישום הכפול' : go.name;
    if (!await ask('לאחד את שניהם?', `כל המשמרות, השעות והטיפים של שניהם יהיו אצל ${stay.name}${stay.role === 'manager' ? ' (המנהל)' : ''}, ו${a} יירד מהרשימה. שום משמרת לא נמחקת והסכומים לא משתנים.${go.coded ? ` הקוד הנוסף של ${go.name} יפסיק לעבוד.` : ''}`, 'כן, לאחד')) return;
    error.textContent = ''; let r = await call1(false);
    if (r.error === 'both') { if (!await ask('שניהם רשומים באותה משמרת', 'בדרך כלל זה אומר שאלה שני אנשים שונים. אם תאחד, שתי השורות יהיו אצל אותו עובד.', 'זה אותו אדם, לאחד', true)) return; r = await call1(true); }
    if (r.error) { error.textContent = why(r.error); return; }
    if (o.id === first && !sameName(stay.name, o.name)) await call('person_name', { p_token: teamToken(), p_person: stay.id, p_name: o.name }); /* the name that was just typed */
    await settle(); win.close(); toast(`אוחדו: ${serverPeople().find((x) => x.id === stay.id)?.name || stay.name}`); await after({ ...stay, ...serverPeople().find((x) => x.id === stay.id) });
  };
  (async () => {
    const r = await call('users', { p_token: teamToken() }); if (!win.el.isConnected) return;
    const me = r.people?.find((x) => x.id === p.id), l = (r.people || []).filter((x) => x !== me && x.role !== 'dev' && !(isTop(me?.role) && isTop(x.role)));
    if (r.error || !me) { box.replaceChildren(h('p', { class: 'error' }, why(r.error || 'gone'))); return; }
    l.sort((a, b) => sameName(b.name, me.name) - sameName(a.name, me.name));
    box.replaceChildren(h('p', {}, l.length ? `מי הוא אותו אדם כמו ${nameTag(me)}?` : 'אין עובד אחר ברשימה.'), h('section', { class: 'card glass' }, l.map((x) => menuRow(nameTag(x), RANK[x.role], () => join(me, x)))));
    const o = l.find((x) => x.id === first); if (o) join(me, o);
  })();
}
/* One shift of one worker that was written wrong. x: the row, r: the month it came from. */
function openFix(x, r, after) {
  let min = x.min; const others = r.rows.filter((y) => y.shift === x.shift && y.id !== x.id), error = h('p', { class: 'error', role: 'alert' }), out = h('p', { class: 'words', 'aria-live': 'polite' });
  const many = [...new Set([...Array.from({ length: 12 }, (_, i) => i * 5), x.min % 60])].sort((a, b) => a - b);
  const hour = h('select', { 'aria-label': 'שעות', onchange: () => show() }, Array.from({ length: 25 }, (_, i) => h('option', { value: String(i) }, String(i)))), minute = h('select', { 'aria-label': 'דקות', onchange: () => show() }, many.map((i) => h('option', { value: String(i) }, pad(i))));
  hour.value = String(Math.floor(x.min / 60)); minute.value = String(x.min % 60);
  const show = () => { min = +hour.value * 60 + +minute.value; error.textContent = ''; out.textContent = `${hoursInWords(min)}, ${money(wageOf({ ...x, min }))}`; };
  const date = h('input', { type: 'date', id: 'x-date', min: '2020-01-01', max: '2099-12-31' }); date.value = x.day;
  const owner = rowKey(x), people = serverPeople().filter((p) => p.role !== 'dev' || p.id === owner), known2 = people.some((p) => p.id === owner);
  const who = h('select', { id: 'x-who' }, known2 ? null : h('option', { value: '' }, x.name || 'בלי שם'), people.map((p) => h('option', { value: p.id }, nameTag(p)))); who.value = known2 ? owner : '';
  const rate = !x.rate ? h('input', { type: 'text', inputmode: 'decimal', id: 'x-rate', autocomplete: 'off' }) : null, there = x.phone && state.shifts.find((y) => y.id === x.phone);
  const store = async (e) => {
    const b = e.currentTarget; if (!goodDate(date.value)) { error.textContent = 'צריך לבחור תאריך.'; return; }
    if (min < 1 || min > 1440) { error.textContent = 'השעות לא נכונות.'; return; }
    const args = { p_hour: x.id, p_min: min === x.min ? null : min, p_day: date.value === x.day ? null : date.value, p_person: who.value && who.value !== x.person ? who.value : null }, wage = rate ? agorot(rate.value) : 0;
    if (!(wage >= 0 && wage <= 999900)) { error.textContent = WAGE_BAD; return; } if (wage) args.p_rate = wage;
    if (args.p_min === null && args.p_day === null && args.p_person === null && !wage) { win.close(); return; }
    if (args.p_day && dateOf(args.p_day) - new Date() > 31 * 864e5 && !await ask('התאריך רחוק', `בחרת ${dayName(args.p_day)} ${args.p_day.slice(0, 4)}. זה נכון?`, 'כן, זה נכון')) return;
    b.disabled = true; const a = await call('hour_fix', { p_token: teamToken(), ...args }); b.disabled = false;
    if (a.error) { error.textContent = why(a.error); return; }
    T.addWait = true; await settle(); win.close(); toast(args.p_person ? `תוקן. המשמרת אצל ${people.find((p) => p.id === args.p_person).name}` : 'המשמרת תוקנה'); await after();
  };
  const win = sheet('תיקון משמרת', h('div', {}, h('p', {}, [x.name || 'בלי שם', dayName(x.day), x.place].filter(Boolean).join(', ')), h('label', {}, 'שעות'), h('div', { class: 'time plain-time' }, hour, h('b', {}, ':'), minute), out,
    h('label', { for: 'x-date' }, 'תאריך'), date, others.length || r.tips.some((t) => t.shift === x.shift) ? h('p', {}, `התאריך הוא של המשמרת כולה, אז הוא ישתנה גם ${[...others.map((y) => `ל${y.name || 'עובד בלי שם'}`), r.tips.some((t) => t.shift === x.shift) ? 'לטיפ של היום הזה' : ''].filter(Boolean).join(' ו')}.`) : null,
    rate ? [h('label', { for: 'x-rate' }, 'שכר לשעה (₪), עוד לא נרשם'), rate] : null, h('label', { for: 'x-who' }, 'של מי המשמרת'), who, x.tip ? h('p', {}, `חלק הטיפ (${money(x.tip)}) נשאר כמו שחולק. אפשר לשנות ב"חלוקת הטיפ".`) : null, error,
    h('button', { class: 'btn primary', onclick: store }, 'שמירה'), there ? h('button', { class: 'btn', onclick: () => { win.close(); openShift(state.shifts.find((y) => y.id === x.phone)); } }, 'שכר, טיפ ומקום', why1('פותח את כל המשמרת')) : null,
    x.added && !others.length ? h('button', { class: 'btn danger', onclick: () => cancelAdded(x, async () => { win.close(); await after(); }) }, 'ביטול המשמרת', why1('העובד הוסיף אותה')) : null, h('button', { class: 'btn plain', onclick: () => win.close() }, 'ביטול')));
  show();
}
/* The same on the phone where the hours are written. Workers who are one person become one, shifts that were corrected on the server are
   corrected here too, and what was changed here by hand meanwhile stays. No shift is deleted. Answers whether this phone knows everything now. */
async function takeFixes() {
  if (DEMO) return true;
  if (!ready || !isTop(myRole()) || read(KEY_DRAFT)) return false;
  const token = teamToken(), r = await call('fixes', { p_token: token });
  if (r.error || token !== teamToken() || read(KEY_DRAFT)) return false;
  T.merged = r.merged; const real = (id) => r.merged[id] || id || '';
  const map = kept(KEY_SENTMAP), sent = sentNow(); for (const k of Object.keys(map)) map[k] = real(map[k]);
  for (const [k, v] of Object.entries(sent.rows)) { const x = JSON.parse(v); if (x.person && r.merged[x.person]) sent.rows[k] = JSON.stringify({ ...x, person: real(x.person) }); }
  write(KEY_SENTMAP, JSON.stringify(map)); write(KEY_SENT, JSON.stringify(sent));
  const people = serverPeople(), link = whoIs(), next = JSON.parse(JSON.stringify(state)), sum = () => JSON.stringify([next.shifts.length, ...next.shifts.flatMap((s) => [s.tip, ...s.rows.map((x) => `${x.id} ${x.min} ${x.rate}`)])]), was = sum();
  let joined = 0, fixed = 0;
  const together = (a, b) => next.shifts.some((s) => s.rows.some((x) => x.workerId === a) && s.rows.some((x) => x.workerId === b)), has = (w) => next.shifts.some((s) => s.rows.some((x) => x.workerId === w.id));
  const live = next.workers.filter((w) => !w.gone).sort((a, b) => !!link[b.id] - !!link[a.id]), stay = [];
  for (const w of [...live, ...next.workers.filter((x) => x.gone && has(x))]) {
    const lost = w.gone && map[w.id] && !link[w.id]; /* someone who was removed from the server, and is not anybody else */
    const l = lost ? [] : stay.filter((k) => (link[w.id] ? link[k.id] === link[w.id] : sameName(k.name, w.name) && !together(k.id, w.id)));
    if (l.length !== 1) { if (!w.gone) stay.push(w); continue; }
    for (const s of next.shifts) for (const x of s.rows) if (x.workerId === w.id) x.workerId = l[0].id;
    w.gone = true; joined++;
  }
  if (sum() !== was) return false;
  for (const w of stay) { const p = people.find((x) => x.id === link[w.id]); if (p && w.name !== p.name && (r.names[p.id] || []).some((n) => sameName(n, w.name))) { w.name = p.name; fixed++; } }
  for (const f of r.rows) {
    const s = next.shifts.find((x) => x.id === f.shift), row = s?.rows.find((x) => `${s.id}/${x.id}` === f.source), old = state.shifts.find((x) => x.id === f.shift); if (!row) continue;
    const look = (d, n, p) => `${d} ${n} ${p || ''}`, here = look(old.date, row.min, link[row.workerId]), now = look(f.day, f.min, f.person);
    if (here === now || !f.was.some((x) => look(x.day, x.min, real(x.person)) === here)) continue;
    if (s.date !== f.day) { s.date = f.day; s.checks = s.checks.filter((c) => c.kind !== 'date'); if (sent.tips[s.id]) sent.tips[s.id] = JSON.stringify({ ...JSON.parse(sent.tips[s.id]), day: f.day }); }
    if (row.min !== f.min) s.checks = s.checks.filter((c) => c.row !== row.id);
    row.min = f.min;
    if (f.person && link[row.workerId] !== f.person) {
      let w = stay.find((x) => link[x.id] === f.person); if (!w) { w = { id: uid(), name: f.name, rate: f.rate / 100, gone: false }; next.workers.push(w); stay.push(w); link[w.id] = map[w.id] = f.person; }
      if (!row.workerId) s.checks = s.checks.filter((c) => c.row !== row.id); row.workerId = w.id;
    }
    fixed++;
  }
  if (joined || fixed) {
    if (known) await copies('readwrite', (s) => s.put({ saved: Date.now(), shifts: state.shifts.length, text: known }, `before-fix-${Date.now()}`)).catch(() => {});
    if (read(KEY_DRAFT)) return false;
    const old = state; state = clean(next); if (!save()) { state = old; return false; }
    for (const [k, v] of Object.entries(link)) if (v && worker(k)) map[k] = v;
    write(KEY_SENTMAP, JSON.stringify(map));
  }
  /* What is the same on both sides was already sent. */
  write(KEY_SENT, JSON.stringify(sent)); const job = toSend();
  for (const x of job.rows) { const f = r.rows.find((y) => y.source === x.source); if (f && alike(f, x)) job.sent.rows[x.source] = JSON.stringify(x); }
  write(KEY_SENT, JSON.stringify(job.sent));
  if ((joined || fixed) && !document.querySelector('dialog[open]')) { draw(true); toast('השמות והמשמרות בטלפון עודכנו לפי התיקונים'); }
  return true;
}
/* Whether the server already has this row. The name is not asked, because it goes with the person. */
const alike = (x, y) => Object.keys(y).every((k) => x[k] === y[k] || (k === 'name' && !!y.person));
/* What a leader sees about the group. The server sends only what the manager allowed, so what is missing here is not on this phone at all. */
function openGroup() {
  let m = today().slice(0, 7), turn = 0; const box = h('div', {}), week = T.week;
  const load = async () => {
    const mine = ++turn, [g, r] = await Promise.all([call('team', { p_token: teamToken(), p_week: week }), call('pay', { p_token: teamToken(), p_month: `${m}-01` })]);
    if (mine !== turn || !win.el.isConnected) return;
    if (g.error || r.error) { box.replaceChildren(h('p', { class: 'error' }, why(g.error || r.error)), h('button', { class: 'btn', onclick: load }, 'לנסות שוב')); return; }
    const member = (x, p) => {
      const rows = r.rows.filter((y) => !y.mine && y.person === p.id), t = payTotal(rows, tipsOf(rows)), at = g.shifts.filter((s) => s.person === p.id);
      const full = x.shifts || x.hours || x.wages ? () => openMember({ ...p, shifts: x.shifts, hours: x.hours, wages: x.wages }, `${m}-01`) : null;
      return h('div', { class: 'shift' }, h('div', { class: 'top' }, nameLink(p.name, full, 'strong-name'), x.wages ? h('strong', {}, money(t.all)) : null),
        x.hours ? h('div', {}, `בחודש הזה: ${clock(t.min)} שעות${x.wages ? `, עבודה ${money(t.wages)}, טיפים ${money(t.tips)}` : ''}`) : null,
        x.shifts ? h('div', {}, at.length ? at.map((s) => h('small', { class: 'when' }, `${dayName(s.day)}, ${hoursOf(s)} ${s.title}`)) : h('small', {}, 'אין משמרות בשבוע שמוצג בסידור')) : null,
        x.hours && rows.length ? h('button', { class: 'btn', onclick: full }, 'לראות כל יום') : null);
    };
    box.replaceChildren(h('div', { class: 'month glass' }, h('button', { 'aria-label': 'החודש הקודם', onclick: () => { m = moveMonth(m, -1); load(); } }, icon('right')), h('strong', { 'aria-live': 'polite' }, monthName(m)), h('button', { 'aria-label': 'החודש הבא', onclick: () => { m = moveMonth(m, 1); load(); } }, icon('left'))),
      ...(g.groups.length ? g.groups.map((x) => h('section', { class: 'card glass' }, h('h2', {}, x.name), h('p', {}, `המנהל פתח לך: ${[x.shifts && 'משמרות', x.hours && 'שעות', x.wages && 'שכר'].filter(Boolean).join(', ') || 'שמות בלבד'}.`), x.members.length ? x.members.map((p) => member(x, p)) : h('p', {}, 'עוד אין עובדים בקבוצה.'))) : [h('p', {}, 'אין לך עכשיו קבוצה.')]));
  };
  const win = sheet('הקבוצה שלי', h('div', {}, box, h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
  box.append(h('p', {}, 'טוען...')); load();
}
function splitTip(t, rows, again) {
  const left = h('p', { class: 'words', 'aria-live': 'polite' }), error = h('p', { class: 'error', role: 'alert' });
  const fields = rows.map((r) => { const el = h('input', { type: 'text', inputmode: 'decimal', id: `tip-${r.id}`, autocomplete: 'off', oninput: () => show() }); el.value = r.tip === null ? '' : String(r.tip / 100); return el; });
  const sum = () => fields.reduce((n, f) => n + agorot(f.value), 0);
  const show = () => { const n = t.amount - sum(); error.textContent = ''; left.textContent = Number.isNaN(n) ? 'יש מספר לא נכון.' : n < 0 ? `חילקת ${money(-n)} יותר מדי.` : n ? `נשאר לחלק ${money(n)}` : 'הכול חולק.'; };
  /* Whole agorot, and the few that are left over go to the first ones, so the parts always add up. */
  const share = (weights) => { const all = weights.reduce((a, b) => a + b, 0) || 1, parts = weights.map((w) => Math.floor(t.amount * w / all)); let rest = t.amount - parts.reduce((a, b) => a + b, 0); for (let i = 0; rest > 0; i = (i + 1) % parts.length) { parts[i]++; rest--; } parts.forEach((p, i) => { fields[i].value = String(p / 100); }); show(); };
  const store = async (e) => {
    const b = e.currentTarget, n = sum();
    if (Number.isNaN(n)) { error.textContent = 'כתוב רק מספרים.'; return; }
    if (n > t.amount) { error.textContent = why('toomuch'); return; }
    b.disabled = true; const r = await call('tip_split', { p_token: teamToken(), p_shift: t.shift, p_parts: Object.fromEntries(rows.map((x, i) => [x.id, agorot(fields[i].value)])) }); b.disabled = false;
    if (r.error) { error.textContent = why(r.error); return; }
    win.close(); toast('הטיפ חולק'); again();
  };
  const win = sheet('חלוקת טיפ', h('div', {}, h('p', {}, `${dayName(t.day)}: ${money(t.amount)}`), h('div', { class: 'pair' }, h('button', { class: 'btn', onclick: () => share(rows.map(() => 1)) }, 'שווה בשווה', why1('כולם מקבלים אותו סכום')), h('button', { class: 'btn', onclick: () => share(rows.map((r) => r.min)) }, 'לפי שעות', why1('מי שעבד יותר מקבל יותר'))),
    rows.map((r, i) => h('div', {}, h('label', { for: `tip-${r.id}` }, `${r.name || 'בלי שם'} (${clock(r.min)} שעות)`), fields[i])), left, error, h('button', { class: 'btn primary', onclick: store }, 'שמירה'), h('button', { class: 'btn plain', onclick: () => win.close() }, 'ביטול')));
  show();
}

/* ---------- sending from the phone, only after approval ---------- */
const kept = (key) => { try { const x = JSON.parse(read(key)); return x && typeof x === 'object' ? x : {}; } catch { return {}; } };
/* What this phone already sent. Another server starts from the beginning. */
const sentNow = () => { const s = kept(KEY_SENT); return s.at === SERVER.url && s.rows && s.tips ? s : { at: SERVER.url, rows: {}, tips: {} }; };
/* Which person in the schedule each worker on the phone is. The same name is connected by itself, only when there is just one like it on both
   sides, and it is shown before anything is sent. */
const byName = (w, list = serverPeople()) => { const l = list.filter((p) => sameName(p.name, w.name)); return l.length === 1 && state.workers.filter((x) => !x.gone && x !== w && sameName(x.name, w.name)).length < 1 ? l[0].id : ''; };
function whoIs() {
  const map = kept(KEY_SENTMAP), list = serverPeople(), out = {};
  for (const w of state.workers) out[w.id] = list.find((p) => p.id === (T.merged?.[map[w.id]] || map[w.id]))?.id || (w.gone && map[w.id] ? '' : byName(w, list));
  return out;
}
function toSend(map = whoIs()) {
  const sent = sentNow(), rows = {}, tips = {}, there = new Set(serverPeople().map((p) => p.id));
  /* Whoever was removed from the server keeps the hours that were already sent under that person. */
  const before = (src) => { try { const id = JSON.parse(sent.rows[src]).person; return id && !there.has(id) ? id : null; } catch { return null; } };
  for (const s of state.shifts) {
    const place = s.placeId ? placeName(s.placeId) : '';
    for (const r of s.rows) rows[`${s.id}/${r.id}`] = { source: `${s.id}/${r.id}`, shift: s.id, person: map[r.workerId] || before(`${s.id}/${r.id}`), name: r.workerId ? worker(r.workerId)?.name || 'בלי שם' : '', place, day: s.date, min: r.min, rate: Math.round(r.rate * 100) };
    if (s.tip) tips[s.id] = { shift: s.id, day: s.date, place, amount: Math.round(s.tip * 100) };
  }
  /* Only what this phone sent and is no longer on it. An empty phone never deletes anything on the server. */
  const goneTips = Object.entries(sent.tips).filter(([k]) => !tips[k]).map(([, v]) => ({ ...JSON.parse(v), amount: 0 }));
  const out = { sent, rows: Object.values(rows).filter((r) => !sent.rows[r.source] || !alike(JSON.parse(sent.rows[r.source]), r)), tips: Object.values(tips).filter((t) => sent.tips[t.shift] !== JSON.stringify(t)), goneTips, remove: Object.keys(sent.rows).filter((k) => !rows[k]) };
  out.shifts = new Set([...out.rows.map((r) => r.shift), ...out.tips.map((t) => t.shift)]).size;
  out.gone = new Set([...out.remove.map((k) => k.split('/')[0]), ...goneTips.map((t) => t.shift)].filter((id) => !state.shifts.some((s) => s.id === id))).size;
  out.any = !!(out.rows.length || out.tips.length || goneTips.length || out.remove.length);
  return out;
}
async function sendAll(job) {
  const { sent } = job, sure = (l) => (job.sure ? l.map((x) => ({ ...x, new: 1 })) : l), steps = [], cut = (list) => Array.from({ length: Math.ceil(list.length / 300) }, (_, i) => list.slice(i * 300, i * 300 + 300));
  /* What was deleted goes first, so a shift that was written again on the same date is not taken for a second one. */
  for (const x of cut(job.remove)) steps.push([[], [], x]);
  for (const x of cut(job.rows)) steps.push([x, [], []]);
  for (const x of cut([...job.tips, ...job.goneTips])) steps.push([[], x, []]);
  for (const [rows, tips, remove] of steps) {
    const r = await call('hours_save', { p_token: teamToken(), p_rows: sure(rows), p_tips: sure(tips), p_remove: remove });
    if (r.error) { job.list = r.list; return r.error; }
    for (const x of rows) sent.rows[x.source] = JSON.stringify(x);
    for (const x of tips) if (x.amount) sent.tips[x.shift] = JSON.stringify(x); else delete sent.tips[x.shift];
    for (const k of remove) delete sent.rows[k];
    write(KEY_SENT, JSON.stringify(sent));
  }
  return '';
}
const nShifts = (n) => (n === 1 ? 'משמרת אחת' : `${n} משמרות`);
async function openSend() {
  const sure = await takeFixes(); /* first what was corrected on the server, so it is not covered by what this phone remembers */
  const map = whoIs(), box = h('div', {}), error = h('p', { class: 'error', role: 'alert' });
  const used = state.workers.filter((w) => state.shifts.some((s) => s.rows.some((r) => r.workerId === w.id)));
  const fill = () => {
    const job = toSend(map), t = payTotal(job.rows, job.tips.reduce((n, x) => n + x.amount, 0)), alone = used.filter((w) => !map[w.id]).length, checks = allChecks().length;
    if (!job.any) { box.replaceChildren(h('p', {}, state.shifts.length ? 'הכול כבר בשרת. אין מה להעביר.' : 'אין משמרות בטלפון הזה.')); return; }
    box.replaceChildren(...[h('p', {}, 'שום דבר לא עובר עד שתאשר. מה שבטלפון נשאר בטלפון.'),
      T.data.me.role === 'dev' && !DEMO ? h('div', { class: 'check' }, h('p', {}, 'זה מעביר את מה שנרשם בטלפון שלך. אם אותן משמרות רשומות גם בטלפון של המנהל, העבר רק מאחד מהם.')) : null,
      h('section', { class: 'card glass' }, h('h2', {}, 'מה יעבור'), line('משמרות', '', String(job.shifts)), line('שעות', '', clock(t.min)), line('שכר', '', money(t.wages)), line('טיפים', '', money(t.tips)), job.gone ? line('יימחקו מהשרת', 'מחקת אותן בטלפון', String(job.gone)) : null),
      h('section', { class: 'card glass' }, h('h2', {}, 'מי זה מי'), h('p', {}, 'כל עובד יראה רק את השעות והשכר שמחוברים אליו. בדוק שהשמות נכונים.'), used.map((w) => {
        const pick = h('select', { id: `who-${w.id}`, onchange: () => { map[w.id] = pick.value; write(KEY_SENTMAP, JSON.stringify(map)); fill(); } }, byName(w) ? null : h('option', { value: '' }, 'לא מחובר (העובדים לא יראו)'), T.data.people.map((p) => h('option', { value: p.id }, p.mine ? `${p.name} (אתה)` : nameTag(p))));
        pick.value = map[w.id]; return h('div', {}, h('label', { for: `who-${w.id}` }, `${workerLabel(w)} בטלפון הוא:`), pick);
      }), alone ? h('p', {}, 'חסר שם? הוסף קודם את העובד ב"הוסף עובד". אפשר גם להעביר עכשיו ולחבר אחר כך.') : null),
      checks ? h('div', { class: 'check' }, h('span', { class: 'tag' }, 'לבדוק'), h('p', {}, `יש ${checks} דברים שעוד מסומנים "לבדוק". אפשר להעביר ולתקן אחר כך: תיקון בטלפון יחכה כאן לאישור.`)) : null,
      error, h('button', { class: 'btn primary big', onclick: async (e) => {
        const b = e.currentTarget; b.disabled = true; error.textContent = ''; write(KEY_SENTMAP, JSON.stringify(map));
        const job1 = { ...toSend(map), sure }, bad = await sendAll(job1); b.disabled = false;
        if (bad) { error.textContent = `${bad === 'twice' ? twiceText(job1.list) : why(bad)} מה שבטלפון לא השתנה, ואפשר לנסות שוב.`; return; }
        win.close(); toast('עבר לשרת. בטלפון הכול נשאר.'); redrawTeam();
      } }, 'אני מאשר, להעביר לשרת', why1('בטלפון הכול נשאר'))].filter(Boolean));
  };
  const win = sheet('העברת שעות ושכר לשרת', h('div', {}, box, h('button', { class: 'btn plain', onclick: () => win.close() }, 'לא עכשיו')));
  fill();
}

/* ---------- shifts that were typed from the list on paper ---------- */
/* They wait on the server, only for the manager and the dev. This puts them on the phone too, once. What was changed by hand on this phone stays
   as it is, and only gets a sign "to check". What was deleted here does not come back. Nothing is ever deleted by this. */
const KEY_PREPARED = 'yomit.prepared';
async function takePrepared() {
  if (DEMO || !ready || T.taking || T.prepared === teamToken() || Date.now() < (T.takeAt || 0) || !isTop(myRole()) || document.querySelector('dialog[open]') || read(KEY_DRAFT)) return;
  T.taking = true; T.takeAt = Date.now() + 15000;
  try {
    const token = teamToken(), r = await call('prepared', { p_token: token });
    if (['old', 'trial'].includes(r.error)) T.prepared = token;
    if (r.error || token !== teamToken()) return;
    const wait = r.list.filter((b) => !kept(KEY_PREPARED)[b.id]); let n = 0;
    if (wait.length) {
      await loadTeam(); /* who is on the server now */
      if (T.offline || token !== teamToken() || document.querySelector('dialog[open]') || read(KEY_DRAFT)) return;
      await takeFixes();
      for (const b of wait) { const x = await takeBox(b, r); if (x === null) return; n += x; write(KEY_PREPARED, JSON.stringify({ ...kept(KEY_PREPARED), [b.id]: today() })); }
    }
    T.prepared = token; if (n) await takeFixes();
    if (n) { if (!document.querySelector('dialog[open]')) draw(true); toast(`${nShifts(n)} עודכנו לפי הרשימה. מה שלא ברור מסומן "לבדוק"`); }
  } finally { T.taking = false; }
}
async function takeBox(b, there) {
  /* One more copy of what was here, which nothing deletes. */
  if (!isEmpty(state) && known) await copies('readwrite', (s) => s.put({ saved: Date.now(), shifts: state.shifts.length, text: known }, `before-${b.id}`)).catch(() => {});
  const next = JSON.parse(JSON.stringify(state)), map = kept(KEY_SENTMAP), to = {}, known1 = new Set(serverPeople().map((p) => p.id)); let n = 0;
  for (const w of b.workers) {
    let here = next.workers.find((x) => x.id === w.id) || next.workers.find((x) => !x.gone && sameName(x.name, w.name));
    if (!here) { here = { id: w.id, name: w.name, rate: w.rate, gone: false }; next.workers.push(here); } else if (w.was && here.name === w.was) here.name = w.name;
    to[w.id] = here.id; if (!known1.has(map[here.id])) map[here.id] = T.merged?.[w.person] || w.person;
  }
  let spot = next.places.find((x) => x.id === b.place.id) || next.places.find((x) => !x.gone && sameName(x.name, b.place.name));
  if (!spot) { spot = { id: b.place.id, name: b.place.name, note: b.place.note, gone: false, checks: [] }; next.places.push(spot); }
  spot.checks = spot.checks.filter((c) => !b.place.answered.includes(c.id));
  const core = (date, tip, rows) => JSON.stringify([date, tip, rows.map((r) => [r.id, r.workerId, r.min, r.rate])]), look = (s) => core(s.date, s.tip, s.rows);
  const mine = (rows) => rows.map(([id, w, min, rate]) => ({ id, workerId: w ? to[w] : null, min, rate })), like = (date, rows) => JSON.stringify([date, rows.map((r) => `${r.workerId} ${r.min}`).sort()]);
  const ids = new Set(b.shifts.map((s) => s.id)), some = next.shifts.some((s) => ids.has(s.id));
  for (const s of b.shifts) {
    const rows = mine(s.rows), good = { id: s.id, date: s.date, placeId: spot.id, tip: s.tip, checks: s.checks, rows }, here = next.shifts.find((x) => x.id === s.id);
    if (here) {
      const was = s.was, old = core(was.date, was.tip, mine(was.rows)), now = look(here), left = new Set(here.checks.map((c) => c.id));
      /* A question that was already answered here is not asked again. */
      const asks = s.checks.filter((c) => !was.checks.includes(c.id) || left.has(c.id));
      if (now === old || now === look(good)) { if (now !== look(good)) n++; Object.assign(here, { tip: s.tip, rows, checks: asks }); }
      else here.checks.push(...asks.filter((c) => !left.has(c.id) && (!c.row || here.rows.some((r) => r.id === c.row))), ...(old === look(good) ? [] : [{ id: `${s.id}list`, kind: 'list', row: null, text: s.text }]));
      continue;
    }
    if (some) continue;
    const typed1 = next.shifts.findIndex((x) => !ids.has(x.id) && like(x.date, x.rows) === like(s.date, rows) && (x.tip || null) === s.tip);
    if (typed1 >= 0) next.shifts.splice(typed1, 1);
    else if (next.shifts.some((x) => x.date === s.date)) good.checks = [...good.checks, { id: `${s.id}two`, kind: 'list', row: null, text: 'ביום הזה כבר הייתה רשומה משמרת אחרת בטלפון. בדוק שזו לא אותה משמרת פעמיים.' }];
    next.shifts.push(good); n++;
  }
  const old = state; state = clean(next); if (!save()) { state = old; return null; }
  write(KEY_SENTMAP, JSON.stringify(map));
  /* What is on the server exactly like here was already sent. */
  const job = toSend(), equal = (x, y) => !!y && alike(y, x);
  for (const x of job.rows) if (equal(x, there.rows.find((y) => y.source === x.source))) job.sent.rows[x.source] = JSON.stringify(x);
  for (const x of job.tips) if (equal(x, there.tips.find((y) => y.shift === x.shift))) job.sent.tips[x.shift] = JSON.stringify(x);
  write(KEY_SENT, JSON.stringify(job.sent));
  return n;
}

/* ---------- the security check ---------- */
/* Runs on the real server, from the phone of the manager or the dev: makes two test workers and a test leader, and they try to reach what is not theirs. */
function openCheck() {
  const list = h('div', {}), go1 = h('button', { class: 'btn primary', onclick: () => run() }, 'להתחיל את הבדיקה');
  const win = sheet('בדיקה שהשכר מוסתר', h('div', {}, h('p', {}, `יומית יוצרת שני עובדי בדיקה וראש צוות לבדיקה, נכנסת בתור כל אחד מהם ומנסה לראות ולשנות דברים שאסור. בסוף הם נמחקים.${DEMO ? ' במצב בדיקה גם השרת מזויף.' : ''}`), list, go1, h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
  async function run() {
    go1.disabled = true; list.replaceChildren();
    let bad = 0; const boss = teamToken(), NAMES = ['בדיקה א', 'בדיקה ב', 'בדיקה ראש צוות'], GROUP = 'קבוצת בדיקה', tag = `test${uid()}`.slice(0, 30), day = today(), new64 = () => hex(crypto.getRandomValues(new Uint8Array(32)));
    const show = (good, text, word = 'נחסם') => { if (!good) bad++; list.append(h('div', { class: `line proof ${good ? '' : 'bad'}` }, h('span', {}, text), h('b', {}, good ? `✓ ${word}` : '✗ נכשל'))); };
    const need = async (fn, args, t = boss) => { const r = await call(fn, { p_token: t, ...args }); if (r.error) throw new Error(why(r.error)); return r; };
    const people = async () => (await need('state', { p_week: day })).people, clear = async () => { for (const g of (await need('state', { p_week: day })).groups) if (g.name === GROUP) await call('group_remove', { p_token: boss, p_id: g.id }); for (const p of await people()) if (NAMES.includes(p.name)) await call('person_remove', { p_token: boss, p_person: p.id }); };
    let race = null, sentTest = false;
    try {
      if ((await call('users', { p_token: boss })).error === 'old') throw new Error(why('old'));
      await clear();
      const [A, B2, L] = [await need('person_add', { p_name: NAMES[0] }), await need('person_add', { p_name: NAMES[1] }), await need('person_add', { p_name: NAMES[2] })], a = new64(), b = new64(), l = new64();
      for (const [p, t] of [[A, a], [B2, b], [L, l]]) { const r = await call('login', { p_name: p.name, p_code: p.code, p_token: t, p_label: 'בדיקה' }); if (r.error) throw new Error(why(r.error)); }
      const all = await people(), id = (n) => all.find((p) => p.name === n).id, row = (k, n, rate) => ({ source: `${tag}/${k}`, shift: tag, person: id(n), name: n, place: '', day, min: 60, rate });
      sentTest = true; await need('hours_save', { p_rows: [row('a', NAMES[0], 77700), row('b', NAMES[1], 5000)], p_tips: [{ shift: tag, day, place: '', amount: 1000 }], p_remove: [] });
      const month1 = { p_month: `${day.slice(0, 7)}-01` }, mine = await need('pay', month1, b), text = JSON.stringify(mine);
      if (!mine.rows.some((x) => x.rate === 5000)) throw new Error('העובד לא רואה את השעות של עצמו.');
      show(mine.rows.length === 1 && !/77700/.test(text) && !text.includes(NAMES[0]), 'עובד מנסה לראות שכר של עובד אחר');
      show(!mine.tips.length, 'עובד מנסה לראות את הטיפ של כולם');
      show((await call('hours_save', { p_token: b, p_rows: [row('a', NAMES[0], 100)], p_tips: [], p_remove: [] })).error === 'manager', 'עובד מנסה לשנות שכר של עובד אחר');
      show((await call('hours_save', { p_token: b, p_rows: [row('b', NAMES[1], 99900)], p_tips: [], p_remove: [] })).error === 'manager', 'עובד מנסה להעלות לעצמו את השכר');
      show((await call('tip_split', { p_token: b, p_shift: tag, p_parts: {} })).error === 'manager', 'עובד מנסה לחלק טיפים');
      show((await call('pay', { p_token: new64(), ...month1 })).error === 'out', 'מישהו זר בלי קוד מנסה לראות שכר');
      const seen = await need('state', { p_week: day }, b); show(!seen.people && !/"(rate|tip|min)"/.test(JSON.stringify(seen)), 'חיפוש שכר בתוך הסידור המשותף');
      if (!DEMO) {
        let got = false; for (const [path, extra] of [['hours', { 'Accept-Profile': 'yomit' }], ['hours', {}], ['wages', { 'Accept-Profile': 'yomit' }], ['groups', { 'Accept-Profile': 'yomit' }], ['tips', { 'Accept-Profile': 'yomit' }], ['people', { 'Accept-Profile': 'yomit' }]]) { const r = await fetch(`${SERVER.url}/rest/v1/${path}?select=*`, { cache: 'no-store', credentials: 'omit', headers: { apikey: SERVER.key, ...extra } }); if (r.ok) got = true; }
        show(!got, 'פנייה ישירה לטבלאות דרך הדפדפן');
      }
      /* The leader has only the second worker, and may see hours but not wages. */
      const G = { p_id: null, p_name: GROUP, p_leader: id(NAMES[2]), p_members: [id(NAMES[1])], p_shifts: true, p_hours: true, p_wages: false }; G.p_id = (await need('group_save', G)).id;
      const led = await need('pay', month1, l), team = JSON.stringify(await need('team', { p_week: day }, l)), seenBy = JSON.stringify(led);
      if (!led.rows.some((x) => x.person === id(NAMES[1]))) throw new Error('ראש הצוות לא רואה את השעות שמותר לו.');
      show(!/77700/.test(seenBy) && !seenBy.includes(NAMES[0]) && !team.includes(NAMES[0]), 'ראש צוות מנסה לראות עובד שלא בקבוצה שלו');
      show(led.rows.every((x) => x.mine || (x.rate === null && x.tip === null)) && !led.tips.length, 'ראש צוות מנסה לראות שכר, כשמותר לו רק שעות');
      show((await call('group_save', { p_token: l, ...G, p_wages: true, p_members: [id(NAMES[0]), id(NAMES[1])] })).error === 'manager', 'ראש צוות מנסה להרחיב לעצמו את ההרשאות');
      show((await call('hours_save', { p_token: l, p_rows: [row('b', NAMES[1], 100)], p_tips: [], p_remove: [] })).error === 'manager', 'ראש צוות מנסה לשנות שכר בקבוצה שלו');
      show((await call('manager_set', { p_token: b, p_person: id(NAMES[1]) })).error === 'dev' && (await call('manager_set', { p_token: l, p_person: id(NAMES[2]) })).error === 'dev', 'עובד וראש צוות מנסים להפוך למנהל');
      const denied = async (fn, args, word) => (await Promise.all([b, l].map((t) => call(fn, { p_token: t, ...args })))).every((x) => x.error === word), dev = all.find((p) => p.role === 'dev'), head = all.find((p) => p.role === 'manager');
      show(await denied('users', {}, 'manager'), 'עובד וראש צוות מנסים לראות את כל המשתמשים והקודים');
      show(await denied('person_add', { p_name: 'בדיקה ד' }, 'manager') && await denied('person_code', { p_person: id(NAMES[0]) }, 'manager') && await denied('prepared', {}, 'manager'), 'עובד וראש צוות מנסים להוסיף משתמש או ליצור קוד');
      const hourA = (await need('pay', month1)).rows.find((x) => x.shift === tag && x.rate === 77700)?.id;
      show(await denied('person_name', { p_person: id(NAMES[0]), p_name: 'x' }, 'manager') && await denied('person_merge', { p_from: id(NAMES[0]), p_to: id(NAMES[1]) }, 'manager') && await denied('hour_fix', { p_hour: hourA, p_min: 600 }, 'manager') && await denied('fixes', {}, 'manager'), 'עובד וראש צוות מנסים לשנות שם, לאחד עובדים או לתקן משמרת');
      show(await denied('watch', {}, 'dev') && (T.data?.me?.role !== 'manager' || (await call('watch', { p_token: boss })).error === 'dev'), 'מי שאינו מתכנת מנסה לראות אזהרות על ניסיונות כניסה');
      show(await denied('release', { p_person: id(NAMES[0]) }, 'manager'), 'עובד וראש צוות מנסים לנתק מכשיר של מישהו אחר');
      show(await denied('power', { p_stop: false }, 'dev'), 'עובד וראש צוות מנסים להפעיל ולעצור את האפליקציה');
      show((await call('login', { p_name: A.name, p_code: A.code, p_token: new64(), p_label: 'בדיקה' })).error === 'busy', 'מכשיר שני מנסה להיכנס עם אותו קוד');
      const listed = (await need('users', {})).people; show(listed.filter((p) => isTop(p.role)).every((p) => !p.code) && listed.some((p) => p.code === A.code), 'הקודים של המתכנת והמנהל לא נמצאים ברשימה', 'תקין');
      if (T.data?.me?.role === 'manager') show((await Promise.all([dev, head].map((p) => call('release', { p_token: boss, p_person: p.id })))).every((x) => x.error === 'rank') && (await Promise.all([dev, head].map((p) => call('person_code', { p_token: boss, p_person: p.id })))).every((x) => x.error === 'rank'), 'מנהל מנסה להחליף את הקוד של המתכנת ושל המנהל');
      if (T.data?.me?.role === 'manager') show((await call('manager_set', { p_token: boss, p_person: null })).error === 'dev', 'מנהל מנסה למנות מנהל אחר');
      const after = (await need('pay', month1)).rows.filter((x) => x.shift === tag); show(after.length === 2 && after.some((x) => x.rate === 77700) && after.some((x) => x.rate === 5000), 'אחרי כל הניסיונות, השכר לא השתנה', 'תקין');
      /* Two at the same moment for one place, in an empty week far ahead. */
      for (let w = 45; w < 52 && !race; w++) { const week = weekOf(addDays(day, w * 7)), s = await need('state', { p_week: week }); if (s.state === 'none' && !s.shifts.length) race = { week }; }
      if (race) {
        await need('shift_save', { p_id: null, p_day: race.week, p_starts: '08:00', p_ends: '09:00', p_title: 'בדיקה', p_need: 1 }); race.id = (await need('state', { p_week: race.week })).shifts[0].id; await need('week', { p_week: race.week, p_state: 'open' });
        const two = await Promise.all([a, b].map((t) => call('pick', { p_token: t, p_shift: race.id }))), got = (await need('state', { p_week: race.week })).shifts[0].who.length;
        show(two.filter((x) => x.ok).length === 1 && two.some((x) => x.error === 'full') && got === 1, 'שניים לחצו באותו רגע, ורק אחד קיבל', 'תקין');
      }
      list.append(h('p', { class: 'words' }, bad ? 'משהו לא נחסם. אל תשתמש בשכר בשרת עד שזה מתוקן.' : 'הכול נחסם. כל אחד רואה רק מה שמותר לדרגה שלו.'));
    } catch (e) { list.append(h('p', { class: 'error' }, `הבדיקה לא הושלמה: ${e.message}`)); } finally {
      if (race?.id) await call('shift_remove', { p_token: boss, p_id: race.id });
      if (race) await call('week', { p_token: boss, p_week: race.week, p_state: 'draft' });
      if (sentTest) await call('hours_save', { p_token: boss, p_rows: [], p_tips: [{ shift: tag, day, place: '', amount: 0 }], p_remove: [`${tag}/a`, `${tag}/b`] });
      await clear().catch(() => {}); await loadTeam(); go1.disabled = false; go1.textContent = 'לבדוק שוב';
    }
  }
}
