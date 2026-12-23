'use strict';
/* סידור עבודה: the part that everyone shares, with names only. Hours, wages and tips are in pay.js.
   What a person may do is decided by the server, not here. The key below only says which project to talk to, and is meant to be public. */
const SERVER = { url: '', key: '' };
const KEY_TEAM = 'yomit.team', KEY_NEWTOKEN = 'yomit.teamtoken', KEY_TEAMLAST = 'yomit.teamlast', KEY_TEAMLINK = 'yomit.teamlink', KEY_MODE = 'yomit.mode';
const teamOn = () => DEMO || !!(SERVER.url && SERVER.key);
const T = { data: null, week: null, note: '', offline: '', turn: 0, busy: false, anyway: false };
let teamShell = false, leaveShell = null;

const WHY = {
  wrong: 'השם או הקוד לא נכונים. כתוב אותם בדיוק כמו בהודעה שקיבלת.', slow: 'יותר מדי ניסיונות. נסה שוב בעוד רבע שעה.', again: 'משהו השתבש. נסה שוב.',
  full: 'המשמרת כבר מלאה. מישהו הספיק לפניך.', closed: 'הסידור סגור לשינויים. דבר עם המנהל.', past: 'המשמרת כבר התחילה.', overlap: 'יש כבר משמרת אחרת באותן שעות.',
  gone: 'זה כבר לא קיים. הסידור התעדכן.', notmine: 'זו לא משמרת שלך.', manager: 'רק המנהל יכול לעשות את זה.', many: 'כבר רשומים יותר אנשים. הסר קודם מישהו.',
  notempty: 'בשבוע הזה כבר יש משמרות.', empty: 'בשבוע הקודם אין משמרות להעתיק.', name: 'כבר יש עובד עם השם הזה. הוסף שם משפחה.', toomuch: 'זה יותר מהטיפ שהיה.', bad: 'חסר משהו או שמשהו לא נכון. בדוק ונסה שוב.', net: 'אין חיבור לסידור. בדוק את האינטרנט ונסה שוב.',
};
const why = (e) => WHY[e] || WHY.again;

/* ---------- talking to the server ---------- */
async function call(fn, args) {
  if (DEMO) return demoCall(fn, args); /* the pretend server in demo.js */
  try {
    const r = await fetch(`${SERVER.url}/rest/v1/rpc/yomit_${fn}`, { method: 'POST', cache: 'no-store', credentials: 'omit', headers: { apikey: SERVER.key, 'Content-Type': 'application/json' }, body: JSON.stringify(args), signal: AbortSignal.timeout?.(12000) });
    const out = r.ok ? await r.json() : null;
    return out && typeof out === 'object' ? out : { error: 'net' };
  } catch { return { error: 'net' }; }
}
const teamToken = () => { const t = read(KEY_TEAM); return /^[0-9a-f]{64}$/.test(t || '') ? t : null; };
const showing = () => tab === 'sidur' && (ready || teamShell);
/* A window that is open is never pulled from under the finger: the screen behind it waits until it closes. */
let redrawTimer;
function redrawTeam() { clearTimeout(redrawTimer); if (!showing()) return; if (document.querySelector('dialog[open]')) redrawTimer = setTimeout(redrawTeam, 250); else draw(true); }

