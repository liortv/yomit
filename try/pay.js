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

/* ---------- seeing ---------- */
function openPay() {
  let m = today().slice(0, 7), turn = 0;
  const box = h('div', {}), boss = isBoss();
  const load = async () => {
    const mine = ++turn, r = await call('pay', { p_token: teamToken(), p_month: `${m}-01` });
    if (mine !== turn || !win.el.isConnected) return;
    box.replaceChildren(h('div', { class: 'month glass' }, h('button', { 'aria-label': 'החודש הקודם', onclick: () => { m = moveMonth(m, -1); load(); } }, icon('right')), h('strong', { 'aria-live': 'polite' }, monthName(m)), h('button', { 'aria-label': 'החודש הבא', onclick: () => { m = moveMonth(m, 1); load(); } }, icon('left'))),
      ...(r.error ? [h('p', { class: 'error' }, r.error === 'out' ? 'הטלפון הזה לא מחובר לסידור.' : why(r.error)), h('button', { class: 'btn', onclick: load }, 'לנסות שוב')] : isTop(r.role) ? everyone(r, load) : myself({ ...r, rows: r.rows.filter((x) => x.mine) })).filter(Boolean));
  };
  const win = sheet(boss ? 'שעות ושכר של כולם' : 'השעות והשכר שלי', h('div', {}, box, h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
  box.append(h('p', {}, 'טוען...')); load();
}
const payLine = (r) => h('div', { class: 'shift' }, h('div', { class: 'top' }, h('b', {}, dayName(r.day)), h('strong', {}, money(wageOf(r) + (r.tip || 0)))),
  h('div', {}, [r.place, `${clock(r.min)} שעות`, r.rate === null ? '' : `${money(r.rate)} לשעה`].filter(Boolean).join(', ')), r.tip ? h('div', {}, `כולל טיפ ${money(r.tip)}`) : null);
function myself(r) {
  if (!r.rows.length) return [h('section', { class: 'empty' }, h('h2', {}, 'אין שעות רשומות בחודש הזה'), h('p', {}, 'השעות מופיעות כאן אחרי שהמנהל מעביר אותן.'))];
  return [hero(payTotal(r.rows, tipsOf(r.rows))), h('p', {}, `רואים את זה: אתה, המנהל והמתכנת.${r.viewers.map((v) => ` ראש הצוות ${v.name} רואה את השעות${v.wages ? ' והשכר' : ', בלי השכר'}.`).join('')}`), h('section', { class: 'card glass' }, r.rows.map(payLine))];
}
function everyone(r, again) {
  const by = new Map();
  for (const x of r.rows) { const k = x.person || `name ${x.name}`; by.set(k, [...(by.get(k) || []), x]); }
  const nameOf = (k, rows) => T.data?.people?.find((p) => p.id === k)?.name || rows.at(-1).name || 'בלי שם';
  const pool = r.tips.reduce((n, t) => n + t.amount, 0), given = tipsOf(r.rows);
  const open = r.tips.filter((t) => r.rows.some((x) => x.shift === t.shift && x.tip === null));
  if (!r.rows.length && !r.tips.length) return [h('section', { class: 'empty' }, h('h2', {}, 'אין שעות בחודש הזה'), h('p', {}, 'כאן מופיע מה שהעברת לשרת.'))];
  return [hero(payTotal(r.rows, pool)),
    open.length ? h('section', { class: 'card glass alert-box' }, h('h2', {}, 'טיפים שעוד לא חולקו'), h('p', {}, 'כל עובד יראה את החלק שלו רק אחרי שתחלק.'), open.map((t) => h('div', { class: 'shift' }, h('div', { class: 'top' }, h('b', {}, dayName(t.day)), h('strong', {}, money(t.amount))), t.place ? h('div', {}, t.place) : null, h('button', { class: 'btn', onclick: () => splitTip(t, r.rows.filter((x) => x.shift === t.shift), again) }, 'לחלק את הטיפ', why1('כמה כל עובד מקבל'))))) : null,
    h('section', { class: 'card glass' }, h('h2', {}, 'לפי עובד'), h('p', {}, 'לחץ על שם כדי לראות כל יום.'), [...by].map(([k, rows]) => [k, rows, payTotal(rows, tipsOf(rows))]).sort((a, b) => b[2].all - a[2].all).map(([k, rows, t]) => h('button', { class: 'shift', onclick: () => {
      const win = sheet(nameOf(k, rows), h('div', {}, h('p', {}, monthName(r.month.slice(0, 7))), hero(t), h('section', { class: 'card glass' }, rows.map(payLine)), h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
    } }, h('div', { class: 'top' }, h('b', {}, nameOf(k, rows)), h('strong', {}, money(t.all))), h('div', {}, `${clock(t.min)} שעות, עבודה ${money(t.wages)}, טיפים ${money(t.tips)}`), String(k).startsWith('name ') ? h('small', {}, 'לא מחובר לעובד בסידור.') : null)),
    pool > given ? line('טיפים שלא חולקו', '', money(pool - given)) : null)];
}
/* What a leader sees about the group. The server sends only what the manager allowed, so what is missing here is not on this phone at all. */
function openGroup() {
  let m = today().slice(0, 7), turn = 0; const box = h('div', {}), week = T.week;
  const load = async () => {
    const mine = ++turn, [g, r] = await Promise.all([call('team', { p_token: teamToken(), p_week: week }), call('pay', { p_token: teamToken(), p_month: `${m}-01` })]);
    if (mine !== turn || !win.el.isConnected) return;
    if (g.error || r.error) { box.replaceChildren(h('p', { class: 'error' }, why(g.error || r.error)), h('button', { class: 'btn', onclick: load }, 'לנסות שוב')); return; }
    const member = (x, p) => {
      const rows = r.rows.filter((y) => !y.mine && y.person === p.id), t = payTotal(rows, tipsOf(rows)), at = g.shifts.filter((s) => s.person === p.id);
      return h('div', { class: 'shift' }, h('div', { class: 'top' }, h('b', {}, p.name), x.wages ? h('strong', {}, money(t.all)) : null),
        x.hours ? h('div', {}, `בחודש הזה: ${clock(t.min)} שעות${x.wages ? `, עבודה ${money(t.wages)}, טיפים ${money(t.tips)}` : ''}`) : null,
        x.shifts ? h('div', {}, at.length ? at.map((s) => h('small', { class: 'when' }, `${dayName(s.day)}, ${hoursOf(s)} ${s.title}`)) : h('small', {}, 'אין משמרות בשבוע שמוצג בסידור')) : null,
        x.hours && rows.length ? h('button', { class: 'btn', onclick: () => { const one = sheet(p.name, h('div', {}, h('p', {}, monthName(m)), rows.map((y) => (y.rate === null ? h('div', { class: 'shift' }, h('b', {}, dayName(y.day)), h('div', {}, [y.place, `${clock(y.min)} שעות`].filter(Boolean).join(', '))) : payLine(y))), h('button', { class: 'btn plain', onclick: () => one.close() }, 'סגירה'))); } }, 'לראות כל יום') : null);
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
/* Which person in the schedule each worker on the phone is. The same name is connected by itself, and it is shown before anything is sent. */
function whoIs() {
  const map = kept(KEY_SENTMAP), list = serverPeople(), out = {};
  for (const w of state.workers) out[w.id] = map[w.id] === '' ? '' : list.find((p) => p.id === map[w.id])?.id || list.find((p) => p.name.toLowerCase() === w.name.toLowerCase())?.id || '';
  return out;
}
function toSend(map = whoIs()) {
  const sent = sentNow(), rows = {}, tips = {}, there = new Set(serverPeople().map((p) => p.id));
  /* Whoever was removed from the server keeps the hours that were already sent under that person. */
  const before = (src) => { try { const id = JSON.parse(sent.rows[src]).person; return id && !there.has(id) ? id : null; } catch { return null; } };
  for (const s of state.shifts) {
    const place = s.placeId ? placeName(s.placeId) : '';
    for (const r of s.rows) rows[`${s.id}/${r.id}`] = { source: `${s.id}/${r.id}`, shift: s.id, person: map[r.workerId] || before(`${s.id}/${r.id}`), name: r.workerId ? workerName(r.workerId) : '', place, day: s.date, min: r.min, rate: Math.round(r.rate * 100) };
    if (s.tip) tips[s.id] = { shift: s.id, day: s.date, place, amount: Math.round(s.tip * 100) };
  }
  /* Only what this phone sent and is no longer on it. An empty phone never deletes anything on the server. */
  const goneTips = Object.entries(sent.tips).filter(([k]) => !tips[k]).map(([, v]) => ({ ...JSON.parse(v), amount: 0 }));
  const out = { sent, rows: Object.values(rows).filter((r) => sent.rows[r.source] !== JSON.stringify(r)), tips: Object.values(tips).filter((t) => sent.tips[t.shift] !== JSON.stringify(t)), goneTips, remove: Object.keys(sent.rows).filter((k) => !rows[k]) };
  out.shifts = new Set([...out.rows.map((r) => r.shift), ...out.tips.map((t) => t.shift)]).size;
  out.gone = new Set([...out.remove.map((k) => k.split('/')[0]), ...goneTips.map((t) => t.shift)].filter((id) => !state.shifts.some((s) => s.id === id))).size;
  out.any = !!(out.rows.length || out.tips.length || goneTips.length || out.remove.length);
  return out;
}
async function sendAll(job) {
  const { sent } = job, steps = [], cut = (list) => Array.from({ length: Math.ceil(list.length / 300) }, (_, i) => list.slice(i * 300, i * 300 + 300));
  for (const x of cut(job.rows)) steps.push([x, [], []]);
  for (const x of cut([...job.tips, ...job.goneTips])) steps.push([[], x, []]);
  for (const x of cut(job.remove)) steps.push([[], [], x]);
  for (const [rows, tips, remove] of steps) {
    const r = await call('hours_save', { p_token: teamToken(), p_rows: rows, p_tips: tips, p_remove: remove });
    if (r.error) return r.error;
    for (const x of rows) sent.rows[x.source] = JSON.stringify(x);
    for (const x of tips) if (x.amount) sent.tips[x.shift] = JSON.stringify(x); else delete sent.tips[x.shift];
    for (const k of remove) delete sent.rows[k];
    write(KEY_SENT, JSON.stringify(sent));
  }
  return '';
}
const nShifts = (n) => (n === 1 ? 'משמרת אחת' : `${n} משמרות`);
function openSend() {
  const map = whoIs(), box = h('div', {}), error = h('p', { class: 'error', role: 'alert' });
  const used = state.workers.filter((w) => state.shifts.some((s) => s.rows.some((r) => r.workerId === w.id)));
  const fill = () => {
    const job = toSend(map), t = payTotal(job.rows, job.tips.reduce((n, x) => n + x.amount, 0)), alone = used.filter((w) => !map[w.id]).length, checks = allChecks().length;
    if (!job.any) { box.replaceChildren(h('p', {}, state.shifts.length ? 'הכול כבר בשרת. אין מה להעביר.' : 'אין משמרות בטלפון הזה.')); return; }
    box.replaceChildren(...[h('p', {}, 'שום דבר לא עובר עד שתאשר. מה שבטלפון נשאר בטלפון.'),
      T.data.me.role === 'dev' && !DEMO ? h('div', { class: 'check' }, h('p', {}, 'זה מעביר את מה שנרשם בטלפון שלך. אם אותן משמרות רשומות גם בטלפון של המנהל, העבר רק מאחד מהם.')) : null,
      h('section', { class: 'card glass' }, h('h2', {}, 'מה יעבור'), line('משמרות', '', String(job.shifts)), line('שעות', '', clock(t.min)), line('שכר', '', money(t.wages)), line('טיפים', '', money(t.tips)), job.gone ? line('יימחקו מהשרת', 'מחקת אותן בטלפון', String(job.gone)) : null),
      h('section', { class: 'card glass' }, h('h2', {}, 'מי זה מי'), h('p', {}, 'כל עובד יראה רק את השעות והשכר שמחוברים אליו. בדוק שהשמות נכונים.'), used.map((w) => {
        const pick = h('select', { id: `who-${w.id}`, onchange: () => { map[w.id] = pick.value; write(KEY_SENTMAP, JSON.stringify(map)); fill(); } }, h('option', { value: '' }, 'לא מחובר (העובדים לא יראו)'), T.data.people.map((p) => h('option', { value: p.id }, p.mine ? `${p.name} (אתה)` : p.name)));
        pick.value = map[w.id]; return h('div', {}, h('label', { for: `who-${w.id}` }, `${w.name} בטלפון הוא:`), pick);
      }), alone ? h('p', {}, 'חסר שם? הוסף קודם את העובד ב"הוספת עובד חדש". אפשר גם להעביר עכשיו ולחבר אחר כך.') : null),
      checks ? h('div', { class: 'check' }, h('span', { class: 'tag' }, 'לבדוק'), h('p', {}, `יש ${checks} דברים שעוד מסומנים "לבדוק". אפשר להעביר ולתקן אחר כך: תיקון בטלפון יחכה כאן לאישור.`)) : null,
      error, h('button', { class: 'btn primary big', onclick: async (e) => {
        const b = e.currentTarget; b.disabled = true; error.textContent = ''; write(KEY_SENTMAP, JSON.stringify(map));
        const bad = await sendAll(toSend(map)); b.disabled = false;
        if (bad) { error.textContent = `${why(bad)} מה שבטלפון לא השתנה, ואפשר לנסות שוב.`; return; }
        win.close(); toast('עבר לשרת. בטלפון הכול נשאר.'); redrawTeam();
      } }, 'אני מאשר, להעביר לשרת', why1('בטלפון הכול נשאר'))].filter(Boolean));
  };
  const win = sheet('העברת שעות ושכר לשרת', h('div', {}, box, h('button', { class: 'btn plain', onclick: () => win.close() }, 'לא עכשיו')));
  fill();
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