async function loadTeam(week = T.week) {
  const token = teamToken(), turn = ++T.turn;
  if (!token) return;
  const r = await call('state', { p_token: token, p_week: week });
  if (turn !== T.turn || token !== teamToken()) return; /* a newer question was asked meanwhile */
  if (r.error === 'out') {
    /* Only the entrance to the shared part is dropped. The hours are not touched. */
    write(KEY_TEAM, null); write(KEY_TEAMLAST, null); T.data = null; T.week = null; T.offline = '';
    T.note = 'הטלפון הזה נותק מהסידור: הקוד הוחלף, או שאושר טלפון אחר. לקוד חדש דבר עם המנהל.';
  } else if (r.error || !r.status) {
    let last = null; try { last = JSON.parse(read(KEY_TEAMLAST)); } catch { /* there is none */ }
    if (!T.data && last?.data?.status === 'ok') { T.data = last.data; T.week = last.data.week; }
    else if (T.data && week && T.data.week !== week) T.week = T.data.week;
    T.offline = last?.at ? `אין חיבור. מוצג הסידור מ${dayName(isoOf(new Date(last.at)))}, ${pad(new Date(last.at).getHours())}:${pad(new Date(last.at).getMinutes())}.` : why('net');
  } else {
    const same = !T.offline && JSON.stringify(T.data) === JSON.stringify(r);
    T.data = r; T.offline = ''; if (r.week) T.week = r.week;
    if (r.status === 'ok') write(KEY_TEAMLAST, JSON.stringify({ at: Date.now(), data: r }));
    if (same) return;
  }
  redrawTeam();
}
/* Does something on the server and then shows what is really there now. Returns the answer, or null after a mistake. */
async function act(fn, args, done) {
  if (T.busy) return null;
  T.busy = true;
  let r; try { r = await call(fn, { p_token: teamToken(), ...args }); } finally { T.busy = false; }
  if (r.error) toast(why(r.error)); else if (done) toast(done);
  await loadTeam();
  return r.error ? null : r;
}
setInterval(() => { if (!document.hidden && showing() && teamToken() && !T.busy) loadTeam(); }, 20000);
window.addEventListener('load', () => document.addEventListener('visibilitychange', () => { if (!document.hidden && showing() && teamToken()) loadTeam(); }));

/* ---------- links ---------- */
/* #t for the manager, #t=code&n=name for a worker. What follows # is never sent to any server. */
function takeTeamLink(hash) {
  const m = hash.match(/^#t(?:=([\w-]{0,30}))?(?:&n=([^&]{0,300}))?$/);
  if (!m) return false;
  let name = ''; try { name = tidy(decodeURIComponent(m[2] || ''), 40); } catch { /* the name will be typed */ }
  write(KEY_TEAMLINK, JSON.stringify({ code: m[1] || '', name }));
  return true;
}
const teamLink = () => { try { const l = JSON.parse(read(KEY_TEAMLINK)); return l && typeof l.code === 'string' && typeof l.name === 'string' ? l : null; } catch { return null; } };
const linkOf = (l) => (DEMO ? '#demo' : l?.code ? `#t=${l.code}&n=${encodeURIComponent(l.name)}` : '#t');
const baseLink = () => location.origin + location.pathname;
const niceCode = (c) => c.replace(/-/g, '').replace(c.replace(/-/g, '').length === 9 ? /(.{3})(?=.)/g : /(.{4})(?=.)/g, '$1-');

/* ---------- first screens ---------- */
/* On an empty phone with no link, like a new icon on the iPhone, we can't know what the person came for. */
function choosePart() {
  return new Promise((done) => {
    const pick = (mode) => () => { write(KEY_MODE, mode); el.remove(); done(mode); };
    const big = (name, sub, pic, mode, cls) => h('button', { class: `tile glass wide ${cls}`, onclick: pick(mode) }, icon(pic), h('span', {}, h('strong', {}, name), h('small', {}, sub)));
    const el = h('div', { id: 'lock' }, h('div', { class: 'lock-box' }, h('img', { src: 'icon-192.png', alt: '', width: '92', height: '92' }), h('h1', {}, 'ברוך הבא ליומית'), h('p', {}, 'מה תרצה לפתוח?'),
      h('div', { class: 'tiles' }, big('סידור עבודה', 'לעובדים: לבחור משמרות ולראות את השעות והשכר שלי', 'days', 'team', 'main'), big('רישום שעות ושכר', 'למנהל: לרשום מי עבד וכמה', 'sum', 'mine', ''))));
    document.body.append(el);
  });
}
/* For people who came for the schedule only. It ends when they ask for the hours, and then the password is needed. */
function showTeam() {
  teamShell = true; tab = 'sidur'; draw(); loadTeam();
  return new Promise((done) => { leaveShell = () => { teamShell = false; tab = 'home'; $('main').replaceChildren(); done(); }; });
}
const openTeam = () => { go('sidur'); loadTeam(); };

/* ---------- the screen ---------- */
function sidurScreen() {
  const foot = teamShell && !DEMO && T.data?.me?.role !== 'worker' ? h('button', { class: 'btn plain', onclick: () => leaveShell() }, 'למנהל: רישום שעות ושכר') : null;
  const extra = teamShell && !DEMO ? h('button', { class: 'btn plain', onclick: () => openGuide() }, 'איך להתקין') : null;
  const body = !teamToken() ? loginCard() : !T.data ? [h('section', { class: 'empty glass' }, h('h2', {}, T.offline || 'טוען את הסידור...'), T.offline ? h('button', { class: 'btn', onclick: () => loadTeam() }, 'לנסות שוב') : null)]
    : T.data.status === 'waiting' ? waitingCard() : weekCards();
  return [DEMO ? demoPanel() : null, ...body, teamShell && !DEMO ? installBanner() : null, foot, extra];
}
function loginCard() {
  const l = teamLink(), note = T.note ? h('section', { class: 'card glass alert' }, h('p', {}, T.note)) : null;
  /* The code sticks to the first place it is used in. On the iPhone the icon is a different place from Safari, and so is every other browser. */
  if (!standalone() && !T.anyway && (apple || wrongBrowser)) return [note, h('section', { class: 'card glass alert' },
    h('h2', {}, wrongBrowser ? (apple ? 'קודם פותחים בספארי' : 'קודם פותחים בכרום') : 'קודם מתקינים, ואז נכנסים'),
    h('p', {}, wrongBrowser ? 'הקוד שלך נקשר למקום הראשון שנכנסים בו. לכן העתק את הקישור ופתח אותו שם.' : 'הקוד שלך נקשר למקום הראשון שנכנסים בו. הוסף את יומית למסך הבית, פתח אותה מהאייקון, ושם הקלד את השם והקוד.'),
    l?.code ? h('div', { class: 'check' }, h('p', {}, `השם: ${l.name}`), h('p', { class: 'code', dir: 'ltr' }, niceCode(l.code))) : null,
    wrongBrowser ? h('button', { class: 'btn primary', onclick: () => copyText(baseLink() + linkOf(l), 'הקישור הועתק') }, 'העתקת הקישור') : h('button', { class: 'btn primary', onclick: () => openGuide() }, 'איך מתקינים'),
    h('button', { class: 'btn plain', onclick: () => { T.anyway = true; draw(true); } }, 'להיכנס כאן בכל זאת'))];
  const name = h('input', { type: 'text', id: 't-name', autocomplete: 'name', maxlength: '60' }), code = h('input', { type: 'text', id: 't-code', dir: 'ltr', autocomplete: 'off', autocapitalize: 'none', maxlength: '40', placeholder: '000-000-000' });
  name.value = l?.name || ''; code.value = l?.code ? niceCode(l.code) : '';
  const error = h('p', { class: 'error', role: 'alert' }), ok = h('button', { class: 'btn primary big', type: 'submit' }, 'כניסה לסידור');
  return [note, h('section', { class: 'card glass' }, h('h2', {}, 'כניסה לסידור העבודה'), h('p', {}, 'השם והקוד נמצאים בהודעה שקיבלת מהמנהל.'),
    h('form', { onsubmit: async (e) => {
      e.preventDefault();
      if (!code.value.trim()) { error.textContent = 'הקלד את הקוד שקיבלת.'; return; }
      ok.disabled = true; error.textContent = '';
      const r = await enterTeam(name.value, code.value);
      ok.disabled = false; if (r) error.textContent = r;
    } }, h('label', { for: 't-name' }, 'השם שלך (למנהל לא חובה)'), name, h('label', { for: 't-code' }, 'הקוד האישי'), code, error, ok))];
}
async function enterTeam(name, code) {
  const label = `${apple ? 'אייפון' : phone === 'android' ? 'אנדרואיד' : 'מחשב'}${standalone() ? '' : ', בדפדפן'}`;
  for (let i = 0; i < 2; i++) {
    /* Kept before it is sent: if the answer gets lost on the way, the next try is still the same phone. */
    let token = read(KEY_NEWTOKEN);
    if (!/^[0-9a-f]{64}$/.test(token || '')) { token = hex(crypto.getRandomValues(new Uint8Array(32))); if (!write(KEY_NEWTOKEN, token)) return 'לא הצלחתי לשמור בטלפון.'; }
    const r = await call('login', { p_name: name, p_code: code, p_token: token, p_label: label });
    if (r.error === 'again') { write(KEY_NEWTOKEN, null); continue; }
    if (r.error) return why(r.error);
    if (!write(KEY_TEAM, token)) return 'לא הצלחתי לשמור בטלפון.';
    write(KEY_NEWTOKEN, null); write(KEY_TEAMLINK, null); T.note = ''; T.data = null; T.week = null;
    draw(true); await loadTeam();
    return '';
  }
  return why('again');
}
const waitingCard = () => [h('section', { class: 'empty glass' }, h('h2', {}, 'מחכים לאישור של המנהל'), h('p', {}, `שלום ${T.data.name}. הקוד הזה כבר נכנס מטלפון אחר, אז המנהל צריך לאשר את הטלפון הזה.`), h('p', {}, 'המסך יתעדכן לבד אחרי האישור.'), h('button', { class: 'btn', onclick: () => loadTeam() }, 'לבדוק עכשיו'))];

const addDays = (iso, n) => { const d = dateOf(iso); d.setDate(d.getDate() + n); return isoOf(d); };
const weekOf = (iso) => addDays(iso, -dateOf(iso).getDay());
const shortDate = (iso) => `${+iso.slice(8)}.${+iso.slice(5, 7)}`;
const hoursOf = (s) => `\u2066${s.starts}-${s.ends}\u2069`;
function showWeek(week) { T.week = week; loadTeam(week); }

function weekCards() {
  const d = T.data, boss = d.me.role === 'manager', now = weekOf(d.now.slice(0, 10)), next = addDays(now, 7), off = !!T.offline;
  const name = d.week === now ? 'השבוע' : d.week === next ? 'שבוע הבא' : d.week === addDays(now, -7) ? 'שבוע שעבר' : 'שבוע';
  const mine = d.shifts.filter((s) => s.who.some((w) => w.mine)).length, before = addDays(d.week, -7);
  const waiting = boss ? d.people.reduce((n, p) => n + p.waiting.length, 0) : 0;
  const chip = (text, week) => h('button', { 'aria-pressed': String(d.week === week), onclick: () => showWeek(week) }, text);
  const other = d.open.find((w) => w !== d.week && w > now);
  const STATE = { none: ['השבוע הזה עוד לא נפתח', boss ? 'הוסף משמרות, ואז פתח אותו לעובדים.' : 'כשהמנהל יפתח אותו, המשמרות יופיעו כאן.'], draft: ['עוד לא פתוח לעובדים', 'רק אתה רואה את המשמרות של השבוע הזה.'], open: ['פתוח לבחירה', boss ? 'העובדים רואים ובוחרים משמרות.' : 'מי שבוחר ראשון מקבל. אפשר לבטל רק את שלך.'], locked: ['הסידור סגור', boss ? 'העובדים רואים, ורק אתה יכול לשנות.' : 'אפשר לראות. לשינוי דבר עם המנהל.'] };
  const move = (state, text) => h('button', { class: `btn ${state === 'open' ? 'primary' : ''}`, onclick: () => act('week', { p_week: d.week, p_state: state }, text) }, state === 'open' ? 'לפתוח את השבוע לעובדים' : 'לסגור לשינויים');
  const days = Array.from({ length: 7 }, (_, i) => addDays(d.week, i)).map((day) => [day, d.shifts.filter((s) => s.day === day)]).filter(([, list]) => boss || list.length);
  return [
    h('section', { class: 'hello' }, h('h2', {}, `שלום ${d.me.name}`), h('p', {}, boss ? 'אתה המנהל של הסידור' : mine ? `בחרת ${mine === 1 ? 'משמרת אחת' : `${mine} משמרות`} בשבוע הזה` : 'עוד לא בחרת משמרות בשבוע הזה')),
    off ? null : h('button', { class: 'tile glass wide team-tile', onclick: openPay }, icon('sum'), h('span', {}, h('strong', {}, boss ? 'שעות ושכר של כולם' : 'השעות והשכר שלי'), h('small', {}, boss ? 'כמה כל אחד עבד והרוויח, וטיפים' : 'רק אתה והמנהל רואים'))),
    off ? h('section', { class: 'card glass alert' }, h('p', {}, T.offline)) : null,
    waiting ? h('button', { class: 'card glass alert', onclick: openPeople }, icon('bell'), h('span', {}, h('b', {}, waiting === 1 ? 'טלפון אחד מחכה לאישור' : `${waiting} טלפונים מחכים לאישור`), h('small', {}, 'לחץ כדי לאשר או לדחות')), icon('left')) : null,
    h('div', { class: 'month glass' }, h('button', { 'aria-label': 'השבוע הקודם', onclick: () => showWeek(before) }, icon('right')), h('strong', { 'aria-live': 'polite' }, name, h('small', {}, `\u2066${shortDate(d.week)}\u2069 עד \u2066${shortDate(addDays(d.week, 6))}\u2069`)), h('button', { 'aria-label': 'השבוע הבא', onclick: () => showWeek(addDays(d.week, 7)) }, icon('left'))),
    h('div', { class: 'chips weeks' }, chip('השבוע', now), chip('שבוע הבא', next)),
    !boss && other ? h('button', { class: 'card glass alert', onclick: () => showWeek(other) }, icon('days'), h('span', {}, h('b', {}, `פתוח לבחירה: שבוע \u2066${shortDate(other)}\u2069`), h('small', {}, 'לחץ כדי לבחור משמרות')), icon('left')) : null,
    h('section', { class: `card glass ${d.state === 'open' ? 'is-open' : ''}` }, h('h2', {}, STATE[d.state][0]), h('p', {}, STATE[d.state][1]),
      boss && !off && !d.shifts.length ? h('button', { class: 'btn', onclick: () => act('week_copy', { p_from: before, p_to: d.week }, 'המשמרות הועתקו') }, 'להעתיק משמרות מהשבוע הקודם') : null,
      boss && !off && d.shifts.length && d.state !== 'open' ? move('open', 'השבוע פתוח לעובדים') : null, boss && !off && d.state === 'open' ? move('locked', 'הסידור סגור לשינויים') : null),
    ...days.map(([day, list]) => h('section', { class: 'card glass' }, h('h2', {}, dayName(day)), list.length ? null : h('p', {}, 'אין משמרות.'), list.map((s) => shiftBox(s, boss, d.state, off)),
      boss && !off ? h('button', { class: 'btn plus', onclick: () => editShift(null, day) }, icon('plus'), 'הוסף משמרת') : null)),
    boss && !off ? h('div', { class: 'tiles' }, teamTile('עובדים וקודים', 'להוסיף, להחליף קוד', 'team', openPeople), teamTile('שחזור סידור', 'לחזור לתאריך קודם', 'days', openRestore),
      !teamShell || DEMO ? teamTile('העברת שעות לשרת', sendHint(), 'share', openSend) : null, teamTile('בדיקת אבטחה', 'לראות ששכר של אחרים חסום', 'bell', openCheck)) : null];
}
const sendHint = () => { const job = toSend(); return !job.any ? 'הכול כבר בשרת' : job.shifts ? `${nShifts(job.shifts)} מחכות לאישור שלך` : 'יש שינויים שמחכים לאישור שלך'; };
const teamTile = (name, sub, pic, open) => h('button', { class: 'tile glass', onclick: open }, icon(pic), h('span', {}, h('strong', {}, name), h('small', {}, sub)));
function shiftBox(s, boss, state, off) {
  const mine = s.who.some((w) => w.mine), left = s.need - s.who.length, free = state === 'open' && !s.past && !off;
  const press = async (e) => {
    const b = e.currentTarget;
    if (mine && !await ask('לבטל את המשמרת שלך?', `${dayName(s.day)}, ${hoursOf(s)}. המקום יתפנה, ומישהו אחר יוכל לקחת אותו.`, 'כן, לבטל', true)) return;
    b.disabled = true; await act(mine ? 'unpick' : 'pick', { p_shift: s.id }, mine ? 'המשמרת שלך בוטלה' : 'המשמרת שלך!'); b.disabled = false;
  };
  return h('div', { class: `shift slot ${mine ? 'mine' : ''}` },
    h('div', { class: 'top' }, h('b', {}, hoursOf(s)), h('span', { class: `tag ${left > 0 ? 'free' : ''}` }, left > 0 ? (left === 1 ? 'נשאר מקום אחד' : `נשארו ${left} מקומות`) : 'מלאה')),
    s.title ? h('div', {}, s.title) : null, h('small', {}, `נרשמו ${s.who.length} מתוך ${s.need}`),
    h('div', { class: 'names' }, s.who.map((w) => h('span', { class: w.mine ? 'me' : '' }, w.mine ? `${w.name} (אתה)` : w.name)), s.who.length ? null : h('small', {}, 'עוד אין אף אחד')),
    boss ? (off ? null : h('button', { class: 'btn', onclick: () => editShift(s) }, 'עריכה ואנשים'))
      : mine ? (free ? h('button', { class: 'btn danger', onclick: press }, 'לבטל את המשמרת שלי') : null)
      : free ? h('button', { class: `btn ${left > 0 ? 'primary' : ''}`, disabled: left <= 0, onclick: press }, left > 0 ? 'אני רוצה לעבוד' : 'המשמרת מלאה') : null);
}

/* ---------- the manager ---------- */
function editShift(s, day = s?.day) {
  const starts = h('input', { type: 'time', id: 's-from' }), ends = h('input', { type: 'time', id: 's-to' }), title = h('input', { type: 'text', id: 's-title', maxlength: '40', placeholder: 'למשל: בוקר, מטבח' });
  starts.value = s?.starts || '08:00'; ends.value = s?.ends || '16:00'; title.value = s?.title || '';
  let need = s?.need || 2; const count = h('b', { 'aria-live': 'polite' }, String(need)), set = (n) => { need = Math.min(30, Math.max(1, n)); count.textContent = String(need); };
  const error = h('p', { class: 'error', role: 'alert' }), people = h('div', {});
  const drawPeople = () => {
    const cur = T.data?.shifts?.find((x) => x.id === s?.id);
    if (!cur) { people.replaceChildren(); return; }
    const inside = new Set(cur.who.map((w) => w.id)), out = T.data.people.filter((p) => !inside.has(p.id));
    const change = async (id, on) => { await act('assign', { p_shift: s.id, p_person: id, p_on: on }); drawPeople(); };
    const add = h('select', { 'aria-label': 'להוסיף עובד', onchange: () => { if (add.value) change(add.value, true); } }, h('option', { value: '' }, 'להוסיף עובד...'), out.map((p) => h('option', { value: p.id }, p.name)));
    /* Moving to another shift of the same week that still has room. */
    const move = (w) => {
      const to = T.data.shifts.filter((x) => x.id !== s.id && x.who.length < x.need && !x.who.some((y) => y.id === w.id));
      const el = to.length ? h('select', { 'aria-label': `להעביר את ${w.name} למשמרת אחרת`, onchange: async () => { if (el.value) { await act('move', { p_from: s.id, p_to: el.value, p_person: w.id }, 'המעבר למשמרת אחרת נשמר'); drawPeople(); } } }, h('option', { value: '' }, 'להעביר למשמרת אחרת...'), to.map((x) => h('option', { value: x.id }, `${dayName(x.day)}, ${hoursOf(x)} ${x.title}`))) : null;
      return el;
    };
    people.replaceChildren(h('div', { class: 'label' }, `מי עובד (${cur.who.length} מתוך ${cur.need})`), ...cur.who.map((w) => h('div', {}, h('div', { class: 'row-top person' }, h('span', {}, w.name), h('button', { 'aria-label': `להסיר את ${w.name}`, onclick: () => change(w.id, false) }, icon('trash'))), move(w))), ...(cur.who.length < cur.need && out.length ? [add] : []));
  };
  const store = async (e) => {
    const b = e.currentTarget;
    if (!starts.value || !ends.value || starts.value === ends.value) { error.textContent = 'בחר שעת התחלה ושעת סיום.'; return; }
    b.disabled = true; const r = await call('shift_save', { p_token: teamToken(), p_id: s?.id || null, p_day: day, p_starts: starts.value, p_ends: ends.value, p_title: title.value, p_need: need }); b.disabled = false;
    if (r.error) { error.textContent = why(r.error); return; }
    win.close(); toast('המשמרת נשמרה'); await loadTeam();
  };
  const remove = async () => {
    if (!await ask('למחוק את המשמרת?', `${dayName(day)}, ${hoursOf(s)}. מי שנרשם אליה יירד ממנה.`, 'כן, למחוק', true)) return;
    if (await act('shift_remove', { p_id: s.id }, 'המשמרת נמחקה')) win.close();
  };
  const win = sheet(s ? 'עריכת משמרת' : 'משמרת חדשה בסידור', h('div', {}, h('p', {}, dayName(day)),
    h('div', { class: 'pair' }, h('div', {}, h('label', { for: 's-from' }, 'משעה'), starts), h('div', {}, h('label', { for: 's-to' }, 'עד שעה'), ends)),
    h('label', { for: 's-title' }, 'שם או מקום (לא חובה)'), title,
    h('div', { class: 'label' }, 'כמה אנשים צריך'), h('div', { class: 'need' }, h('button', { 'aria-label': 'פחות', onclick: () => set(need - 1) }, '−'), count, h('button', { 'aria-label': 'יותר', onclick: () => set(need + 1) }, '+')),
    error, h('button', { class: 'btn primary', onclick: store }, 'שמירה'), people,
    s ? h('button', { class: 'btn danger', onclick: remove }, 'מחיקת המשמרת') : null, h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
  drawPeople();
}
async function copyText(text, done) { try { await navigator.clipboard.writeText(text); toast(done); } catch { toast('ההעתקה לא הצליחה. אפשר לכתוב את זה ביד.'); } }
/* The server keeps only a scrambled mark of the code, so this is the one time it can be seen. */
function showCode(r) {
  const boss = r.role === 'manager', code = niceCode(r.code), link = baseLink() + (boss && !DEMO ? '#t' : linkOf({ code: r.code, name: r.name }));
  const text = (DEMO ? 'זו רק בדיקה של יומית, הקוד לא אמיתי.\n' : '') + (boss ? `קוד המנהל של יומית: ${code}\n${link}` : `שלום ${r.name}, זה סידור העבודה ביומית.\n${link}\nהשם: ${r.name}\nהקוד: ${code}\nהקוד עובד רק בטלפון אחד. פתח את הקישור בטלפון שלך, ואל תעביר אותו הלאה.`);
  const win = sheet(boss ? 'קוד מנהל חדש' : `הקוד של ${r.name}`, h('div', {}, h('div', { class: 'check' }, h('p', { class: 'code', dir: 'ltr' }, code), h('p', {}, boss ? 'שמור אותו עכשיו. אי אפשר לראות אותו שוב, והקוד הישן כבר לא עובד.' : 'שלח אותו עכשיו. אי אפשר לראות אותו שוב, אבל תמיד אפשר להחליף לקוד חדש.')),
    navigator.share ? h('button', { class: 'btn primary', onclick: () => navigator.share({ text }).catch(() => {}) }, boss ? 'שליחה לעצמי' : 'שליחה לעובד (וואטסאפ)') : null,
    h('button', { class: 'btn', onclick: () => copyText(text, 'ההודעה הועתקה') }, 'העתקת ההודעה'), h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
}
function openPeople() {
  const list = h('div', {}), name = h('input', { type: 'text', id: 'p-name', maxlength: '40', placeholder: 'שם העובד', 'aria-label': 'שם העובד', autocomplete: 'off' });
  const add = async () => { if (!name.value.trim()) { toast('כתוב את השם של העובד.'); return; } const r = await act('person_add', { p_name: name.value }); if (r) { name.value = ''; fill(); showCode(r); } };
  const fill = () => {
    if (!T.data?.people) { win.close(); return; }
    list.replaceChildren(...T.data.people.map((p) => h('div', { class: 'row' }, h('div', { class: 'top' }, h('b', {}, p.mine ? `${p.name} (אתה)` : p.name), h('small', {}, p.phone ? `מחובר: ${p.phone}` : 'עוד לא נכנס')),
      p.waiting.map((w) => h('div', { class: 'check' }, h('p', {}, `טלפון אחר (${w.label}) מבקש להיכנס עם הקוד של ${p.name}. שאל את ${p.name} אם זה הטלפון החדש. אם תאשר, הטלפון הישן ינותק.`),
        h('div', { class: 'pair' }, h('button', { class: 'btn primary', onclick: async () => { await act('device', { p_device: w.id, p_yes: true }, 'הטלפון החדש אושר'); fill(); } }, 'לאשר'), h('button', { class: 'btn danger', onclick: async () => { await act('device', { p_device: w.id, p_yes: false }, 'הבקשה נדחתה'); fill(); } }, 'לדחות')))),
      p.role === 'manager' && !p.mine ? null : h('div', { class: 'pair' }, h('button', { class: 'btn', onclick: async () => {
        if (!await ask('להחליף את הקוד?', p.mine ? 'הקוד הישן שלך יפסיק לעבוד, וטלפונים אחרים שלך ינותקו. הטלפון הזה יישאר מחובר.' : `הקוד הישן של ${p.name} יפסיק לעבוד מיד, והטלפון שלו ינותק. המשמרות שלו יישארו.`, 'כן, להחליף')) return;
        const r = await act('person_code', { p_person: p.id }); if (r) { fill(); showCode(r); }
      } }, 'החלפת קוד'), p.role === 'manager' ? null : h('button', { class: 'btn danger', onclick: async () => {
        if (await ask(`להסיר את ${p.name}?`, 'הקוד יפסיק לעבוד מיד, והמשמרות הבאות של העובד הזה יתפנו.', 'כן, להסיר', true) && await act('person_remove', { p_person: p.id }, 'העובד הוסר')) fill();
      } }, 'הסרה')))));
  };
  const win = sheet('עובדים וקודים', h('div', {}, h('p', {}, 'כל עובד מקבל קוד משלו, שעובד בטלפון אחד.'), name, h('button', { class: 'btn primary', onclick: add }, '+ עובד חדש'), list, h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
  fill();
}
async function openRestore() {
  const r = await act('backups', {});
  if (!r) return;
  const now = T.data.now.slice(0, 10);
  const win = sheet('שחזור סידור מתאריך', h('div', {}, h('p', {}, 'השרת שומר לבד עותק של הסידור מכל יום, 30 ימים אחורה. לחץ על תאריך כדי לחזור אליו.'),
    r.list.map((b) => item(b.kind === 'before' ? `לפני השחזור של ${dayName(b.day)}` : b.day === now ? 'היום' : dayName(b.day), `${b.shifts} משמרות, ${b.picks} שיבוצים, נשמר ב-${b.time}`, async () => {
      if (!await ask('להחזיר את הסידור הזה?', `כל השבועות יחזרו למה שהיה ב${dayName(b.day)}, ${b.time}. מה שיש עכשיו נשמר בצד, ואפשר לחזור אליו.`, 'כן, להחזיר')) return;
      if (await act('restore', { p_backup: b.id }, 'הסידור שוחזר')) win.close();
    })), h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
}
