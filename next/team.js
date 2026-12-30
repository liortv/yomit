'use strict';
/* סידור עבודה: the part that everyone shares, with names only. Hours, wages and tips are in pay.js.
   What a person may do is decided by the server, not here. The key below only says which project to talk to, and is meant to be public. */
const SERVER = { url: 'https://feadbiuajeifwhdapeom.supabase.co', key: 'sb_publishable_KRYpq2sa56AjC1BCddj_GQ_1zf6GswV' };
const KEY_TEAM = 'yomit.team', KEY_NEWTOKEN = 'yomit.teamtoken', KEY_TEAMLAST = 'yomit.teamlast', KEY_TEAMLINK = 'yomit.teamlink', KEY_MODE = 'yomit.mode', KEY_TEAMOUT = 'yomit.teamout', KEY_HALT = 'yomit.halt';
const teamOn = () => DEMO || !!(SERVER.url && SERVER.key);
const T = { data: null, week: null, note: '', offline: '', turn: 0, busy: false, anyway: false, halted: false, news: 0, knocks: 0, chats: 0, told: '', places: null, placesAt: 0, addWait: true, pays: new Set() };
let teamShell = false, leaveShell = null;

const WHY = {
  trial: 'משתמש ניסיון, שום דבר לא נשמר.', group: 'כדי לראות בתור ראש צוות צריך לבחור קבוצה.',
  wrong: 'השם או הקוד לא נכונים. כתוב אותם בדיוק כמו בהודעה שקיבלת.', slow: 'יותר מדי ניסיונות. נסה שוב בעוד רבע שעה.', again: 'משהו השתבש. נסה שוב.',
  full: 'המשמרת כבר מלאה. מישהו הספיק לפניך.', closed: 'הסידור סגור לשינויים. דבר עם המנהל.', past: 'המשמרת כבר התחילה.', overlap: 'יש כבר משמרת אחרת באותן שעות.',
  gone: 'זה כבר לא קיים. הסידור התעדכן.', notmine: 'זו לא משמרת שלך.', manager: 'רק המנהל יכול לעשות את זה.', many: 'כבר רשומים יותר אנשים. הסר קודם מישהו.',
  notempty: 'בשבוע הזה כבר יש משמרות.', empty: 'בשבוע הקודם אין משמרות להעתיק.', name: 'כבר יש עובד עם השם הזה. הוסף שם משפחה.', toomuch: 'זה יותר מהטיפ שהיה.', bad: 'חסר משהו או שמשהו לא נכון. בדוק ונסה שוב.', net: 'אין חיבור לסידור. בדוק את האינטרנט ונסה שוב.',
};
Object.assign(WHY, {
  busy: 'המשתמש הזה כבר מחובר במכשיר אחר. צריך להתנתק שם קודם. המכשיר אבד? המנהל או המתכנת יכולים לשחרר אותו.', stopped: 'האפליקציה סגורה זמנית בגלל תקלה טכנית', old: 'השרת עוד לא עודכן. המתכנת צריך להריץ שם את setup.sql.',
  weak: 'הקוד חלש מדי. צריך לפחות 10 סימנים, גם אותיות באנגלית וגם מספרים, ולא אותו סימן שוב ושוב.', short: 'הקוד קצר מדי. צריך לפחות 6 אותיות באנגלית או מספרים.', taken: 'הקוד הזה כבר תפוס. בחר קוד אחר.',
});
Object.assign(WHY, { private: 'הצ\'אט הזה הוא רק בין המתכנת לבין מי שכתב את ההודעה.', rank: 'אי אפשר לעשות את זה למי שבדרגה הזאת.', dev: 'רק המתכנת יכול לעשות את זה.', much: 'נשלחו הרבה הודעות בשעה האחרונה. נסה שוב מאוחר יותר.', place: 'כבר יש מקום בשם הזה.', early: 'הגרסה הזאת עוד לא פתוחה לך. סגור את יומית ופתח אותה שוב.', inside: 'העובד הזה כבר רשום במשמרת הזאת.', both: 'שניהם רשומים באותה משמרת.', noback: 'כבר אי אפשר לעבור לגרסה הזאת. המסך יתעדכן עוד רגע.' });
Object.assign(WHY, { twice: 'כבר קיימת משמרת בתאריך הזה.', day: 'אפשר להוסיף משמרת מהיום, או עד 90 ימים אחורה.', tipped: 'כבר נרשם טיפ למשמרת הזאת. מוחקים קודם את הטיפ.', toofast: 'נוספו הרבה משמרות בשעה האחרונה. נסה שוב מאוחר יותר.' });
/* The ranks, from the highest. What each one may do is decided in server/setup.sql, and these are only the names. */
const RANK = { dev: 'מתכנת', manager: 'מנהל', leader: 'ראש צוות', worker: 'עובד' }, isTop = (role) => role === 'dev' || role === 'manager';
const why = (e) => WHY[e] || WHY.again;
/* The name, and next to it the number of the worker when there is another one with the same name. */
const nameTag = (p) => (p.tag ? `${p.name} (עובד ${p.tag})` : p.name);

/* ---------- talking to the server ---------- */
async function call(fn, args) {
  if (DEMO) return demoCall(fn, args); /* the pretend server in demo.js */
  try {
    const r = await fetch(`${SERVER.url}/rest/v1/rpc/yomit_${fn}`, { method: 'POST', cache: 'no-store', credentials: 'omit', headers: { apikey: SERVER.key, 'Content-Type': 'application/json' }, body: JSON.stringify(args), signal: AbortSignal.timeout?.(12000) });
    if (r.status === 404) return { error: 'old' };
    const out = r.ok ? await r.json() : null;
    if (out?.error === 'stopped') halt(true);
    return out && typeof out === 'object' ? out : { error: 'net' };
  } catch { return { error: 'net' }; }
}
const teamToken = () => { const t = read(KEY_TEAM); return /^[0-9a-f]{64}$/.test(t || '') ? t : null; };
const showing = () => tab === 'sidur' && (ready || teamShell);
/* A window that is open is never pulled from under the finger: the screen behind it waits until it closes. */
let redrawTimer;
function redrawTeam() { clearTimeout(redrawTimer); if (!showing()) return; if (document.querySelector('dialog[open]')) redrawTimer = setTimeout(redrawTeam, 250); else draw(true); }

/* Hours and wages of the week that is on the screen, for the lines inside each day. They are never kept on the phone. */
const weekPay = (d) => (T.span && T.span.from === d.week && T.span.token === teamToken() && !T.offline ? T.span : null);
async function loadSpan() {
  const token = teamToken(), week = T.data?.week; if (!token || !week || Date.now() < (T.spanAt || 0)) return;
  const s = await call('span', { p_token: token, p_from: week, p_to: addDays(week, 6) });
  if (token !== teamToken() || T.data?.week !== week) return;
  if (s.error) { if (s.error === 'old') T.spanAt = Date.now() + 60000; if (s.error !== 'net') T.span = null; return; }
  const now = { ...s, token }; if (JSON.stringify(now) === JSON.stringify(T.span)) return;
  T.span = now; redrawTeam();
}
async function loadTeam(week = T.week) {
  const token = teamToken(), turn = ++T.turn;
  if (!token) return;
  const r = await call('state', { p_token: token, p_week: week, p_app: VERSION });
  if (turn !== T.turn || token !== teamToken()) return; /* a newer question was asked meanwhile */
  if (r.error === 'stopped') { if (DEMO) { T.data = null; T.halted = true; redrawTeam(); } return; }
  if (NEXT && (r.error === 'out' || r.error === 'early' || (r.status === 'ok' && r.me.role !== 'dev' && !(r.may >= VERSION)))) goRegular();
  const back = T.halted; T.halted = false;
  if (r.error === 'out') {
    /* Only the entrance to the shared part is dropped. The hours are not touched. */
    write(KEY_TEAM, null); write(KEY_TEAMLAST, null); T.data = null; T.week = null; T.offline = '';
    T.note = 'הטלפון הזה נותק מהסידור: המכשיר שוחרר, או שהקוד הוחלף. אפשר להיכנס שוב עם הקוד.';
    /* Windows of the shared part may still show codes and names, so they close too. */
    if (!DEMO && tab === 'sidur') for (const l of layers.filter((x) => x.shut)) l.shut();
    if (!DEMO && tab === 'more' && !document.querySelector('dialog[open]')) draw(true);
  } else if (r.error || !r.status) {
    let last = null; try { last = JSON.parse(read(KEY_TEAMLAST)); } catch { /* there is none */ }
    if (!T.data && last?.data?.status === 'ok') { T.data = last.data; T.week = last.data.week; }
    else if (T.data && week && T.data.week !== week) T.week = T.data.week;
    T.offline = r.error === 'early' ? why('early') : last?.at ? `אין חיבור. מוצג הסידור מ${dayName(isoOf(new Date(last.at)))}, ${pad(new Date(last.at).getHours())}:${pad(new Date(last.at).getMinutes())}.` : why('net');
  } else {
    const same = !back && !T.offline && JSON.stringify(T.data) === JSON.stringify(r);
    T.data = r; T.offline = ''; if (r.week) T.week = r.week;
    if (r.status === 'ok' && isTop(r.me.role) && Date.now() - T.placesAt > 60000) { T.placesAt = Date.now(); syncPlaces(); }
    if (r.status === 'ok') write(KEY_TEAMLAST, JSON.stringify({ at: Date.now(), data: r }));
    if (r.status === 'ok') { loadSpan(); if (r.me.role === 'leader') loadLed(); }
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

/* ---------- a new version is first only for the dev, then maybe for the manager, and then for everyone ---------- */
/* The regular version is in the main folder, and the one that waits for an approval is in next/. Both read and write the same data on the phone
   and talk to the same server, so moving between them moves and deletes nothing. The server says which version each rank may use, and gives nothing to a phone that runs a newer one. */
const NEXT = /\/next\/(index\.html)?$/.test(location.pathname), ROOT = location.pathname.replace(/((next|try)\/)?(index\.html)?$/, '');
const KEY_NEXT = 'yomit.next', KEY_NEXTTRY = 'yomit.nexttry', KEY_NEXTNOTE = 'yomit.nextnote';
/* The steps of the open windows leave the history first, so the back button does not return to the version that was left. */
function moveTo(folder, note) {
  if (DEMO || moveTo.on) return; moveTo.on = true;
  try { if (note) sessionStorage.setItem(KEY_NEXTNOTE, note); } catch { /* only the note is lost */ }
  let gone = false; const go = () => { if (!gone) { gone = true; location.replace(ROOT + folder); } };
  hold = true; clearTimeout(moving); layers.length = 0;
  if (!depth) { go(); return; }
  window.addEventListener('popstate', () => setTimeout(go, 0), { once: true }); setTimeout(go, 800); history.go(-depth);
}
const goRegular = (note) => { if (DEMO) return; write(KEY_NEXT, null); write(KEY_NEXTTRY, null); moveTo('', note); };
async function goNext(version) {
  if (!isTop(myRole()) || DEMO) return;
  /* One more copy of the hours, which nothing deletes. */
  if (!isEmpty(state) && known) await copies('readwrite', (s) => s.put({ saved: Date.now(), shifts: state.shifts.length, text: known }, 'before-next')).catch(() => {});
  write(KEY_NEXTTRY, null); if (!write(KEY_NEXT, '1')) { toast('לא הצלחתי לשמור בטלפון.'); return; }
  moveTo('next/', myRole() === 'dev' ? `עברת לגרסה ${version}.` : `זו גרסה ${version}. בדוק אותה לפני כולם.`);
}
const versionAt = async (folder) => { const r = await fetch(`${ROOT}${folder}sw.js?now=${Date.now()}`, { cache: 'no-store' }); return r.ok ? Number((await r.text()).match(/yomit-(\d+)/)?.[1]) || 0 : 0; };
const lastRole = () => { try { return teamToken() ? JSON.parse(read(KEY_TEAMLAST)).data.me.role : null; } catch { return null; } };
/* May this phone be in this new version. Without internet the last answer counts. */
async function mayHere() {
  const r = await call('status', { p_token: teamToken() });
  if (r.error) return lastRole() === 'manager' && read(KEY_NEXT) === '1' ? 'yes' : 'no';
  return r.may >= VERSION ? 'yes' : 'no';
}
/* The dev chose to show the manager a new version before the others: a line on top of the screen of the manager offers it. */
async function offerNext(may) {
  if (NEXT || TRY || DEMO || T.offered || myRole() !== 'manager' || !(may > VERSION) || document.getElementById('strip')) return;
  T.offered = true; const v = await versionAt('next/').catch(() => 0);
  if (!(v > VERSION && v <= may) || document.getElementById('strip')) { T.offered = false; return; }
  document.documentElement.classList.add('demo');
  document.body.prepend(h('div', { id: 'strip', class: 'next', role: 'status' }, h('b', {}, `גרסה ${v} מחכה לבדיקה שלך`), h('button', { onclick: () => goNext(v) }, 'מעבר אליה')));
}
/* Runs before anything is shown. True: this page is on its way to the other version. */
async function otherVersion() {
  if (TRY) return false; /* the second icon has no other version to go to */
  if (await backAgain()) return true;
  let note = null; try { note = sessionStorage.getItem(KEY_NEXTNOTE); sessionStorage.removeItem(KEY_NEXTNOTE); } catch { /* no note */ }
  if (note) setTimeout(() => toast(note), 900);
  if (!NEXT) {
    if (read(KEY_NEXT) !== '1' || location.hash) return false;
    const tries = Number(read(KEY_NEXTTRY)) || 0;
    if (!isTop(lastRole()) || tries >= 2) { write(KEY_NEXT, null); write(KEY_NEXTTRY, null); if (tries >= 2) setTimeout(() => toast('הגרסה החדשה לא נפתחה, אז חזרת לגרסה הרגילה.'), 900); return false; }
    if (navigator.onLine === false && !(await caches.keys().catch(() => [])).some((k) => k.startsWith('yomitnext-'))) return false;
    write(KEY_NEXTTRY, String(tries + 1)); location.replace(`${ROOT}next/`); return true;
  }
  const only = 'הגרסה החדשה עוד לא פתוחה לך.', asked = lastRole() === 'manager' ? mayHere() : demoAllowed();
  const may = lastRole() === 'dev' ? 'yes' : await asked;
  if (may !== 'yes') { goRegular(only); return true; }
  write(KEY_NEXT, '1');
  asked.then((x) => { if (x === 'no') goRegular(only); });
  setTimeout(() => write(KEY_NEXTTRY, null), 3000);
  /* It was given to everyone: nothing is left to wait for here. */
  versionAt('').then((live) => { if (live >= VERSION) goRegular(`גרסה ${live} יצאה לכולם.`); }, () => {});
  document.documentElement.classList.add('demo');
  document.body.prepend(h('div', { id: 'strip', class: 'next', role: 'note' }, h('b', {}, lastRole() === 'dev' ? `גרסה ${VERSION}, לבדיקה` : `גרסה ${VERSION}, לבדיקה שלך`), h('button', { onclick: () => goRegular('חזרת לגרסה הרגילה.') }, 'חזרה לרגילה')));
  return false;
}

/* ---------- the app is stopped ---------- */
/* The server is what stops: from that moment it answers only the dev. Here every open app asks it every two seconds, so the screen changes too. */
const H = { on: false, el: null, layer: null, box: null, view: 'main', back: undefined, next: 0, busy: false };
/* Now and then, and only when nothing is open: what was corrected on another phone. */
async function syncFixes() {
  if (T.taking || T.syncing || !isTop(myRole()) || Date.now() < (T.fixAt || 0) || document.querySelector('dialog[open]')) return;
  T.syncing = true; T.fixAt = Date.now() + 120000; try { if (!T.data) await loadTeam(); if (T.data && !T.offline) await takeFixes(); } finally { T.syncing = false; }
}
async function askStatus() {
  if (DEMO || !teamOn() || H.busy || document.hidden || Date.now() < H.next) return;
  H.busy = true;
  try {
    const token = teamToken(), r = await call('status', { p_token: token });
    if (r.error) { H.next = Date.now() + (r.error === 'old' ? 60000 : 4000); return; }
    if (token !== teamToken()) return;
    halt(r.stopped && !r.open, r.back ?? null);
    if (NEXT && r.may < VERSION) { goRegular('הגרסה החדשה עוד לא פתוחה לך.'); return; }
    offerNext(r.may);
    if (['news', 'knocks', 'chats'].some((k) => (r[k] || 0) !== T[k])) { for (const k of ['news', 'knocks', 'chats']) T[k] = r[k] || 0; if (showing()) redrawTeam(); else if (ready && tab === 'home' && !document.querySelector('dialog[open]')) draw(true); }
    /* A worker chose, left or added a shift: every screen of the manager and the dev that is open hears it now. */
    if ('mark' in r && r.mark !== T.mark) {
      const first = T.mark === undefined; T.mark = r.mark; T.addWait = true; T.spanAt = 0; if (showing() && !first) loadTeam();
      if (!first) for (const x of T.pays) if (x.win.el.isConnected) x.load(); else T.pays.delete(x);
    }
    if (token) { flushReports(); flushCrashes(); }
    if (token && r.in) pushAgain();
    if (token && r.in) takePrepared().then(syncFixes).then(takeAdded);
    /* The server learns the version of this phone also when only the hours are open. */
    if (token && r.in && T.told !== token) { T.told = token; if (!T.data) call('state', { p_token: token, p_app: VERSION }); }
    if (token && !r.in && !H.on) loadTeam(); /* the phone was released, or there is a new code */
    if (read(KEY_TEAMOUT)) flushOut();
  } finally { H.busy = false; }
}
setInterval(askStatus, 2000);
for (const [who, what] of [[document, 'visibilitychange'], [window, 'online']]) who.addEventListener(what, () => { H.next = 0; askStatus(); });
/* Covers everything, also windows that are open, and nothing under it is lost.
   back: the older version that the dev lets people use meanwhile. Undefined means that this question was not answered yet. */
function halt(on, back) {
  if (DEMO) return;
  if (on && back !== undefined && back !== H.back) { H.back = back; if (H.on && H.view !== 'report') haltView('main'); }
  if (on === H.on) return;
  H.on = on; write(KEY_HALT, on ? '1' : null);
  if (!on) { const { el, layer } = H; H.el = H.layer = null; H.back = null; el.remove(); dropLayer(layer); if (showing()) { if (teamToken()) loadTeam(); else draw(true); } return; }
  H.box = h('div', { class: 'lock-box' }); haltView('main');
  H.el = h('dialog', { id: 'halt', closedby: 'none' }, H.box); H.layer = { back: () => { if (H.view !== 'main') haltView('main'); } };
  H.el.addEventListener('cancel', (e) => e.preventDefault());
  H.el.addEventListener('close', () => { if (H.on && H.el && !H.el.open) H.el.showModal(); });
  document.body.append(H.el); H.el.showModal(); layers.push(H.layer); sync();
}
function haltView(view) {
  H.view = view; const v = H.back, error = h('p', { class: 'error', role: 'alert' }), home = h('button', { class: 'btn plain', onclick: () => haltView('main') }, 'חזרה');
  if (view === 'report') { H.box.replaceChildren(h('h1', { tabindex: '-1' }, 'מה התקלה?'), reportForm(), home); return; }
  if (view === 'warn') {
    H.box.replaceChildren(h('h1', { tabindex: '-1' }, `לעבור לגרסה ${v}?`), h('div', { class: 'warn', role: 'alert' }, h('b', {}, 'זו גרסה ישנה.'), h('p', {}, 'דברים חדשים שנוספו בגרסה האחרונה לא יהיו בה, ומה שקשור אליהם אולי לא יישמר עכשיו.'), h('p', {}, 'כל מה שכבר שמרתם לא נמחק. אחרי שהבעיה תתוקן, הכל יחזור.')), error,
      h('button', { class: 'btn primary', onclick: (e) => moveBack(v, e.currentTarget, error) }, 'קראתי, לעבור לגרסה הישנה'), home); return;
  }
  /* Five presses on the picture let the dev in, for the day when the phone of the dev is lost and the app is stopped. */
  let n = 0;
  H.box.replaceChildren(h('img', { src: 'icon-192.png', alt: '', width: '92', height: '92', onclick: () => { if (++n === 5) H.box.append(haltForm()); } }), h('h1', { tabindex: '-1', autofocus: true }, why('stopped')),
    ...(v && teamToken() ? [h('p', {}, 'אפשר לחזור זמנית לגרסה הקודמת'), h('button', { class: 'btn primary', onclick: () => haltView('warn') }, `לגרסה ${v}`, why1('עד שהתקלה תתוקן'))] : [h('p', {}, 'שום דבר לא נמחק. נחזור ברגע שהתקלה תתוקן.')]),
    ...(teamToken() ? [h('button', { class: 'btn', onclick: () => haltView('report') }, 'יש לכם בעיה? כתבו לנו כאן', why1(whoReads()))] : []));
}

/* ---------- an older version, until a problem is repaired ---------- */
/* Every older version is kept as it was in the folder old/<number>/. It reads and writes the same data on the phone and talks to the same server.
   The server lets a phone into it only if the dev chose that version and the person agreed. */
const KEY_BACK = 'yomit.back', KEY_TRY = 'yomit.oldtry', KEY_TRIED = 'yomit.oldtried', KEY_CLOSING = 'yomit.closing';
const oldIsThere = async (v) => { try { return (await fetch(`${ROOT}old/${v}/app.js`, { method: 'HEAD', cache: 'no-store' })).ok; } catch { return false; } };
async function moveBack(v, b, error) {
  b.disabled = true; error.textContent = '';
  const r = !teamToken() ? { error: 'out' } : !await oldIsThere(v) ? { error: 'net' } : await call('back', { p_token: teamToken(), p_version: v });
  b.disabled = false; if (r.error) { error.textContent = why(r.error); return; }
  write(KEY_BACK, String(v)); moveTo(`old/${v}/`);
}
/* The app was opened again on a phone that uses the older version meanwhile. */
async function backAgain() {
  const v = Number(read(KEY_BACK)); if (!v || DEMO || navigator.onLine === false || !teamToken()) return false;
  const r = await Promise.race([call('status', { p_token: teamToken() }), new Promise((done) => setTimeout(done, 4000, { error: 'net' }))]);
  if (r.error) return false;
  if (r.stopped && r.open && r.back === v && await oldIsThere(v)) { location.replace(`${ROOT}old/${v}/`); return true; }
  write(KEY_BACK, null); return false;
}
/* What each older version does not have, and which parts were changed after it. A part that was not changed probably has the same problem.
   With every new version: add the one before it here, and put its files in old/ (tools/old.ps1). */
const PAST = [
  { v: 24, big: false, changed: ['sidur', 'pay', 'all'], less: 'הדף של העובד שנפתח מכל שם, הצ\'אט בתוך הודעה על תקלה, וההתראות לטלפון' },
  { v: 19, big: false, changed: ['login', 'pay', 'all'], less: 'הטבלה "סיכום עובדים" והדף של כל עובד עם התיקונים, הכפתורים "צור קוד" ו"החלף קוד" והמשמרות של כל עובד ברשימה' },
  { v: 18, big: false, changed: ['login', 'pay', 'all'], less: 'הכפתורים "צור קוד" ו"החלף קוד", המשמרות של כל עובד ברשימה, הרשימה הנפרדת של הודעות שטופלו, וקוד הניסיון של המתכנת' },
  { v: 17, big: false, changed: ['login', 'all'], less: 'הגרסה שליד כל משתמש, והאזהרה על ניסיון כניסה ממכשיר אחר. את שתיהן רואה רק המתכנת' },
  { v: 16, big: false, changed: ['sidur', 'all'], less: 'הסידור הנקי לפי ימים, הרשימה המשותפת של מקומות העבודה, והכפתור לכתיבת הודעה על תקלה' },
  { v: 15, big: true, changed: ['all'], less: 'כל מה שחסר ב-16, וגם התפריטים והצבעים החדשים וההודעה על גרסה חדשה' },
];
const AREAS = { sidur: 'סידור עבודה', pay: 'שעות ושכר', login: 'כניסה עם קוד', all: 'האפליקציה לא נפתחת' };
const closing = () => { const x = kept(KEY_CLOSING); return { area: AREAS[x.area] ? x.area : null, tested: x.tested && typeof x.tested === 'object' ? x.tested : {}, tried: x.tried, pick: x.pick }; };
/* 'ok' and 'bad' were tried by the dev. 'maybe' and 'same' are only a guess. */
const verdict = (p, c) => c.tested[p.v] || (PAST.some((x) => x.v >= p.v && x.changed.includes(c.area)) ? 'maybe' : 'same');
const VERDICT = { ok: ['good', 'ניסית אותה, והתקלה לא נמצאת בה'], maybe: ['good', 'כנראה אין בה את התקלה'], same: ['bad', 'כנראה גם בה יש את התקלה'], bad: ['bad', 'ניסית אותה, וגם בה יש את התקלה'] };
const startApp = async () => { const r = await act('power', { p_stop: false }, 'האפליקציה חזרה לכולם'); if (r) { write(KEY_CLOSING, null); draw(true); } return !!r; };
function openClose() {
  const box = h('div', {});
  const keep = (c) => { write(KEY_CLOSING, JSON.stringify(c)); fill(); };
  const fill = () => {
    const d = T.data?.dev; if (!d) { win.close(); return; }
    const c = closing(), good = (p) => ['ok', 'maybe'].includes(verdict(p, c)), best = c.area ? PAST.find(good) : null;
    const pick = !c.area || c.pick === 0 ? 0 : (PAST.find((p) => p.v === c.pick && good(p)) || best)?.v || 0;
    const others = d.phones.filter((p) => p.name !== T.data.me.name), can = others.filter((p) => p.app >= 17).length;
    const test = (p, how) => keep({ ...c, tested: { ...c.tested, [p.v]: how } });
    const send = async () => {
      const text = `${d.stopped ? '' : 'כולם חוץ ממך יראו שהאפליקציה סגורה זמנית בגלל תקלה. '}${pick ? `הם יוכלו לחזור זמנית לגרסה ${pick}.` : 'לא תהיה להם גרסה לחזור אליה.'} שום דבר לא נמחק.`;
      if (!await ask(d.stopped ? 'לשנות את הבחירה?' : 'לסגור את האפליקציה לכולם?', text, d.stopped ? 'כן, לשנות' : 'כן, לסגור', true)) return;
      if (d.server < 15) { toast(why('old')); return; }
      if (pick && !DEMO && !await oldIsThere(pick)) { toast('לא הצלחתי למצוא את הגרסה הזאת. בדוק את האינטרנט, או בחר אחרת.'); return; }
      if (await act('power', { p_stop: true, p_back: pick || null }, d.stopped ? 'הבחירה עודכנה' : 'האפליקציה נסגרה לכולם')) keep({ ...c, pick });
    };
    box.replaceChildren(
      d.stopped ? h('section', { class: 'card glass alert' }, h('h2', {}, 'האפליקציה סגורה עכשיו'), h('p', {}, d.back ? `מי שרוצה יכול לעבוד בינתיים בגרסה ${d.back}.` : 'אין עכשיו גרסה לחזור אליה.'),
        h('button', { class: 'btn primary', onclick: async () => { if (await startApp()) win.close(); } }, 'התקלה תוקנה, לפתוח לכולם', why1('מי שבגרסה הישנה יקבל כפתור לחזור לחדשה')))
        : h('p', {}, 'לתקלה גדולה, כשאתה לא יכול לתקן מיד. רק אתה תמשיך להיכנס.'),
      h('section', { class: 'card glass' }, h('h2', {}, '1. איפה התקלה?'), h('div', { class: 'chips' }, Object.entries(AREAS).map(([k, name]) => h('button', { 'aria-pressed': String(c.area === k), onclick: () => { if (c.area !== k) keep({ area: k, tested: {} }); } }, name)))),
      c.area ? h('section', { class: 'card glass' }, h('h2', {}, '2. לאיזו גרסה אפשר לחזור בינתיים?'), h('p', {}, '"כנראה" זה ניחוש, לפי מה שהשתנה בין הגרסאות. כדי להיות בטוח, נסה אותה קודם אצלך.'),
        PAST.map((p) => { const how = verdict(p, c); return h('div', { class: `row past ${pick === p.v ? 'picked' : ''}` },
          h('div', { class: 'top' }, h('b', {}, `גרסה ${p.v}`), h('span', { class: `size ${p.big ? 'big' : ''}` }, p.big ? 'הבדל גדול' : 'הבדל קטן')),
          h('p', { class: `say ${VERDICT[how][0]}` }, VERDICT[how][1]), p === best ? h('span', { class: 'tag' }, 'מומלצת') : null, h('p', {}, `מה חסר בה: ${p.less}.`),
          h('button', { class: 'btn', 'aria-pressed': String(pick === p.v), disabled: !good(p), onclick: () => keep({ ...c, pick: p.v }) }, pick === p.v ? 'נבחרה' : good(p) ? 'לבחור בה' : 'אי אפשר לבחור: יש בה את התקלה'),
          DEMO ? null : h('button', { class: 'btn plain', onclick: () => tryOld(p.v) }, 'לנסות אותה רק אצלי'),
          c.tried === p.v || c.tested[p.v] ? h('div', { class: 'pair' }, h('button', { class: 'btn', 'aria-pressed': String(how === 'ok'), onclick: () => test(p, 'ok') }, 'ניסיתי: תקין'), h('button', { class: 'btn', 'aria-pressed': String(how === 'bad'), onclick: () => test(p, 'bad') }, 'גם בה יש תקלה')) : null); }),
        h('button', { class: 'btn', 'aria-pressed': String(pick === 0), onclick: () => keep({ ...c, pick: 0 }) }, 'בלי גרסה קודמת', why1('כולם יחכו עד שתפתח מחדש')),
        others.length ? h('p', {}, `${can} מתוך ${others.length} טלפונים יוכלו לעבור. טלפון שעוד לא קיבל את גרסה 17 יראה רק שיש תחזוקה.`) : null,
        h('p', {}, 'אם התקלה בשרת עצמו, גם גרסה קודמת לא תעזור.')) : '',
      c.area ? h('button', { class: 'btn danger big', onclick: send }, d.stopped ? 'לעדכן את הבחירה' : 'לסגור את האפליקציה', why1(pick ? `אפשר יהיה לחזור זמנית לגרסה ${pick}` : 'בלי גרסה לחזור אליה')) : h('p', {}, 'קודם מסמנים איפה התקלה.'));
  };
  const win = sheet('סגירת האפליקציה', h('div', {}, box, h('button', { class: 'btn plain', onclick: () => win.close() }, 'חזרה בלי לשנות')));
  win.layer.shown = fill; fill();
}
/* Only the dev, who is never stopped: opens the older version here, to see if the problem is there too. */
async function tryOld(v) {
  if (!await oldIsThere(v)) { toast('לא הצלחתי לפתוח אותה. בדוק את האינטרנט.'); return; }
  if (!await ask(`לפתוח את גרסה ${v} אצלך?`, 'רק אתה עובר אליה. בדוק אם התקלה נמצאת גם בה, ואז לחץ למעלה על "סיימתי לנסות". מה שתשנה שם ישתנה באמת.', 'לפתוח', false)) return;
  write(KEY_CLOSING, JSON.stringify({ ...closing(), tried: v })); write(KEY_TRY, JSON.stringify({ v, to: NEXT ? 'next/' : '' }));
  moveTo(`old/${v}/`);
}
async function afterTry() {
  if (DEMO || sessionStorage.getItem(KEY_TRIED) === null) return;
  sessionStorage.removeItem(KEY_TRIED); if (tab !== 'sidur') go('sidur'); await loadTeam(); if (T.data?.dev) openClose();
}

/* ---------- messages about problems ---------- */
/* Whoever wrote sees only their own, the manager and the dev see all, and only the dev changes how far it is. The server decides that.
   A message is kept on the phone until the server has it, and goes only with the account that wrote it. */
const KEY_REPORTS = 'yomit.reports', STATES = { new: 'התקבל', doing: 'בטיפול', done: 'טופל' };
const waitingReports = () => { try { const l = JSON.parse(read(KEY_REPORTS)); return Array.isArray(l) ? l : []; } catch { return []; } };
/* The test user of the dev: what it writes reaches only the dev. The server keeps it apart. */
const amTest = () => !!whoAmI()?.trial;
const whoReads = () => (amTest() ? 'בדיקה: ההודעה מגיעה רק למתכנת' : 'ההודעה מגיעה רק למתכנת ולמנהל');
const mineToSend = () => waitingReports().filter((x) => x.who === teamToken()?.slice(0, 12));
const dropReport = (id) => write(KEY_REPORTS, JSON.stringify(waitingReports().filter((x) => x.id !== id)));
let sendingReports = null;
function flushReports() {
  if (sendingReports || !mineToSend().length) return sendingReports || Promise.resolve(null);
  sendingReports = (async () => {
    for (const x of mineToSend()) {
      const r = await call('report_add', { p_token: teamToken(), p_id: x.id, p_text: x.text, p_app: x.app });
      if (!r.error || r.error === 'bad') dropReport(x.id);
      if (r.error) return r;
    }
    return null;
  })().finally(() => { sendingReports = null; });
  return sendingReports;
}
function reportForm(sent) {
  const text = h('textarea', { id: 'rep-text', maxlength: '1000', rows: '4', placeholder: 'למשל: לחצתי על "אני רוצה לעבוד" ולא קרה כלום' }), error = h('p', { class: 'error', role: 'alert' }), note = h('p', { class: 'quiet', role: 'status' });
  const send = async (e) => {
    const b = e.currentTarget, body = text.value.trim(); error.textContent = note.textContent = '';
    if (!readable(body)) { error.textContent = 'כתוב קודם מה קרה.'; return; }
    b.disabled = true; await sendingReports;
    const id = crypto.randomUUID(), saved = write(KEY_REPORTS, JSON.stringify([...waitingReports(), { id, text: body, app: VERSION, who: teamToken()?.slice(0, 12) }]));
    const r = saved ? await flushReports() : { error: 'again' }; b.disabled = false;
    /* Anything but a missing connection is told now, and the text stays in the field. */
    if (r && r.error !== 'net') { dropReport(id); error.textContent = why(r.error); return; }
    text.value = ''; note.textContent = r ? 'ההודעה שמורה בטלפון, ותישלח לבד כשיהיה אינטרנט.' : 'ההודעה נשלחה. תודה! אם המתכנת יענה, התשובה תופיע כאן.'; sent?.();
  };
  return h('div', { class: 'report' }, h('label', { for: 'rep-text' }, 'כתבו מה קרה, ובאיזה מסך'), text, error, h('button', { class: 'btn primary', onclick: send }, 'שליחה', why1('השם, השעה ומספר הגרסה מצורפים לבד')), note);
}
const shortDay = (iso) => `${DAYS[dateOf(iso).getDay()]} \u2066${shortDate(iso)}\u2069`;
const whenText = (at) => `${shortDay(at.slice(0, 10))}, \u2066${at.slice(11)}\u2069`;
function openReports() {
  const boss = isTop(myRole()), list = h('div', {}); let past = false; /* past: is the list of what was handled open */
  const load = async () => {
    const r = await call('reports', { p_token: teamToken() }); if (!win.el.isConnected) return;
    if (r.error) { list.replaceChildren(h('p', { class: 'error' }, why(r.error)), h('button', { class: 'btn', onclick: load }, 'לנסות שוב')); return; }
    /* What was handled leaves the list at once, and waits in a list of its own. Nothing is deleted. */
    const waits = mineToSend().length, still = r.list.filter((x) => x.state !== 'done'), done = r.list.filter((x) => x.state === 'done');
    list.replaceChildren(waits ? h('p', {}, waits === 1 ? 'הודעה אחת מחכה לאינטרנט.' : `${waits} הודעות מחכות לאינטרנט.`) : '', h('h2', { class: 'users-head' }, r.all ? 'כל ההודעות' : 'ההודעות שלי'), ...(still.length ? still.map((x) => one(x, r)) : [h('p', {}, done.length ? 'אין הודעות שמחכות. כולן טופלו.' : r.all ? 'עוד אין הודעות.' : 'עוד לא שלחת הודעות.')]),
      done.length ? h('details', { class: 'handled', open: past || done.some((x) => x.chat?.wait), ontoggle: (e) => { past = e.target.open; } }, h('summary', {}, `טופלו (${done.length})`), done.map((x) => one(x, r))) : '');
    if (r.all && r.list.some((x) => x.fresh) && !(await call('reports_seen', { p_token: teamToken() })).error) { T.news = 0; redrawTeam(); }
    if (r.can) loadCrashes();
  };
  /* What the app noticed by itself, only for the dev. */
  const crashes = h('div', {}); let seenCrashes = false;
  const loadCrashes = async () => {
    const r = await call('crashes', { p_token: teamToken() }); if (!win.el.isConnected || r.error) return;
    crashes.replaceChildren(h('details', { class: 'handled', open: seenCrashes, ontoggle: (e) => { seenCrashes = e.target.open; } }, h('summary', {}, `שגיאות שהאפליקציה תפסה לבד (${r.list.length})`), r.list.length ? r.list.map((x) => h('div', { class: 'row message' },
      h('div', { class: 'top' }, h('b', {}, x.name), x.trial ? h('span', { class: 'tag test' }, 'בדיקה') : null), h('small', {}, `${whenText(x.at)}, ${x.app ? `גרסה ${x.app}` : 'גרסה לא ידועה'}${x.n > 1 ? `, ${x.n} פעמים` : ''}`), h('p', { class: 'said', dir: 'ltr' }, x.text))) : h('p', {}, 'אין שגיאות.')));
  };
  const change = async (b, x, k) => { if (x.state === k) return; b.disabled = true; const r = await call('report_state', { p_token: teamToken(), p_id: x.id, p_state: k }); toast(r.error ? why(r.error) : k === 'done' ? 'ההודעה עברה ל"טופלו"' : `סומן: ${STATES[k]}`); await load(); };
  const one = (x, r) => h('div', { class: 'row message' },
    h('div', { class: 'top' }, !r.all ? h('b', {}, whenText(x.at)) : x.trial ? h('b', {}, `משתמש הבדיקה, ${RANK[x.role]}`) : nameLink(`${x.name}${x.name === RANK[x.role] ? '' : `, ${RANK[x.role]}`}`, pageOfName(x.name), 'strong-name'), x.trial ? h('span', { class: 'tag test' }, 'בדיקה') : null, x.fresh ? h('span', { class: 'tag' }, 'חדשה') : null, r.can ? null : h('span', { class: `state ${x.state}` }, STATES[x.state])),
    h('small', {}, `${r.all ? `${whenText(x.at)}, ` : ''}${x.app ? `גרסה ${x.app}` : 'גרסה לא ידועה'}`), h('p', { class: 'said' }, x.text),
    r.can ? h('div', { class: 'chips' }, Object.entries(STATES).map(([k, name]) => h('button', { class: `state ${k}`, 'aria-pressed': String(x.state === k), onclick: (e) => change(e.currentTarget, x, k) }, name))) : null,
    /* The server gives this only to the dev and to whoever wrote the message. */
    x.chat ? h('button', { class: `btn ${x.chat.wait ? 'hot' : ''}`, onclick: () => openChat(x, r.can) }, x.chat.wait ? (x.chat.wait === 1 ? 'תשובה חדשה בצ\'אט' : `${x.chat.wait} תשובות חדשות בצ'אט`) : `צ'אט עם ${r.can ? x.trial ? 'משתמש הבדיקה' : x.name : 'המתכנת'}`, why1(x.chat.n ? `${x.chat.n === 1 ? 'הודעה אחת' : `${x.chat.n} הודעות`}. רק שניכם רואים` : 'רק שניכם רואים')) : null);
  const form = reportForm(() => load());
  const talk = isTop(myRole()) ? [] : [h('p', {}, 'אפשר לדבר עם המתכנת על כל הודעה בצ\'אט שלה. את הצ\'אט רואים רק אתה והמתכנת.')];
  const win = sheet(boss ? 'הודעות מהמשתמשים' : 'יש לכם בעיה? כתבו לנו', h('div', {}, amTest() ? h('p', {}, 'בדיקה: ההודעה מגיעה רק למתכנת. המנהל, ראשי הצוות והעובדים לא רואים אותה.') : boss ? null : h('p', {}, 'ההודעה מגיעה רק למתכנת ולמנהל. עובדים אחרים לא רואים אותה.'), boss ? [list, crashes, h('details', {}, h('summary', {}, 'לכתוב הודעה בעצמי'), form)] : [form, ...talk, list], h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
  win.layer.shown = load; list.append(h('p', {}, 'טוען...')); load();
}
/* The talk about one message, between the dev and whoever wrote it. The server refuses everyone else, the manager too. Nothing of it is kept on the phone. */
function openChat(x, dev) {
  const list = h('div', { class: 'talk', role: 'log', 'aria-live': 'polite' }), text = h('textarea', { id: 'chat-text', maxlength: '1000', rows: '2', 'aria-label': 'הודעה חדשה', placeholder: 'כתוב הודעה' }), error = h('p', { class: 'error', role: 'alert' });
  let was = '', clockId = 0, wait = null; /* wait: what was sent and got no answer, so a second press never writes it twice */
  const load = async () => {
    clearTimeout(clockId);
    if (!document.hidden) {
      const r = await call('chat', { p_token: teamToken(), p_report: x.id }); if (!win.el.isConnected) return;
      if (r.error) { if (r.error !== 'net' || !was) list.replaceChildren(h('p', { class: 'error' }, why(r.error))); }
      else if (JSON.stringify(r.list) !== was) {
        was = JSON.stringify(r.list); const last = r.list.findLast((m) => m.mine);
        list.replaceChildren(...(r.list.length ? r.list.map((m) => h('div', { class: `msg ${m.mine ? 'me' : ''}` }, h('p', { class: 'said' }, m.text), h('small', {}, `${whenText(m.at)}${m === last && m.seen ? ', נקרא' : ''}`))) : [h('p', {}, 'עוד אין הודעות בצ\'אט הזה.')]));
        list.lastChild.scrollIntoView({ block: 'nearest' }); H.next = 0; askStatus();
      }
    }
    if (win.el.isConnected) clockId = setTimeout(load, 5000);
  };
  const send = async (e) => {
    const b = e.currentTarget, body = text.value.trim(); error.textContent = '';
    if (!body) { error.textContent = 'כתוב קודם משהו.'; return; }
    if (wait?.body !== body) wait = { id: crypto.randomUUID(), body };
    b.disabled = true; const r = await call('chat_add', { p_token: teamToken(), p_id: wait.id, p_report: x.id, p_text: body }); b.disabled = false;
    if (r.error) { error.textContent = r.error === 'net' ? 'אין אינטרנט, וההודעה לא נשלחה. היא נשארה כאן, נסה שוב.' : why(r.error); return; }
    wait = null; text.value = ''; await load();
  };
  const win = sheet(`צ'אט עם ${dev ? x.trial ? 'משתמש הבדיקה' : x.name : 'המתכנת'}`, h('div', {}, h('div', { class: 'check' }, h('small', {}, 'על ההודעה:'), h('p', { class: 'said' }, x.text)), h('p', {}, dev ? 'רק אתה ומי שכתב את ההודעה רואים את הצ\'אט. המנהל לא רואה אותו.' : 'רק אתה והמתכנת רואים את הצ\'אט הזה.'), list, text, error,
    h('button', { class: 'btn primary', onclick: send }, 'שליחה'), h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
  list.append(h('p', {}, 'טוען...')); load();
}
const chatCard = () => (teamToken() && T.chats ? h('button', { class: 'card glass alert', onclick: openReports }, icon('bell'), h('span', {}, h('b', {}, T.chats === 1 ? 'תשובה חדשה בצ\'אט' : `${T.chats} תשובות חדשות בצ'אט`), h('small', {}, 'לחץ כדי לקרוא ולענות')), icon('left')) : null);

/* ---------- errors that the app notices by itself ---------- */
/* What broke and in which line, and never what people typed. It goes to the dev only, once for each error, and waits here if there is no internet. */
const KEY_CRASH = 'yomit.crash', toldCrashes = new Set(), waitingCrashes = () => { try { const l = JSON.parse(read(KEY_CRASH)); return Array.isArray(l) ? l : []; } catch { return []; } };
let sendingCrashes = false;
function crashed(e) {
  if (DEMO || !teamToken()) return;
  const x = e?.error || e?.reason, at = String(x?.stack || '').match(/([\w-]+\.js)(?:\?[^:]*)?:(\d+)/), text = `${x?.name || 'Error'}: ${String(x?.message || e?.message || x || '').slice(0, 200)} (${at ? `${at[1]}:${at[2]}` : e?.filename ? `${e.filename.split('/').pop()}:${e.lineno}` : '?'})`;
  if (toldCrashes.has(text) || toldCrashes.size >= 5 || /ResizeObserver loop/.test(text)) return;
  toldCrashes.add(text); write(KEY_CRASH, JSON.stringify([...waitingCrashes(), { text, app: VERSION }].slice(-5))); flushCrashes();
}
async function flushCrashes() {
  if (sendingCrashes || !waitingCrashes().length) return; sendingCrashes = true;
  try {
    for (const x of waitingCrashes()) {
      const r = await call('crash', { p_token: teamToken(), p_text: x.text, p_app: x.app }); if (r.error === 'net') return;
      write(KEY_CRASH, JSON.stringify(waitingCrashes().filter((y) => y.text !== x.text)));
    }
  } finally { sendingCrashes = false; }
}

/* ---------- notices to the phone, for the dev and the manager ---------- */
/* What each one gets is decided by the server: the dev gets problems, and the manager gets changes in the shifts, without money. KEY_PUSH is the address
   that this phone gave to the server. The regular version and the one in next/ have different addresses, so after moving the new one is sent. */
const KEY_PUSH = 'yomit.push', canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const soon = (p, ms = 10000) => Promise.race([p, new Promise((ok, no) => setTimeout(() => no(new Error('slow')), ms))]);
async function giveAddress() {
  const r = await call('push', { p_token: teamToken() }); if (r.error) return r.error;
  if (!r.key) return 'nokey';
  const { pushManager } = await soon(navigator.serviceWorker.ready), key = Uint8Array.from(atob(r.key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  let sub = await pushManager.getSubscription(); const old = sub?.options?.applicationServerKey;
  if (old && String(new Uint8Array(old)) !== String(key)) { await sub.unsubscribe(); sub = null; }
  sub ||= await soon(pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }), 20000);
  if (r.on && read(KEY_PUSH) === sub.endpoint) return '';
  const { endpoint, keys } = sub.toJSON(), a = await call('push', { p_token: teamToken(), p_do: 'on', p_sub: { endpoint, p256dh: keys.p256dh, auth: keys.auth } });
  if (!a.error) write(KEY_PUSH, endpoint);
  return a.error || '';
}
/* Once each time the app opens: the address is still the right one. */
async function pushAgain() {
  if (T.pushed === teamToken() || DEMO || TRY || read(KEY_PUSH) === null || !isTop(myRole()) || !canPush() || Notification.permission !== 'granted') return;
  T.pushed = teamToken(); try { if (await giveAddress() === 'net') T.pushed = null; } catch { /* the next time the app opens */ }
}
async function pushOff() {
  const r = await call('push', { p_token: teamToken(), p_do: 'off' }); if (r.error) return r.error;
  write(KEY_PUSH, null); try { await (await (await soon(navigator.serviceWorker.ready)).pushManager.getSubscription())?.unsubscribe(); } catch { /* the server already forgot it */ }
  return '';
}
function pushCard() {
  const role = myRole(); if (DEMO || TRY || !teamToken() || !isTop(role) || amTest()) return null;
  const el = h('section', { class: 'card glass' }), what = role === 'dev' ? 'הודעה חדשה על תקלה, תשובה בצ\'אט, שגיאה, או שהאתר לא נפתח' : 'מי שינה משמרת ומה השתנה, בלי סכומי כסף';
  const PUSH_WHY = { nokey: 'השרת עוד לא מוכן לשלוח התראות. נסה שוב בעוד כמה דקות.', denied: 'ההתראות של יומית חסומות בטלפון. פותחים אותן בהגדרות הטלפון, בהתראות של יומית, ואז מנסים כאן שוב.', gone: 'הטלפון הזה עוד לא רשום להתראות. כבה והפעל שוב.', much: 'נשלחו כבר כמה התראות ניסיון. נסה שוב בעוד עשר דקות.' };
  let busy = false;
  const run = async (job, done) => {
    if (busy) return; busy = true; fill('רגע...'); let bad;
    try { bad = await job(); } catch { bad = 'again'; }
    busy = false; fill('', bad ? PUSH_WHY[bad] || why(bad) : ''); if (!bad) toast(done);
  };
  /* The question of the phone has to come right after the press, before anything else. */
  const press = () => (read(KEY_PUSH) !== null && Notification.permission === 'granted' ? run(pushOff, 'ההתראות כבויות בטלפון הזה') : run(async () => (await Notification.requestPermission() === 'granted' ? giveAddress() : 'denied'), 'ההתראות פועלות'));
  const fill = (note = '', bad = '') => {
    const on = canPush() && read(KEY_PUSH) !== null && Notification.permission === 'granted';
    el.replaceChildren(h('h2', {}, 'התראות'), ...(!canPush() ? [h('p', {}, apple ? 'באייפון ההתראות עובדות רק כשפותחים את יומית מהאייקון שבמסך הבית, עם iOS 16.4 ומעלה.' : 'הדפדפן הזה לא יודע לקבל התראות. פתח את יומית בכרום.')]
      : [toggle('התראות בטלפון הזה', `${on ? 'פועל' : 'כבוי'}. ${what}`, on, press), on ? menuRow('לשלוח התראת ניסיון', 'אמורה להופיע תוך כמה שניות', () => run(async () => (await call('push', { p_token: teamToken(), p_do: 'test' })).error, 'נשלחה. תוך כמה שניות היא תופיע')) : '']),
      note ? h('p', { role: 'status' }, note) : '', bad ? h('p', { class: 'error', role: 'alert' }, bad) : '');
  };
  fill(); return el;
}
const reportTile = () => (!teamToken() || !myRole() ? null : isTop(myRole()) ? wideTile('הודעות מהמשתמשים', 'תקלות שכתבו לכם, ואפשר גם לכתוב', 'bell', openReports) : wideTile('יש לכם בעיה? כתבו לנו כאן', whoReads(), 'bell', openReports));
const knocked = () => teamToken() && T.knocks && myRole() === 'dev';
const knockCard = () => (knocked() ? h('button', { class: 'card glass alert knock', onclick: openUsers }, icon('phone'), h('span', {}, h('b', {}, 'מישהו ניסה להיכנס ממכשיר אחר'), h('small', {}, T.knocks === 1 ? 'אצל משתמש אחד. לחץ כדי לראות' : `אצל ${T.knocks} משתמשים. לחץ כדי לראות`)), icon('left')) : null);
/* Problems are told only to the dev. The manager has the same list in the menu, without being called to it. */
const newsCard = () => (teamToken() && T.news && myRole() === 'dev' ? h('button', { class: 'card glass alert', onclick: openReports }, icon('bell'), h('span', {}, h('b', {}, T.news === 1 ? 'הודעה חדשה על תקלה' : `${T.news} הודעות חדשות על תקלות`), h('small', {}, 'לחץ כדי לקרוא')), icon('left')) : null);

/* ---------- the places of work, one list for the manager and the dev ---------- */
/* The phone keeps its own list too, because its shifts point at it and it works without internet. KEY_PLACES remembers which place here is
   which place on the server, and how it looked when the two were the same, so we know which side changed. A place is never deleted by this. */
const KEY_PLACES = 'yomit.places', samePlace = (a, b) => !!a && !!b && a.name === b.name && a.note === b.note && a.gone === b.gone, lookOf = (p) => ({ name: p.name, note: p.note, gone: p.gone });
let placesRun = null;
async function syncPlaces() { while (placesRun) await placesRun; placesRun = joinPlaces(); try { return await placesRun; } finally { placesRun = null; } }
async function joinPlaces() {
  const token = teamToken(); if (!token || !isTop(myRole())) return { error: 'manager' };
  let r = await call('places', { p_token: token }); if (r.error) return r;
  T.placesAt = Date.now(); T.places = r.list; if (!onPhone()) return r;
  const map = kept(KEY_PLACES), before = new Map(state.places.map((p) => [p.id, lookOf(p)])), used = new Set(Object.values(map).map((m) => m.id)); let sent = false, trial = false;
  const save1 = async (id, p) => { const x = await call('place_save', { p_token: token, p_id: id, p_name: p.name, p_note: p.note, p_gone: p.gone }); if (!x.error) sent = true; if (x.error === 'trial') trial = true; return x; };
  for (const [id, p] of before) {
    const was = map[id], far = was && r.list.find((x) => x.id === was.id);
    if (!far) {
      if (p.gone) continue;
      const same = r.list.find((x) => !x.gone && !used.has(x.id) && sameName(x.name, p.name));
      if (same) {
        /* The same place on both sides, met for the first time. An address that only this phone has is not lost. */
        const both = `${same.note}, ${p.note}`; used.add(same.id); map[id] = { id: same.id, ...p };
        if (p.note && !same.note.includes(p.note)) await save1(same.id, { name: same.name, note: same.note && both.length <= 120 ? both : same.note || p.note, gone: false });
        continue;
      }
      const x = await save1(null, p); if (x.error === 'net') return x;
      if (!x.error) { map[id] = { id: x.id, ...p }; used.add(x.id); }
    } else if (!samePlace(p, was) && samePlace(far, was)) { const x = await save1(far.id, p); if (x.error === 'net') return x; }
  }
  if (sent) { r = await call('places', { p_token: token }); if (r.error) return r; T.places = r.list; }
  if (token !== teamToken()) return r;
  let changed = false;
  for (const x of r.list) {
    const id = Object.keys(map).find((k) => map[k].id === x.id), p = id && state.places.find((y) => y.id === id), look = lookOf(x);
    if (!p) { if (!x.gone) { const item = { id: id || uid(), ...look, checks: [] }; state.places.push(item); map[item.id] = { id: x.id, ...look }; changed = true; } continue; }
    if (before.has(id) && !samePlace(p, before.get(id))) continue; /* it was changed here a moment ago, and the next time will send it */
    if (!samePlace(p, look)) { Object.assign(p, look); changed = true; }
    map[id] = { id: x.id, ...look };
  }
  if (changed && !DEMO && !save()) return r;
  write(KEY_PLACES, JSON.stringify(map));
  return trial ? { ...r, error: 'trial' } : r;
}

/* A window that opened just now does not get above it. */
function raiseHalt() { if (!H.on) return; H.el.close(); H.el.showModal(); layers.splice(layers.indexOf(H.layer), 1); layers.push(H.layer); }
function haltForm() {
  const code = h('input', { type: 'text', id: 'h-code', dir: 'ltr', autocomplete: 'off', autocapitalize: 'none', maxlength: '60', 'aria-label': 'קוד מתכנת' }), error = h('p', { class: 'error', role: 'alert' }), ok = h('button', { class: 'btn primary', type: 'submit' }, 'כניסת מתכנת');
  return h('form', { onsubmit: async (e) => {
    e.preventDefault(); if (!code.value.trim()) return;
    ok.disabled = true; error.textContent = ''; const r = await enterTeam('', code.value, true); ok.disabled = false;
    if (r) { error.textContent = r === why('busy') ? 'הקוד שלך מחובר במכשיר אחר. איך משחררים אותו: בקובץ "אם ננעלתי בחוץ".' : r; return; }
    write(KEY_HALT, null); if (!read(KEY_MODE)) write(KEY_MODE, 'team'); location.reload();
  } }, code, error, ok);
}
/* Phones of ours that left while there was no internet. The server is told as soon as it can be, so no code stays stuck here. */
const outList = () => { try { const l = JSON.parse(read(KEY_TEAMOUT)); return Array.isArray(l) ? l.filter((t) => /^[0-9a-f]{64}$/.test(t)) : []; } catch { return []; } };
const leaveLater = (token) => write(KEY_TEAMOUT, JSON.stringify([...new Set([...outList(), token])]));
async function flushOut() {
  for (const token of outList()) {
    if (token === teamToken() || !(await call('logout', { p_token: token })).error) { const rest = outList().filter((t) => t !== token); write(KEY_TEAMOUT, rest.length ? JSON.stringify(rest) : null); }
  }
}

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
const baseLink = () => location.origin + ROOT; /* also from the new version, everyone gets the address of the regular one */
const hereLink = () => baseLink() + (TRY ? 'try/' : ''); /* the address of this icon */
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
function showTeam(asked) {
  return new Promise((done) => {
    const end = (to) => { dropFirst(); teamShell = false; tab = 'home'; $('main').replaceChildren(); done(to); };
    teamShell = true; tab = 'sidur'; leaveShell = () => end('hours');
    /* This is the main screen of a worker. Only before entering, whoever chose the wrong part can go back to the question. */
    if (asked && !teamToken()) { T.first = { screen: true, back: () => end('back') }; layers.push(T.first); sync(); }
    draw(); loadTeam();
  });
}
const dropFirst = () => { if (T.first) { const l = T.first; T.first = null; dropLayer(l); } };
/* The test world is opened from the window of the dev, so that is where it goes back to. */
const enterDemo = () => { sessionStorage.setItem(KEY_RETURN, '1'); location.hash = 'demo'; };
async function openDevAgain() { await loadTeam(); if (T.data?.dev) { openManage(); } hold = false; sync(); }
const openTeam = () => { T.week = null; go('sidur'); loadTeam(); };

/* ---------- the screen ---------- */
const inside1 = (open) => () => (T.offline ? toast(why('net')) : open());
function sidurScreen() {
  if (DEMO && B.gone) return demoGone();
  if (T.halted) return [demoPanel(), h('section', { class: 'empty glass' }, h('h2', {}, why('stopped')))];
  const banner = teamShell && !DEMO ? installBanner() : null, dev = myRole() === 'dev';
  const body = !teamToken() ? loginCard() : !T.data ? [h('section', { class: 'empty glass' }, h('h2', {}, T.offline || 'טוען את הסידור...'), T.offline ? h('button', { class: 'btn', onclick: () => loadTeam() }, 'לנסות שוב') : null)]
    : T.data.status === 'waiting' ? waitingCard() : weekCards();
  return [DEMO ? demoPanel() : null, ...body, banner,
    teamShell && !DEMO && !teamToken() && !banner ? wideTile('איך להתקין', 'להוסיף את יומית למסך הבית', 'more', openGuide) : null,
    teamShell && !DEMO && (!T.data?.me || isBoss()) ? wideTile('רישום שעות ושכר', 'למנהל: לרשום מי עבד וכמה. נפתח עם סיסמה', 'sum', () => leaveShell()) : null,
    /* Everything about the workers, the places and the app starts here. */
    ...(teamToken() && isBoss() ? [h('h2', { class: 'bottom-head' }, 'ניהול'),
      wideTile('עובדים', 'הוסף עובד, קודים, שכר וקבוצות', 'team', inside1(openPeopleMenu), 'strong'),
      wideTile('מקומות העבודה', 'להוסיף מקום, או לשנות שם וכתובת', 'pin', () => (onPhone() ? openPlaces() : inside1(openPlaces)()), 'strong'),
      wideTile(dev ? 'כניסת המתכנת' : 'ניהול האפליקציה', knocked() ? 'מישהו ניסה להיכנס ממכשיר אחר' : dev ? 'הודעות על תקלות, סגירה וגרסאות' : 'הודעות על תקלות והחזרת סידור ישן', 'phone', inside1(openManage), knocked() ? 'knock' : '')] : []),
    teamToken() ? wideTile('הגדרות', teamShell ? 'התקנה במסך הבית, והתנתקות מהחשבון' : 'גיבוי, סיסמה, התקנה והתנתקות', 'more', () => go('more')) : null,
    isBoss() ? null : reportTile()];
}
function loginCard() {
  const l = teamLink(), note = T.note ? h('section', { class: 'card glass alert' }, h('p', {}, T.note)) : null;
  /* The code sticks to the first place it is used in. On the iPhone the icon is a different place from Safari, and so is every other browser. */
  if (!standalone() && !T.anyway && (apple || wrongBrowser)) return [note, h('section', { class: 'card glass alert' },
    h('h2', {}, wrongBrowser ? (apple ? 'קודם פותחים בספארי' : 'קודם פותחים בכרום') : 'קודם מתקינים, ואז נכנסים'),
    h('p', {}, wrongBrowser ? 'הקוד שלך נקשר למקום הראשון שנכנסים בו. לכן העתק את הקישור ופתח אותו שם.' : 'הקוד שלך נקשר למקום הראשון שנכנסים בו. הוסף את יומית למסך הבית, פתח אותה מהאייקון, ושם הקלד את השם והקוד.'),
    l?.code ? h('div', { class: 'check' }, h('p', {}, `השם: ${l.name}`), h('p', { class: 'code', dir: 'ltr' }, niceCode(l.code))) : null,
    wrongBrowser ? h('button', { class: 'btn primary', onclick: () => copyText(hereLink() + linkOf(l), 'הקישור הועתק') }, 'העתקת הקישור') : h('button', { class: 'btn primary', onclick: () => openGuide() }, 'איך מתקינים'),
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
    } }, h('label', { for: 't-name' }, 'השם שלך (למנהל ולמתכנת לא חובה)'), name, h('label', { for: 't-code' }, 'הקוד האישי'), code, error, ok))];
}
/* The browser of Samsung says so, and Chrome says the model only when it is asked. */
async function isSamsung() {
  if (phone !== 'android') return false;
  if (/SamsungBrowser|\bSM-[A-Z]/.test(agent)) return true;
  try { return /^(SM-|SAMSUNG)/i.test((await Promise.race([navigator.userAgentData.getHighEntropyValues(['model']), new Promise((r) => setTimeout(r, 1000, {}))])).model || ''); } catch { return false; }
}
async function enterTeam(name, code, quiet) {
  await flushOut();
  const label = `${apple ? 'אייפון' : await isSamsung() ? 'סמסונג' : phone === 'android' ? 'אנדרואיד' : 'מחשב'}${standalone() ? '' : ', בדפדפן'}`;
  for (let i = 0; i < 2; i++) {
    /* Kept before it is sent: if the answer gets lost on the way, the next try is still the same phone. */
    let token = read(KEY_NEWTOKEN);
    if (!/^[0-9a-f]{64}$/.test(token || '')) { token = hex(crypto.getRandomValues(new Uint8Array(32))); if (!write(KEY_NEWTOKEN, token)) return 'לא הצלחתי לשמור בטלפון.'; }
    const r = await call('login', { p_name: name, p_code: code, p_token: token, p_label: label });
    if (r.error === 'again') { leaveLater(token); write(KEY_NEWTOKEN, null); await flushOut(); continue; }
    if (r.error) return why(r.error);
    /* The code of a real person is not left stuck on the icon of the test user. */
    if (TRY && !r.trial) { leaveLater(token); write(KEY_NEWTOKEN, null); await flushOut(); return 'כאן נכנסים רק עם קוד ניסיון. עם קוד רגיל נכנסים ביומית הרגילה.'; }
    const old = teamToken(); if (!write(KEY_TEAM, token)) return 'לא הצלחתי לשמור בטלפון.';
    if (old && old !== token) { leaveLater(old); await flushOut(); }
    write(KEY_NEWTOKEN, null); write(KEY_TEAMLINK, null); T.note = ''; T.data = null; T.week = null;
    if (quiet) return '';
    dropFirst(); draw(true); await loadTeam();
    return '';
  }
  return why('again');
}
/* Leaving the account, to enter with another code. The server switches this phone off. Nothing else is touched: the hours on the phone,
   the copies of them, and the list of what was already sent (KEY_SENT) all stay, so shifts that wait for the server keep waiting. */
async function leaveTeam() {
  const token = teamToken(), role = myRole();
  if (!token || !await ask('בטוח שאתה רוצה להתנתק?', `שום דבר לא נמחק: לא בשרת ולא בטלפון, גם לא משמרות שעוד לא הועברו לשרת. כדי להיכנס שוב תצטרך להקליד קוד${isTop(role) ? ', אז ודא שהקוד שמור אצלך' : ''}.`, 'כן, להתנתק', true)) return;
  const r = await call('logout', { p_token: token });
  if (r.error && !await ask('השרת לא ענה', 'אפשר להתנתק בטלפון הזה עכשיו. הקוד ייכנס ממכשיר אחר רק אחרי שיומית תיפתח כאן פעם אחת עם אינטרנט.', 'להתנתק בכל זאת', true)) return;
  if (token !== teamToken()) return;
  if (r.error) leaveLater(token);
  for (const k of [KEY_TEAM, KEY_TEAMLAST, KEY_TEAMLINK, KEY_NEWTOKEN, KEY_PUSH]) write(k, null);
  for (const k of ['news', 'knocks', 'chats']) T[k] = 0;
  T.turn++; T.data = null; T.week = null; T.note = ''; T.offline = '';
  if (NEXT && !DEMO) { goRegular('התנתקת מהחשבון'); return; }
  /* From the settings to the entrance of the schedule. In the full app the step before it is the main screen. */
  if (tab === 'more' && teamShell) { const l = layers.findLast((x) => x.screen); tab = 'sidur'; dropLayer(l); draw(); }
  else if (tab === 'more') { for (const l of layers.filter((x) => x.screen)) layers.splice(layers.indexOf(l), 1); tab = 'home'; go('sidur'); }
  else draw();
  window.scrollTo(0, 0); toast('התנתקת מהחשבון');
}
const whoAmI = () => { if (T.data?.me) return T.data.me; try { return JSON.parse(read(KEY_TEAMLAST)).data.me; } catch { return null; } };
const myRole = () => whoAmI()?.role;
/* The last thing in the settings, for every rank. */
function accountCard() {
  const me = whoAmI();
  return teamOn() && teamToken() ? h('section', { class: 'card glass' }, h('h2', {}, 'החשבון בסידור העבודה'), me ? h('p', {}, `מחובר: ${me.name}${me.name === RANK[me.role] ? '' : `, ${RANK[me.role]}`}`) : null, menuRow('התנתקות מהחשבון', 'שום דבר לא נמחק. כדי לחזור מקלידים שוב את הקוד', leaveTeam, 'danger')) : null;
}
/* The settings of whoever came only for the schedule. The hours on the phone are behind the password, so nothing about them is here. */
const teamMoreScreen = () => [pushCard(), h('section', { class: 'card glass' }, h('h2', {}, 'התקנה במסך הבית'), menuRow('איך להתקין', 'כדי שיומית תיפתח בלחיצה אחת', () => openGuide())),
  h('p', { class: 'version' }, `יומית, גרסה ${VERSION}.`), accountCard()];
const waitingCard = () => [h('section', { class: 'empty glass' }, h('h2', {}, 'מחכים לאישור של המנהל'), h('p', {}, `שלום ${T.data.name}. הקוד הזה כבר נכנס מטלפון אחר, אז המנהל צריך לאשר את הטלפון הזה.`), h('p', {}, 'המסך יתעדכן לבד אחרי האישור.'), h('button', { class: 'btn', onclick: () => loadTeam() }, 'לבדוק עכשיו'))];

const addDays = (iso, n) => { const d = dateOf(iso); d.setDate(d.getDate() + n); return isoOf(d); };
const weekOf = (iso) => addDays(iso, -dateOf(iso).getDay());
const shortDate = (iso) => `${+iso.slice(8)}.${+iso.slice(5, 7)}`;
const hoursOf = (s) => `\u2066${s.starts}-${s.ends}\u2069`;
function showWeek(week) { T.week = week; loadTeam(week); }

/* One week at a time, and each day once. The other weeks open only with a button. */
function weekCards() {
  const d = T.data, boss = isTop(d.me.role), dev = d.me.role === 'dev', leads = d.me.role === 'leader', day0 = d.now.slice(0, 10), now = weekOf(day0), next = addDays(now, 7), off = !!T.offline;
  const name = d.week === now ? 'השבוע' : d.week === next ? 'השבוע הבא' : d.week === addDays(now, -7) ? 'השבוע הקודם' : d.week > now ? 'שבוע שיבוא' : 'שבוע שעבר';
  const mine = d.shifts.filter((s) => s.who.some((w) => w.mine)).length, before = addDays(d.week, -7);
  const other = d.open.find((w) => w !== d.week && w > now);
  const STATE = { none: ['השבוע הזה עוד לא נפתח', boss ? 'הוסף משמרות עם ה-+ שליד כל יום, ואז פתח אותו לעובדים.' : 'כשהמנהל יפתח אותו, המשמרות יופיעו כאן.'], draft: ['עוד לא פתוח לעובדים', 'העובדים עוד לא רואים את המשמרות של השבוע הזה.'], open: ['פתוח לבחירה', boss ? 'העובדים רואים ובוחרים משמרות.' : 'מי שבוחר ראשון מקבל. אפשר לבטל רק את שלך.'], locked: ['הסידור סגור', boss ? 'העובדים רואים, ורק אתה יכול לשנות.' : 'אפשר לראות. לשינוי דבר עם המנהל.'] };
  const move = (state, text) => h('button', { class: `btn ${state === 'open' ? 'primary' : ''}`, onclick: () => act('week', { p_week: d.week, p_state: state }, text) }, state === 'open' ? ['לפתוח את השבוע לעובדים', why1('מעכשיו הם יכולים לבחור משמרות')] : ['לסגור לשינויים', why1('העובדים ימשיכו לראות, אבל לא לשנות')]);
  const week = (text, to, cls = '') => h('button', { class: `btn ${cls}`, onclick: () => { showWeek(to); window.scrollTo(0, 0); } }, text);
  const days = Array.from({ length: 7 }, (_, i) => addDays(d.week, i)).map((day) => [day, d.shifts.filter((s) => s.day === day)]);
  return [dev && d.dev?.stopped ? h('section', { class: 'card glass alert' }, h('h2', {}, 'האפליקציה סגורה'), h('p', {}, d.dev.back ? `רק אתה נכנס לחדשה. האחרים יכולים לעבור לגרסה ${d.dev.back}.` : 'רק אתה נכנס. כל השאר רואים שיש תקלה.'), off ? null : h('button', { class: 'btn primary', onclick: startApp }, 'התקלה תוקנה, לפתוח לכולם')) : null,
    knockCard(), newsCard(), chatCard(),
    h('section', { class: 'hello' }, h('h2', {}, `שלום ${d.me.name}`), h('p', {}, dev ? 'אתה המתכנת. הכול פתוח בפניך' : boss ? 'אתה המנהל של הסידור' : leads && !mine ? 'אתה ראש צוות' : mine ? `בחרת ${mine === 1 ? 'משמרת אחת' : `${mine} משמרות`} בשבוע הזה` : 'עוד לא בחרת משמרות בשבוע הזה')),
    off ? null : h('button', { class: 'tile glass wide team-tile', onclick: () => openPay() }, icon('sum'), h('span', {}, h('strong', {}, boss ? 'סיכום עובדים' : 'השעות והשכר שלי'), h('small', {}, boss ? 'שעות, שכר וטיפים של כל עובד, לפי שבוע או חודש' : 'כמה עבדת וכמה הרווחת'))),
    canAdd() ? h('button', { class: 'tile glass wide team-tile', onclick: openAdd1 }, icon('plus'), h('span', {}, h('strong', {}, 'הוסף משמרת'), h('small', {}, 'של היום, או מתאריך שעבר ששכחת לרשום'))) : null,
    leads && !off ? h('button', { class: 'tile glass wide team-tile', onclick: openGroup }, icon('team'), h('span', {}, h('strong', {}, 'הקבוצה שלי'), h('small', {}, 'העובדים שהמנהל שם בקבוצה שלך'))) : null,
    off ? h('section', { class: 'card glass alert' }, h('p', {}, T.offline)) : null,
    !boss && other ? h('button', { class: 'card glass alert', onclick: () => showWeek(other) }, icon('days'), h('span', {}, h('b', {}, 'שבוע נוסף פתוח לבחירה'), h('small', {}, 'לחץ כדי לבחור משמרות')), icon('left')) : null,
    h('section', { class: `card glass week ${d.state === 'open' ? 'is-open' : ''}` },
      h('div', { class: 'week-head', 'aria-live': 'polite' }, h('h2', {}, name), h('span', {}, `\u2066${shortDate(d.week)}\u2069 עד \u2066${shortDate(addDays(d.week, 6))}\u2069`)),
      ...(d.week === now ? [week('לראות את השבוע הבא', next), week('השבוע הקודם', before, 'plain')] : [week('חזרה לשבוע הנוכחי', now, 'primary'), h('div', { class: 'pair' }, week('שבוע אחד אחורה', before), week('שבוע אחד קדימה', addDays(d.week, 7)))]),
      h('div', { class: 'week-state' }, h('b', {}, STATE[d.state][0]), h('p', {}, STATE[d.state][1]),
        boss && !off && !d.shifts.length ? h('button', { class: 'btn', onclick: () => act('week_copy', { p_from: before, p_to: d.week }, 'המשמרות הועתקו') }, 'להעתיק משמרות מהשבוע הקודם', why1('אותם ימים ושעות, בלי האנשים')) : null,
        boss && !off && d.shifts.length && d.state !== 'open' ? move('open', 'השבוע פתוח לעובדים') : null, boss && !off && d.state === 'open' ? move('locked', 'הסידור סגור לשינויים') : null),
      !boss && !d.shifts.length && !weekPay(d)?.rows.some((x) => x.mine) ? null : days.map(([day, list]) => h('div', { class: `day ${day === day0 ? 'today' : ''}` },
        h('div', { class: 'day-head' }, h('h3', {}, h('span', {}, shortDay(day)), day === day0 ? h('span', { class: 'tag free' }, 'היום') : null), list.length || weekPay(d)?.rows.some((x) => x.day === day) ? null : h('span', {}, 'אין משמרות'),
          boss && !off ? h('button', { class: 'day-add', 'aria-label': `להוסיף משמרת ביום ${shortDay(day)}`, onclick: () => editShift(null, day) }, icon('plus')) : null),
        list.map((s) => shiftBox(s, boss, d.state, off)), dayMoney(day, list, d))))];
}
const sendHint = () => { const job = toSend(); return !job.any ? 'הכול כבר בשרת' : job.shifts ? `${nShifts(job.shifts)} ${job.shifts === 1 ? 'מחכה' : 'מחכות'} לאישור שלך` : 'יש שינויים שמחכים לאישור שלך'; };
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
    h('div', { class: 'names' }, s.who.map((w) => nameLink(w.mine ? `${w.name} (אתה)` : nameTag(w), pageOf(w, s.day), w.mine ? 'me' : '')), s.who.length ? null : h('small', {}, 'עוד אין אף אחד')),
    boss ? (off ? null : h('button', { class: 'btn', onclick: () => editShift(s) }, 'עריכה ואנשים', why1('שעות, כמה צריך, ומי עובד')))
      : mine ? (free ? h('button', { class: 'btn danger', onclick: press }, 'לבטל את המשמרת שלי', why1('המקום יתפנה למישהו אחר')) : null)
      : free ? h('button', { class: `btn ${left > 0 ? 'primary' : ''}`, disabled: left <= 0, onclick: press }, left > 0 ? ['אני רוצה לעבוד', why1('המשמרת נרשמת על שמך מיד')] : 'המשמרת מלאה') : null);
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
    const add = h('select', { 'aria-label': 'להוסיף עובד', onchange: () => { if (add.value) change(add.value, true); } }, h('option', { value: '' }, 'להוסיף עובד...'), out.map((p) => h('option', { value: p.id }, nameTag(p))));
    /* Moving to another shift of the same week that still has room. */
    const move = (w) => {
      const to = T.data.shifts.filter((x) => x.id !== s.id && x.who.length < x.need && !x.who.some((y) => y.id === w.id));
      const el = to.length ? h('select', { 'aria-label': `להעביר את ${w.name} למשמרת אחרת`, onchange: async () => { if (el.value) { await act('move', { p_from: s.id, p_to: el.value, p_person: w.id }, 'המעבר למשמרת אחרת נשמר'); drawPeople(); } } }, h('option', { value: '' }, 'להעביר למשמרת אחרת...'), to.map((x) => h('option', { value: x.id }, `${dayName(x.day)}, ${hoursOf(x)} ${x.title}`))) : null;
      return el;
    };
    people.replaceChildren(h('div', { class: 'label' }, `מי עובד (${cur.who.length} מתוך ${cur.need})`), ...cur.who.map((w) => h('div', {}, h('div', { class: 'row-top person' }, h('span', {}, nameLink(nameTag(w), pageOf(w, day))), h('button', { 'aria-label': `להסיר את ${w.name}`, onclick: () => change(w.id, false) }, icon('trash'))), move(w))), ...(cur.who.length < cur.need && out.length ? [add] : []));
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
/* The code of a leader or a worker, with a message that is ready to be sent. */
function showCode(r) {
  const code = niceCode(r.code), link = baseLink() + linkOf({ code: r.code, name: r.name });
  const text = `${DEMO ? 'זו רק בדיקה של יומית, הקוד לא אמיתי.\n' : ''}שלום ${r.name}, זה סידור העבודה ביומית.\n${link}\nהשם: ${r.name}\nהקוד: ${code}\nהקוד עובד רק במכשיר אחד. פתח את הקישור בטלפון שלך, ואל תעביר אותו הלאה.`;
  const win = sheet(`הקוד של ${r.name}`, h('div', {}, h('div', { class: 'check' }, h('p', { class: 'code', dir: 'ltr' }, code), h('p', {}, `שלח אותו רק ל${r.name}. אפשר לראות אותו שוב ב"כל המשתמשים".`)),
    navigator.share ? h('button', { class: 'btn primary', onclick: () => navigator.share({ text }).catch(() => {}) }, `שליחה ל${r.name}`, why1('פותח וואטסאפ עם הודעה מוכנה')) : null,
    h('button', { class: 'btn', onclick: () => copyText(text, 'ההודעה הועתקה') }, 'העתקת ההודעה', why1('כדי להדביק אותה בעצמך')), h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
}
/* Choosing a code. send(code) goes to the server and returns the word of a mistake, or nothing. The code is not kept anywhere here. */
function chooseCode(title, text, top, yes, send) {
  const code = h('input', { type: 'text', id: 'c-code', dir: 'ltr', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', maxlength: '40' }), error = h('p', { class: 'error', role: 'alert' });
  const store = async (e) => {
    const b = e.currentTarget, bare = code.value.toLowerCase().replace(/[\s-]/g, '');
    if (/[^0-9a-z]/.test(bare)) { error.textContent = 'רק אותיות באנגלית ומספרים.'; return; }
    if (top ? bare.length < 10 || !/[a-z]/.test(bare) || !/\d/.test(bare) || new Set(bare).size < 6 : bare.length < 6) { error.textContent = why(top ? 'weak' : 'short'); return; }
    b.disabled = true; error.textContent = ''; const bad = await send(bare); b.disabled = false;
    if (bad) { error.textContent = why(bad); return; }
    code.value = ''; win.close();
  };
  const win = sheet(title, h('div', {}, h('p', {}, text), h('label', { for: 'c-code' }, top ? 'הקוד החדש: לפחות 10 סימנים, אותיות באנגלית ומספרים' : 'הקוד החדש: לפחות 6 אותיות באנגלית או מספרים'), code,
    top ? h('div', { class: 'check' }, h('p', {}, 'כתוב אותו אצלך לפני שאתה שומר. אחרי השמירה אף אחד לא יכול לראות אותו, גם לא אתה.')) : null, error, h('button', { class: 'btn primary', onclick: store }, yes), h('button', { class: 'btn plain', onclick: () => win.close() }, 'ביטול')));
}
const RANKS_NAME = { dev: 'מתכנת', manager: 'מנהל', leader: 'ראשי צוות', worker: 'עובדים' };
/* ---------- one worker, on the server and on this phone ---------- */
/* The server knows the names and the codes. The wage for an hour is kept on the phone where the hours are written, as always.
   While the hours are still locked behind the password, nothing about them is read or changed. */
const onPhone = () => DEMO || ready;
const sameName = (a, b) => tidy(a, 60).toLowerCase() === tidy(b, 60).toLowerCase();
function serverPeople() { let d = T.data; if (!d) try { d = JSON.parse(read(KEY_TEAMLAST)).data; } catch { /* there is none */ } return d?.people || []; }
function workerOf(p) {
  if (!onPhone()) return null;
  const map = whoIs(), l = state.workers.filter((w) => map[w.id] === p.id);
  return l.find((w) => !w.gone) || state.workers.find((w) => !w.gone && !map[w.id] && !p.tag && sameName(w.name, p.name)) || l[0] || null;
}
const notOnPhone = () => serverPeople().filter((p) => p.role !== 'dev' && (workerOf(p)?.gone ?? true));
/* Writes the wage of a person from the server on this phone, and remembers who it is. Shifts that were already written do not change. */
function toPhone(p, rate, w = workerOf(p), name = w && !w.gone ? w.name : p.name) {
  const item = w || { id: uid() }, was = { ...item };
  Object.assign(item, { name, rate, gone: false }); if (!w) state.workers.push(item);
  if (!DEMO && !save()) { if (w) Object.assign(w, was); else state.workers = state.workers.filter((x) => x !== item); return null; }
  const map = kept(KEY_SENTMAP); if (p.id) map[item.id] = p.id; else delete map[item.id];
  write(KEY_SENTMAP, JSON.stringify(map));
  return worker(item.id) || item;
}
function openRate(p, then) {
  const w = workerOf(p), rate = h('input', { type: 'text', inputmode: 'decimal', id: 'r-rate', autocomplete: 'off' }), error = h('p', { class: 'error', role: 'alert' });
  rate.value = w?.rate ?? RATE;
  const win = sheet(`השכר של ${p.name}`, h('div', {}, h('label', { for: 'r-rate' }, 'שכר לשעה (₪)'), rate, h('p', {}, 'נשמר בטלפון הזה, ומשפיע על משמרות חדשות. במשמרת שכבר נרשמה משנים את השכר בתוך המשמרת.'), error,
    h('button', { class: 'btn primary', onclick: () => {
      const r = typed(rate.value); if (r === null || !(r <= 9999)) { error.textContent = WAGE_BAD; return; }
      const done = toPhone(p, r); if (!done) return;
      win.close(); toast('השכר נשמר'); then?.(done);
    } }, 'שמירה'), h('button', { class: 'btn plain', onclick: () => win.close() }, 'ביטול')));
}
/* The only way to add a worker. First the server keeps the worker, and only then the phone writes the wage. There is no code yet:
   the manager makes one from the list, and until then nobody can enter as this worker.
   w: someone who is on this phone and not on the server yet. The hours that were written stay. */
function openAdd(w) {
  const name = h('input', { type: 'text', id: 'a-name', maxlength: '40', autocomplete: 'off', placeholder: 'למשל: דנה כהן' }), rate = h('input', { type: 'text', inputmode: 'decimal', id: 'a-rate', autocomplete: 'off' }), error = h('p', { class: 'error', role: 'alert' });
  name.value = w?.name || ''; rate.value = w?.rate ?? RATE;
  const store = async (e) => {
    const b = e.currentTarget, n = tidy(name.value, 40), wage = typed(rate.value), find = () => serverPeople().find((p) => sameName(p.name, n)); error.textContent = '';
    if (!readable(n)) { error.textContent = 'צריך לכתוב שם.'; return; }
    if (onPhone() && (wage === null || !(wage <= 9999))) { error.textContent = WAGE_BAD; return; }
    const busy = (on) => { b.disabled = on; b.textContent = on ? 'שומר בשרת...' : 'שמירה'; };
    /* Who is who is written down first, so a second worker with the same name never takes the hours of the first. */
    if (onPhone()) write(KEY_SENTMAP, JSON.stringify({ ...Object.fromEntries(Object.entries(whoIs()).filter(([, id]) => id)), ...kept(KEY_SENTMAP) }));
    const had = new Set(serverPeople().map((p) => p.id));
    busy(true); let r = await call('person_add', { p_token: teamToken(), p_name: n, p_code: false });
    if (r.error === 'old') r = await call('person_add', { p_token: teamToken(), p_name: n }); /* a server from before version 17 also makes the code */    await loadTeam(); busy(false);
    /* The answer got lost on the way, and the worker is there. */
    if (r.error === 'net' && !T.offline) { const p = serverPeople().find((x) => !had.has(x.id) && sameName(x.name, n)); if (p) r = { ok: true, name: n, id: p.id }; }
    if (r.error) { error.textContent = r.error === 'net' ? 'אין חיבור לשרת, והעובד לא נוסף. בדוק את האינטרנט ונסה שוב.' : r.error === 'name' ? 'כבר יש עובד בשם הזה. אם זה אותו אדם, הוא כבר ברשימה ולא צריך להוסיף אותו. אם זה אדם אחר, הוסף שם משפחה.' : why(r.error); return; }
    const p = serverPeople().find((x) => x.id === r.id) || find() || { name: r.name }, local = w || workerOf(p) || (onPhone() ? state.workers.find((x) => !x.gone && sameName(x.name, n)) : null);
    const wrote = !onPhone() || toPhone(p, wage, local || null, r.name);
    T.focus = p.id || null; win.close(); if (!T.users) openUsers();
    toast(wrote ? `${r.name} נוסף לרשימה` : `${r.name} נשמר בשרת, אבל השכר לא נשמר בטלפון.`); if (r.code) showCode(r);
  };
  const win = sheet(w ? `להוסיף את ${w.name} לשרת` : 'הוסף עובד', h('div', {}, h('p', {}, w ? 'אחר כך תוכל ליצור לו קוד כניסה. השעות שכבר רשמת לו נשארות.' : 'העובד נוסף לרשימה. אחר כך לוחצים אצלו על "צור קוד", ושולחים לו את הקוד בפרטי.'), h('label', { for: 'a-name' }, 'שם'), name,
    onPhone() ? [h('label', { for: 'a-rate' }, 'שכר לשעה (₪)'), rate, h('p', {}, 'השכר נשמר בטלפון הזה, לרישום השעות.')] : h('p', {}, 'את השכר לשעה רושמים בטלפון שבו רושמים שעות.'), error,
    h('button', { class: 'btn primary', onclick: store }, 'שמירה'), h('button', { class: 'btn plain', onclick: () => win.close() }, 'ביטול')));
}
/* Whose app is open on the screen right now. Only the dev sees this, and the server refuses everyone else. */
function onlineCard(alive) {
  const el = h('section', { class: 'card glass' }, h('h2', {}, 'מחוברים עכשיו'), h('p', {}, 'בודק...')); let clockId = 0;
  const look = async () => {
    clearTimeout(clockId);
    if (!document.hidden) {
      const r = await call('online', { p_token: teamToken() }); if (!alive()) return;
      const l = (r.list || []).filter((p) => !p.mine);
      el.replaceChildren(h('h2', {}, r.error ? 'מחוברים עכשיו: לא ידוע' : `מחוברים עכשיו חוץ ממך: ${l.length === 1 ? 'מכשיר אחד' : `${l.length} מכשירים`}`),
        ...(r.error ? [h('p', {}, why(r.error))] : l.length ? [...l.map((p) => line(nameLink(p.name, pageOfName(p.name)), p.label, RANK[p.role])), h('p', {}, 'כדאי לחכות עם "בדיקה שהשכר מוסתר".')] : [h('p', { class: 'quiet' }, 'אף אחד אחר לא מחובר. אפשר להריץ "בדיקה שהשכר מוסתר".')]),
        h('p', {}, 'מתעדכן לבד. מי שסגר את יומית יורד מכאן תוך חצי דקה. מי שאין לו אינטרנט לא מופיע.'));
    }
    if (alive()) clockId = setTimeout(look, 4000);
  };
  return { el, look };
}
/* Everybody, by rank. The codes come from the server each time and are never kept on the phone. What the manager may not do, the server refuses. */
function openUsers() {
  const list = h('div', {});
  let d = null, turn = 0, watch = null, live = null, paid = null; /* paid: the hours of this month. */ /* watch: only for the dev. live: the version that everyone has */
  const load = async () => {
    const mine = ++turn, dev = myRole() === 'dev';
    const [r, m, w, v] = await Promise.all([call('users', { p_token: teamToken() }), call('pay', { p_token: teamToken(), p_month: `${today().slice(0, 7)}-01` }), dev ? call('watch', { p_token: teamToken() }) : null, live || !dev ? live : DEMO ? VERSION : versionAt('').catch(() => null)]);
    if (mine !== turn || !win.el.isConnected) return;
    watch = w; live = v || null; paid = m.rows || null;
    if (r.error) { d = null; list.replaceChildren(h('p', { class: 'error' }, r.error === 'manager' ? 'הטלפון הזה כבר לא מחובר.' : why(r.error)), h('button', { class: 'btn', onclick: load }, 'לנסות שוב')); return; }
    d = r; fill();
    if (T.focus) { list.querySelector(`[data-id="${T.focus}"]`)?.scrollIntoView({ block: 'center' }); T.focus = null; }
  };
  const does = async (fn, args, done) => { const r = await act(fn, args, done); await load(); return r; };
  const change = (p) => {
    const boss = d.role === 'dev', top = isTop(p.role), can = boss || !top, w = workerOf(p);
    const rename = () => renamePerson(p, () => { box.close(); return load(); });
    const fresh = () => swapCode(p, () => box.close());
    const choose = () => chooseCode(`קוד חדש ל${p.mine ? 'עצמי' : p.name}`, p.mine ? 'הקוד הישן יפסיק לעבוד. המכשיר הזה יישאר מחובר.' : `הקוד הישן יפסיק לעבוד מיד, והמכשיר של ${p.name} יתנתק.`, top, 'שמירת הקוד', async (code) => {
      const r = await call('person_code', { p_token: teamToken(), p_person: p.id, p_code: code }); if (r.error) return r.error;
      box.close(); toast('הקוד הוחלף'); await load(); return '';
    });
    const release = async () => {
      if (await ask('בטוח שאתה רוצה לשחרר את המכשיר?', p.mine ? 'זה המכשיר שאתה מחובר בו עכשיו. הוא יתנתק, ותצטרך להקליד שוב את הקוד.' : `${p.name} יתנתק מהמכשיר הזה מיד, ויוכל להיכנס ממכשיר אחר עם אותו קוד. שום דבר לא נמחק.`, 'כן, לשחרר', true) && await does('release', { p_person: p.id }, 'המכשיר שוחרר')) box.close();
    };
    const remove = async () => {
      if (!await ask(`בטוח שאתה רוצה למחוק את ${p.name}?`, `הקוד יפסיק לעבוד מיד, והמשמרות הבאות שלו יתפנו. השעות והשכר שכבר נרשמו נשארים.${p.role === 'leader' ? ' הקבוצה שלו תישאר בלי ראש צוות.' : p.role === 'manager' ? ' לא יהיה מנהל עד שתמנה אחר.' : ''}`, 'כן, למחוק', true)) return;
      /* Who it was is kept for the hours that were already sent. On the phone the name only leaves the list of new shifts. */
      if (!await does('person_remove', { p_person: p.id }, 'המשתמש נמחק')) return;
      if (w && !w.gone) { w.gone = true; if (!DEMO) save(); }
      box.close();
    };
    const box = sheet(nameTag(p), h('div', {}, h('section', { class: 'card glass' },
      p.code ? menuRow('שליחת הקוד', 'הודעה מוכנה עם הקישור, השם והקוד', () => showCode(p)) : null,
      menuRow('שנה שם', 'בסידור ובכל המשמרות שלו', rename),
      onPhone() && !top ? menuRow('שכר לשעה', w && !w.gone ? `עכשיו ${money(Math.round(w.rate * 100))} לשעה, למשמרות חדשות` : 'עוד לא נרשם בטלפון הזה', () => openRate(p, () => { box.close(); load(); })) : null,
      can ? menuRow('שחרור מכשיר', p.phone ? `מנתק את ${p.phone}, כדי להיכנס ממכשיר אחר` : 'אין מכשיר רשום', release, '', !p.phone) : null),
      boss || !top ? h('section', { class: 'card glass' }, h('h2', {}, 'קוד'),
        top ? null : hasCode(p) ? menuRow('החלף קוד', 'הקוד הישן מתבטל, ונוצר קוד חדש', fresh) : menuRow('צור קוד', 'קוד שמחובר רק לעובד הזה ולמשמרות שלו', () => makeCode(p, () => box.close())),
        boss ? menuRow('לבחור קוד בעצמי', hasCode(p) ? 'אתה כותב את הקוד, והקוד הישן מפסיק לעבוד' : 'אתה כותב את הקוד', choose) : null) : null,
      can && p.role !== 'dev' ? h('section', { class: 'card glass' }, menuRow('מחיקת המשתמש', 'לא ייכנס יותר. השעות והשכר שנרשמו נשארים', remove, 'danger')) : null,
      h('button', { class: 'btn plain', onclick: () => box.close() }, 'סגירה')));
  };
  /* The first code of a worker. It opens only this worker, with all the shifts that were already written for them. */
  const hasCode = (p) => p.coded ?? true, makeCode = async (p, before = () => {}) => { const r = await does('person_code', { p_person: p.id }); if (r) { before(); showCode(r); } };
  const swapCode = async (p, before) => { if (await ask('להחליף את הקוד?', `הקוד הישן של ${nameTag(p)} יפסיק לעבוד מיד, והמכשיר שלו יתנתק. המשמרות שלו יישארו מחוברות אליו.`, 'כן, להחליף')) await makeCode(p, before); };
  const month1 = (p) => { const l = (paid || []).filter((x) => x.person === p.id), n = new Set(l.map((x) => x.shift)).size, name = MONTHS[+today().slice(5, 7) - 1]; return !paid ? 'כל יום, לפי חודש' : n ? `ב${name}: ${nShifts(n)}, ${clock(l.reduce((s, x) => s + x.min, 0))} שעות` : `אין משמרות ב${name}`; };
  /* What only the dev gets from the server: the version, and who tried to enter from another phone. */
  const about = (p) => watch?.people?.find((x) => x.id === p.id);
  const badge = (x) => (!x ? null : !x.app ? h('span', { class: 'ver none' }, x.seen ? 'גרסה לא ידועה' : 'עוד לא נכנס') : live && x.app < live ? h('span', { class: 'ver old' }, `גרסה ${x.app}, ישנה`) : h('span', { class: 'ver' }, `גרסה ${x.app}`));
  const tryText = (k) => `${k.device}, ${whenText(k.at)}${k.n > 1 ? ` (${k.n} פעמים)` : ''}`;
  const tries = (p, x) => {
    const fresh = x?.knocks.filter((k) => k.fresh) || [], past = x?.knocks.filter((k) => !k.fresh) || [];
    const saw = async (e) => {
      e.currentTarget.disabled = true; const r = await call('watch_seen', { p_token: teamToken(), p_person: p.id, p_until: x.until });
      toast(r.error ? why(r.error) : 'סומן: ראיתי. הרישום נשאר'); H.next = 0; askStatus(); await load();
    };
    return [fresh.length ? h('div', { class: 'warn', role: 'alert' }, h('b', {}, 'מישהו ניסה להיכנס למשתמש הזה ממכשיר אחר'), fresh.map((k) => h('p', { class: 'try' }, tryText(k))),
      h('p', {}, `הכניסה נחסמה, אבל הקוד שהוקלד היה נכון. אם זה לא היה ${p.mine ? 'אתה' : p.name}, אולי מישהו מנסה לפרוץ, וכדאי להחליף קוד.`), h('button', { class: 'btn', onclick: saw }, 'ראיתי', why1('האדום ייעלם, והרישום יישאר'))) : null,
    past.length ? h('details', { class: 'tries' }, h('summary', {}, `ניסיונות קודמים (${past.length})`), past.map((k) => h('p', {}, tryText(k)))) : null];
  };
  const one = (p) => {
    const boss = d.role === 'dev', top = isTop(p.role), can = boss || !top, hidden = p.role === 'dev' && !boss, w = top ? null : workerOf(p), x = about(p);
    return h('div', { class: 'row user', 'data-id': p.id }, h('div', { class: 'who' }, hidden ? h('b', {}, nameTag(p)) : nameLink(p.mine ? `${p.name} (אתה)` : nameTag(p), () => openPay(p, undefined, load), 'strong-name'), badge(x), h('span', { class: `rank-tag ${p.role}` }, RANK[p.role])),
      hidden ? null : h('small', {}, `${p.phone ? `מכשיר רשום: ${p.phone}` : boss ? 'לא מחובר עכשיו לאף מכשיר' : 'אין מכשיר רשום'}${x?.seen ? `. נראה לאחרונה: ${whenText(x.seen)}` : ''}`),
      ...tries(p, x),
      p.role === 'worker' ? (p.groups.length ? p.groups.map((g) => h('div', {}, `קבוצה: ${g.name}, ראש צוות: ${g.leader || 'אין'}`)) : h('div', {}, 'לא בקבוצה')) : p.role === 'leader' ? h('div', {}, `מוביל את: ${p.groups.map((g) => g.name).join(', ')}`) : null,
      w && !w.gone ? h('div', {}, `${money(Math.round(w.rate * 100))} לשעה`) : null,
      top ? h('small', {}, 'הקוד נעול ולא מוצג לאף אחד.') : p.code ? h('p', { class: 'code', dir: 'ltr' }, niceCode(p.code)) : hasCode(p) ? h('small', {}, 'הקוד יופיע כאן אחרי הכניסה הבאה שלו, או אחרי "החלף קוד".') : h('button', { class: 'btn primary', onclick: async (e) => { const b = e.currentTarget; b.disabled = true; await makeCode(p); b.disabled = false; } }, 'צור קוד', why1('עוד אין לו קוד, והוא לא יכול להיכנס')),
      top || !hasCode(p) ? null : menuRow('החלף קוד', 'הקוד הישן מתבטל, ונוצר קוד חדש', () => swapCode(p), 'more'),
      p.role === 'dev' ? null : menuRow('המשמרות והכסף', month1(p), () => openPay(p, undefined, load), 'more'),
      can || p.mine ? menuRow('עריכה', top ? 'שם, קוד ומכשיר' : 'שם, שכר, קוד, שחרור מכשיר ומחיקה', () => change(p), 'more') : null);
  };
  /* Workers that were added only on this phone, before there was one way to add. */
  const alone = () => { if (!onPhone()) return []; const map = whoIs(); return state.workers.filter((w) => !w.gone && !map[w.id]); };
  const loose = (l) => (l.length ? [h('h2', { class: 'users-head' }, `רק בטלפון הזה (${l.length})`), h('p', {}, 'רשומים כאן לשעות ושכר, אבל אין להם קוד והם לא בסידור. אם מישהו מהם כבר בשרת בשם אחר, חבר אותו ב"העברת שעות לשרת".'),
    ...l.map((w) => h('div', { class: 'row user' }, h('div', { class: 'top' }, nameLink(w.name, () => openLocal(w.id, today().slice(0, 7)), 'strong-name'), h('small', {}, `${money(Math.round(w.rate * 100))} לשעה`)),
      menuRow('להוסיף לשרת', 'יופיע בסידור ותוכל ליצור לו קוד. השעות נשארות', () => openAdd(w), 'more'), menuRow('עריכה', 'שם, שכר, או להוריד מהרשימה', () => openWorker(w))))] : []);
  /* Above the list of the dev: who to look at first, because the list itself is by rank. */
  const notes = () => {
    if (d.role !== 'dev') return [];
    if (!watch?.people) return [h('section', { class: 'card glass alert' }, h('p', {}, watch?.error === 'old' ? 'הגרסאות והאזהרות יופיעו כאן אחרי עדכון השרת.' : 'לא הצלחתי לקבל את הגרסאות והאזהרות. סגור ופתח שוב.'))];
    const hot = d.people.filter((p) => about(p)?.knocks.some((k) => k.fresh)), late = d.people.filter((p) => live && about(p)?.app && about(p).app < live).length;
    return [hot.length ? h('div', { class: 'warn' }, h('b', {}, 'ניסיון כניסה ממכשיר אחר'), h('p', {}, 'לחץ על השם כדי לראות:'), h('div', { class: 'chips' }, hot.map((p) => h('button', { onclick: () => list.querySelector(`[data-id="${p.id}"]`)?.scrollIntoView({ block: 'start' }) }, p.name)))) : '',
      h('p', {}, live ? `הגרסה שיצאה לכולם: ${live}. ${late ? late === 1 ? 'משתמש אחד בגרסה ישנה, מסומן בכתום.' : `${late} משתמשים בגרסה ישנה, מסומנים בכתום.` : 'אף אחד לא בגרסה ישנה.'}` : 'לא הצלחתי לבדוק מה הגרסה של כולם, אז מי שבגרסה ישנה לא מסומן.')];
  };
  const fill = () => list.replaceChildren(...notes(), h('section', { class: 'card glass' }, Object.keys(RANKS_NAME).map((k) => line(RANKS_NAME[k], '', String(d.count[k]))), h('div', { class: 'line total' }, h('span', {}, 'בסך הכול'), h('small', {}), h('b', {}, String(d.count.all)))),
    ...Object.keys(RANKS_NAME).flatMap((k) => { const l = d.people.filter((p) => p.role === k); return [h('h2', { class: 'users-head' }, `${RANKS_NAME[k]} (${d.count[k]})`), ...(l.length ? l.map(one) : [h('p', {}, 'אין.')])]; }), ...loose(alone()));
  const now = T.data?.dev ? onlineCard(() => win.el.isConnected) : null;
  const win = sheet('כל המשתמשים', h('div', {}, h('p', {}, 'כל קוד עובד במכשיר אחד בכל רגע.'), h('button', { class: 'btn', onclick: () => openAdd() }, '+ הוסף עובד'), list, now?.el, h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
  T.users = true; win.el.addEventListener('close', () => { T.users = false; });
  win.layer.shown = load; list.append(h('p', {}, 'טוען...')); load(); now?.look();
}
/* ---------- groups and their leaders ---------- */
const seesText = (g) => { const l = [g.shifts && 'משמרות', g.hours && 'שעות', g.wages && 'שכר'].filter(Boolean); return l.length ? `רואה: ${l.join(', ')}` : 'רואה רק את השמות'; };
const toggle = (text, sub, on, press) => { const b = h('button', { class: 'item', role: 'switch', 'aria-checked': String(on), onclick: () => press() }, h('span', {}, text, h('small', {}, sub)), h('i', { class: 'switch' })); return b; };
function openGroups() {
  const list = h('div', {}), nameOf = (id) => { const p = T.data.people.find((x) => x.id === id); return p && nameLink(nameTag(p), pageOf(p)); };
  const fill = () => {
    if (!T.data?.groups) { win.close(); return; }
    list.replaceChildren(...(T.data.groups.length ? T.data.groups.map((g) => h('div', { class: 'shift' }, h('b', {}, g.name), h('div', { class: 'names' }, h('small', {}, g.leader ? 'ראש צוות:' : 'אין ראש צוות'), g.leader ? nameOf(g.leader) : null),
      h('div', { class: 'names' }, h('small', {}, g.members.length ? 'עובדים:' : 'עוד אין עובדים בקבוצה'), g.members.map(nameOf)), h('button', { class: 'btn', onclick: () => editGroup(g, fill) }, 'עריכת הקבוצה', why1(seesText(g))))) : [h('p', {}, 'עוד אין קבוצות.')]));
  };
  const win = sheet('קבוצות וראשי צוות', h('div', {}, h('p', {}, 'ראש צוות רואה רק את העובדים שבקבוצה שלו, ורק את מה שתסמן.'), h('button', { class: 'btn primary', onclick: () => editGroup(null, fill) }, '+ קבוצה חדשה', why1('בוחרים ראש צוות, עובדים ומה הוא רואה')), list, h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
  fill();
}
function editGroup(g, done) {
  const name = h('input', { type: 'text', id: 'g-name', maxlength: '40', autocomplete: 'off', placeholder: 'למשל: צוות בוקר' }), error = h('p', { class: 'error', role: 'alert' }), body = h('div', {});
  name.value = g?.name || '';
  let leader = g?.leader || ''; const inside = new Set(g?.members || []), see = { shifts: g ? g.shifts : true, hours: g?.hours || false, wages: g?.wages || false };
  const fill = () => {
    const can = T.data.people.filter((p) => !isTop(p.role)), pick = h('select', { id: 'g-leader', onchange: () => { leader = pick.value; inside.delete(leader); fill(); } }, h('option', { value: '' }, 'עוד לא בחרתי'), can.map((p) => h('option', { value: p.id }, nameTag(p)))); pick.value = leader;
    const who = leader ? can.find((p) => p.id === leader)?.name : 'ראש הצוות', free = can.filter((p) => p.id !== leader && p.role === 'worker');
    const press = (k) => () => { see[k] = !see[k]; if (k === 'wages' && see.wages) see.hours = true; if (k === 'hours' && !see.hours) see.wages = false; fill(); };
    body.replaceChildren(h('label', { for: 'g-leader' }, 'מי ראש הצוות'), pick,
      h('div', { class: 'label' }, `מי בקבוצה (${inside.size})`), free.length ? h('div', { class: 'chips' }, free.map((p) => h('button', { 'aria-pressed': String(inside.has(p.id)), onclick: () => { if (!inside.delete(p.id)) inside.add(p.id); fill(); } }, nameTag(p)))) : h('p', {}, 'אין עובדים לבחור. הוסף אותם קודם ב"הוסף עובד".'),
      h('div', { class: 'label' }, `מה ${who} רואה על הקבוצה`), h('section', { class: 'card glass' }, toggle('משמרות', 'מי עובד ומתי', see.shifts, press('shifts')), toggle('שעות', 'כמה שעות כל אחד עבד', see.hours, press('hours')), toggle('שכר', 'כמה כל אחד מרוויח, כולל טיפים', see.wages, press('wages'))),
      h('p', {}, 'ראש צוות רק רואה. הוא לא יכול לשנות כלום אצל אחרים. ראש צוות לא יכול להיות עובד בקבוצה אחרת.'));
  };
  const store = async (e) => {
    const b = e.currentTarget; if (!name.value.trim()) { error.textContent = 'כתוב שם לקבוצה.'; return; }
    b.disabled = true; const r = await call('group_save', { p_token: teamToken(), p_id: g?.id || null, p_name: name.value, p_leader: leader || null, p_members: [...inside], p_shifts: see.shifts, p_hours: see.hours, p_wages: see.wages }); b.disabled = false;
    if (r.error) { error.textContent = why(r.error); return; }
    win.close(); toast('הקבוצה נשמרה'); await loadTeam(); done();
  };
  const win = sheet(g ? 'עריכת קבוצה' : 'קבוצה חדשה', h('div', {}, h('label', { for: 'g-name' }, 'שם הקבוצה'), name, body, error, h('button', { class: 'btn primary', onclick: store }, 'שמירה'),
    g ? h('button', { class: 'btn danger', onclick: async () => { if (await ask('למחוק את הקבוצה?', 'העובדים, השעות והמשמרות נשארים. ראש הצוות יחזור להיות עובד רגיל, אם אין לו קבוצה אחרת.', 'כן, למחוק', true) && await act('group_remove', { p_id: g.id }, 'הקבוצה נמחקה')) { win.close(); done(); } } }, 'מחיקת הקבוצה') : null,
    h('button', { class: 'btn plain', onclick: () => win.close() }, 'ביטול')));
  fill();
}

/* ---------- the entrance of the dev, and of the manager ---------- */
const NEED_SERVER = 23; /* the version of setup.sql that this app needs */
const HISTORY = ['26: עובד מוסיף משמרת לבד, גם מתאריך שעבר, עצירה של משמרת כפולה, ואותו דף עובד מכל מקום', '25: דף עובד מכל שם, צ\'אט בתוך הודעה על תקלה, והתראות לטלפון', '24: שכר וטיפ בכל יום בסידור, סיכום לפי שבוע או חודש, וגרסה חדשה קודם למתכנת, אחר כך למנהל ורק אז לכולם', '23: הודעות של משתמש הבדיקה מגיעות רק למתכנת, עם הסימון בדיקה', '22: דף לכל עובד, תיקון שם ומשמרת, ואיחוד של שמות כפולים', '21: סיכום עובדים, טבלה אחת לכל חודש', '20: צור קוד והחלף קוד לכל עובד, המשמרות של כל עובד ברשימה, ותיקונים למשמרות של דצמבר', '19: הודעות שטופלו עוברות לרשימה נפרדת, וקוד ניסיון למתכנת', '18: הגרסה של כל משתמש, ואזהרה על ניסיון כניסה ממכשיר אחר', '17: סידור נקי לפי ימים, מקומות עבודה משותפים, הודעות על תקלות וחזרה זמנית לגרסה קודמת', '16: תפריטים, צבע אחד, מי מחובר עכשיו והודעת גרסה חדשה', '15: כל הניהול במקום אחד, ודרך אחת להוסיף עובד', '14: גרסה חדשה יוצאת קודם רק למתכנת', '13: כל המשתמשים, מכשיר אחד לכל קוד, ועצירת האפליקציה', '12: התנתקות מהחשבון בהגדרות', '11: חץ חזרה קבוע בכל מסך וחלון', '10: עולם בדיקה רק למתכנת, וכפתור יציאה', '9: חיבור לשרת האמיתי', '8: ארבע דרגות, קבוצות וראשי צוות', '7: שעות ושכר בשרת', '6: מצב בדיקה', '5: סידור עבודה משותף', '4: מדריך התקנה', '3: שמירה כפולה של הנתונים', '2: מסך בית וסיסמה', '1: משמרות, שכר וטיפים'];
/* What everyone has, what waits for the dev, and the way between them. */
function openVersions() {
  const box = h('div', {}); let live = null, next = null, failed = false;
  const fill = () => {
    const d = T.data?.dev; if (!d) { win.close(); return; }
    const a = d.allow, waits = next > live, to = async (v, done) => { if (await act('allow', { p_who: 'manager', p_version: v }, done)) fill(); }, text = (v) => (failed ? 'לא נבדק' : v === null ? 'בודק...' : String(v || 'אין'));
    box.replaceChildren(h('section', { class: 'card glass' }, h('h2', {}, `אצלך עכשיו: גרסה ${VERSION}`), h('p', {}, NEXT ? a?.manager >= VERSION ? 'זו הגרסה החדשה. גם המנהל יכול לפתוח אותה.' : 'זו הגרסה החדשה. רק אתה רואה אותה.' : 'זו הגרסה הרגילה, כמו אצל כולם.'),
      line('אצל כולם', '', text(live)), line('חדשה, מחכה לבדיקה', '', text(waits || next === null ? next : 0)),
      DEMO ? null : NEXT ? h('button', { class: 'btn primary', onclick: () => goRegular('חזרת לגרסה הרגילה.') }, 'חזרה לגרסה הרגילה') : waits ? h('button', { class: 'btn primary', onclick: () => goNext(next) }, `מעבר לגרסה ${next}`) : null,
      h('p', {}, 'המעבר לא מוחק כלום. המשמרות, העובדים והקודים הם אותם דברים בשתי הגרסאות, אז מה שתשנה בגרסה החדשה ישתנה באמת.')),
    a ? h('section', { class: 'card glass' }, h('h2', {}, 'מה מותר לכל אחד'), line('מתכנת', '', 'כל גרסה'), line('מנהל', '', `עד גרסה ${a.manager}`), line('ראשי צוות ועובדים', '', `עד גרסה ${a.all}`),
      h('p', {}, 'השרת לא נותן נתונים לטלפון עם גרסה חדשה יותר ממה שמותר לו.'),
      waits && a.manager < next ? h('button', { class: 'btn', onclick: async () => { if (await ask(`לתת למנהל את גרסה ${next}?`, 'הוא יראה למעלה כפתור למעבר אליה, ויבדוק לפני כולם. ראשי הצוות והעובדים יישארו בגרסה הרגילה.', 'כן, לתת למנהל')) to(next, `המנהל יכול לפתוח את גרסה ${next}`); } }, `לתת גם למנהל את גרסה ${next}`, why1('העובדים לא יקבלו אותה')) : null,
      a.manager > a.all ? h('button', { class: 'btn', onclick: async () => { if (await ask('להחזיר את המנהל לגרסה הרגילה?', 'שום דבר לא נמחק. הוא יעבור לבד לגרסה שיש לכולם.', 'כן, להחזיר')) to(a.all, 'המנהל חוזר לגרסה הרגילה'); } }, 'להחזיר את המנהל לגרסה הרגילה') : null) : '',
    NEXT ? h('section', { class: 'card glass' }, h('h2', {}, 'סיימת לבדוק?'), h('p', {}, 'כתוב ל-Claude שבדקת. הוא ישאל אם להוציא לכולם, לתקן משהו קודם, או לתת קודם רק למנהל.')) : '',
    h('section', { class: 'card glass' }, h('h2', {}, 'מי באיזו גרסה'), d.phones.map((p) => line(nameLink(p.role && p.name !== RANK[p.role] ? `${p.name}, ${RANK[p.role]}` : p.name, pageOfName(p.name)), p.label, p.app ? `גרסה ${p.app}` : 'לא ידוע')), line('השרת', d.server < NEED_SERVER ? 'כדאי להריץ שוב את setup.sql' : '', String(d.server))),
    h('section', { class: 'card glass' }, h('details', {}, h('summary', {}, 'מה היה בכל גרסה'), HISTORY.map((t) => h('p', {}, t)))));
  };
  const win = sheet('גרסאות', h('div', {}, box, h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
  fill();
  Promise.all([versionAt(''), versionAt('next/')]).then((v) => { [live, next] = v; }, () => { failed = true; }).then(() => { if (win.el.isConnected) fill(); });
}
/* The entrance of the dev, and the smaller one of the manager. What matters is big and on top, and the rest is in small rows. */
function openManage() {
  const box = h('div', {}), part = (name, ...rest) => h('section', { class: 'part' }, h('h2', {}, name), ...rest);
  const fill = () => {
    if (!isBoss()) { win.close(); return; }
    const d = T.data.dev, boss = T.data.people.find((p) => p.role === 'manager');
    const messages = wideTile(d && T.news ? `הודעות מהמשתמשים (${T.news} חדשות)` : 'הודעות מהמשתמשים', d ? 'מי כתב, מה התקלה, צ\'אט ושגיאות' : 'מי כתב, מה התקלה, ומה מצב הטיפול בה', 'bell', openReports, d && T.news ? 'main' : '');
    box.replaceChildren(
      d ? part('משתמשים', h('div', { class: 'tiles menu-tiles' }, wideTile('כל המשתמשים', knocked() ? 'מישהו ניסה להיכנס ממכשיר אחר' : 'מי באיזו גרסה, ומי ניסה להיכנס ממכשיר אחר', 'team', openUsers, knocked() ? 'knock' : ''))) : '',
      d && !DEMO ? part('לראות מה אחרים רואים', h('div', { class: 'tiles menu-tiles' }, wideTile('קוד ניסיון', 'ליומית שנייה: בתור עובד, ראש צוות או מנהל', 'phone', openTrial))) : '',
      part('יש תקלה?', h('div', { class: 'tiles menu-tiles' }, messages, d ? wideTile(d.stopped ? 'האפליקציה סגורה עכשיו' : 'סגירת האפליקציה', d.stopped ? 'לפתוח לכולם, או לשנות לאיזו גרסה חוזרים' : 'לתקלה גדולה. אפשר לתת לעובדים גרסה קודמת', 'phone', openClose, d.stopped ? 'main' : 'stop') : null)),
      d ? part('גרסאות', h('section', { class: 'card glass' }, menuRow('מעבר בין גרסאות', `אצלך גרסה ${VERSION}${NEXT ? ', החדשה' : ''}. לעבור לחדשה או לחזור`, openVersions))) : '',
      part('עוד', h('section', { class: 'card glass small-rows' },
        d ? menuRow('מי מחובר עכשיו', 'למי יומית פתוחה ברגע זה', openOnline) : null,
        menuRow('בדיקה שהשכר מוסתר', 'מוודא שאף עובד לא רואה שכר של אחרים', openCheck),
        d && !DEMO ? menuRow('משחק ניסיון', 'עובדים ומשמרות מומצאים. לא נוגע באמיתיים', enterDemo) : null,
        menuRow('החזרת סידור ישן', 'לחזור לסידור של תאריך קודם', openRestore),
        d ? menuRow('החלפת מנהל', boss ? `המנהל עכשיו: ${boss.name}` : 'אין עכשיו מנהל', openBoss) : null,
        d ? menuRow('מתי היה הגיבוי האחרון', 'השרת שומר עותק לבד, כל יום', openServer) : null)));
  };
  const win = sheet(T.data.dev ? 'כניסת המתכנת' : 'ניהול', h('div', {}, box, h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
  win.layer.shown = fill; fill();
}
/* The test user, for a second icon of יומית. The server keeps it apart from the people, shows it what the chosen rank sees, and refuses every change. */
function openTrial() {
  const box = h('div', {}), link = `${baseLink()}try/`; let d = null, role = 'worker', group = '', busy = false;
  const groups = () => T.data?.groups || [];
  const load = async () => {
    const r = await call('trial', { p_token: teamToken() }); if (!win.el.isConnected) return;
    if (r.error) { box.replaceChildren(h('p', { class: 'error' }, why(r.error)), h('button', { class: 'btn', onclick: load }, 'לנסות שוב')); return; }
    take(r); fill();
  };
  const take = (r) => { d = r; if (r.role) role = r.role; group = groups().some((g) => g.id === r.group) ? r.group : group || groups()[0]?.id || ''; };
  const send = async (what, done) => {
    if (busy) return; busy = true;
    const r = await call('trial', { p_token: teamToken(), p_do: what, ...(what === 'code' || what === 'role' ? { p_role: role, p_group: role === 'leader' ? group || null : null } : {}) }); busy = false;
    if (!win.el.isConnected) return;
    if (r.error) { toast(why(r.error)); if (d.role) role = d.role; fill(); return; }
    take(r); fill(); if (done) toast(done); if (r.code) showTrial(r.code, link);
  };
  /* With a code, a press changes the rank at once. Without one, it only chooses for the code that will be made. */
  const choose = (k, g = group) => { if (busy) return; role = k; group = g; fill(); if (d.on && (k !== 'leader' || group)) send('role', `עכשיו: ${RANK[k]}. היומית השנייה תתעדכן תוך חצי דקה`); };
  const fill = () => {
    const pick = h('select', { id: 'tr-group', onchange: () => choose('leader', pick.value) }, groups().map((g) => h('option', { value: g.id }, g.name))); pick.value = group;
    box.replaceChildren(h('section', { class: 'card glass' }, h('h2', {}, 'מה לראות'), h('div', { class: 'chips' }, ['worker', 'leader', 'manager'].map((k) => h('button', { 'aria-pressed': String(role === k), onclick: () => choose(k) }, RANK[k]))),
      role !== 'leader' ? null : groups().length ? h('div', {}, h('label', { for: 'tr-group' }, 'הקבוצה שראש הצוות רואה'), pick) : h('p', {}, 'עוד אין קבוצות, אז אין מה לראות בתור ראש צוות. יוצרים קבוצה ב"עובדים".')),
      h('section', { class: 'card glass' }, h('h2', {}, d.on ? 'יש קוד פעיל' : 'אין עכשיו קוד'), d.on ? h('p', {}, d.phone ? `מחובר ב: ${d.phone}` : 'עוד לא נכנסו איתו.') : null,
        d.on ? menuRow('קוד חדש', 'אם שכחת את הקוד. הישן יפסיק לעבוד', async () => { if (await ask('ליצור קוד ניסיון חדש?', 'הקוד הישן יפסיק לעבוד, והיומית השנייה תתנתק.', 'כן, ליצור')) send('code'); })
          : h('button', { class: 'btn primary', disabled: role === 'leader' && !group, onclick: () => send('code') }, 'יצירת קוד ניסיון', why1('מוצג פעם אחת בלבד')),
        d.on ? menuRow('שחרור מכשיר', d.phone ? 'כדי להיכנס עם אותו קוד ממקום אחר' : 'אין מכשיר מחובר', () => send('release', 'המכשיר שוחרר'), '', !d.phone) : null,
        d.on ? menuRow('ביטול הקוד', 'היומית השנייה תתנתק. שום דבר אחר לא משתנה', async () => { if (await ask('לבטל את קוד הניסיון?', 'היומית השנייה תתנתק. אפשר ליצור קוד חדש מתי שרוצים.', 'כן, לבטל', true)) send('off', 'הקוד בוטל'); }, 'danger') : null),
      h('section', { class: 'card glass' }, h('h2', {}, 'איך מוסיפים את היומית השנייה'), h('p', {}, 'פותחים את הקישור הזה בספארי, לוחצים על שיתוף ואז "הוסף למסך הבית". נכנסים מהאייקון החדש עם קוד הניסיון.'), h('button', { class: 'btn', onclick: () => copyText(link, 'הקישור הועתק') }, 'העתקת הקישור')),
      h('p', {}, 'משתמש הניסיון לא מופיע אצל אף אחד, ולא יכול לשנות כלום. בתור מנהל רואים בו את השכר של כולם ואת קודי העובדים, אז אל תעביר את הקוד לאף אחד.'));
  };
  const win = sheet('קוד ניסיון', h('div', {}, box, h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
  box.append(h('p', {}, 'טוען...')); load();
}
/* Shown once. The server keeps it only locked, and the phone does not keep it at all. */
function showTrial(code, link) {
  const win = sheet('קוד הניסיון שלך', h('div', {}, h('div', { class: 'check' }, h('p', { class: 'code', dir: 'ltr' }, niceCode(code)), h('p', {}, 'כתוב אותו אצלך עכשיו. אחרי שתסגור אי אפשר לראות אותו שוב, רק ליצור חדש. את השם במסך הכניסה לא חייבים למלא.')),
    h('button', { class: 'btn primary', onclick: () => copyText(niceCode(code), 'הקוד הועתק') }, 'העתקת הקוד'), h('button', { class: 'btn', onclick: () => copyText(link, 'הקישור הועתק') }, 'העתקת הקישור ליומית השנייה'), h('button', { class: 'btn plain', onclick: () => win.close() }, 'כתבתי, אפשר לסגור')));
}
function openPeopleMenu() {
  const box = h('div', {});
  const fill = () => {
    if (!isBoss()) { win.close(); return; }
    box.replaceChildren(h('div', { class: 'tiles menu-tiles' }, wideTile('הוסף עובד', 'כותבים שם ושכר. קוד יוצרים אחר כך, בלחיצה על העובד', 'plus', () => openAdd(), 'main'),
      wideTile('כל המשתמשים', T.data.dev ? 'דרגה, גרסה, שכר, קוד ושחרור מכשיר' : 'שם, שכר, קוד, שחרור מכשיר ומחיקה', 'team', openUsers, knocked() ? 'knock' : ''), wideTile('קבוצות וראשי צוות', 'מי מוביל את מי, ומה הוא רואה', 'more', openGroups)));
  };
  const win = sheet('עובדים', h('div', {}, box, h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
  win.layer.shown = fill; fill();
}
function openOnline() {
  const now = onlineCard(() => win.el.isConnected), win = sheet('מי מחובר עכשיו', h('div', {}, now.el, h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
  now.look();
}
function openBoss() {
  const boss = T.data.people.find((p) => p.role === 'manager'), can = T.data.people.filter((p) => !isTop(p.role)), pick = h('select', { id: 'd-boss' }, h('option', { value: '' }, 'לבחור מנהל אחר...'), can.map((p) => h('option', { value: p.id }, nameTag(p))));
  const appoint = () => {
    const p = can.find((x) => x.id === pick.value); if (!p) { toast('בחר קודם מי יהיה המנהל.'); return; }
    chooseCode(`למנות את ${p.name} למנהל?`, `${p.name} יראה את השעות והשכר של כולם, מיד.${boss ? ` ${boss.name} יהפוך לעובד רגיל, ויראה רק את שלו.` : ''} בחר לו קוד מנהל, ותגיד לו אותו בעצמך.`, true, 'כן, למנות', async (code) => {
      const r = await call('manager_set', { p_token: teamToken(), p_person: p.id, p_code: code }); if (r.error) return r.error;
      toast('המנהל הוחלף'); await loadTeam(); win.close(); return '';
    });
  };
  const win = sheet('החלפת מנהל', h('div', {}, h('p', {}, boss ? `המנהל עכשיו: ${boss.name}. רק אתה יכול להחליף אותו.` : 'אין עכשיו מנהל.'), h('label', { for: 'd-boss' }, 'המנהל החדש'), pick,
    h('button', { class: 'btn primary', onclick: appoint }, 'למנות למנהל'), h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
}
function openServer() {
  const d = T.data.dev, when = (t) => (t ? `${dayName(t.slice(0, 10))}, ${t.slice(11, 16)}` : 'עוד לא');
  const win = sheet('הגיבוי האחרון', h('div', {}, h('section', { class: 'card glass' }, line('גיבוי אחרון', '', when(d.backup)), line('ביקור אחרון נגד הירדמות', '', when(d.visit)), line('גרסת השרת', '', String(d.server))),
    h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
}
async function openRestore() {
  const r = await act('backups', {});
  if (!r) return;
  const now = T.data.now.slice(0, 10);
  const win = sheet('החזרת סידור ישן', h('div', {}, h('p', {}, 'השרת שומר לבד עותק של הסידור מכל יום, 30 ימים אחורה. לחץ על תאריך כדי לחזור אליו.'),
    r.list.map((b) => item(b.kind === 'before' ? `לפני השחזור של ${dayName(b.day)}` : b.day === now ? 'היום' : dayName(b.day), `${b.shifts} משמרות, ${b.picks} שיבוצים, נשמר ב-${b.time}`, async () => {
      if (!await ask('להחזיר את הסידור הזה?', `כל השבועות יחזרו למה שהיה ב${dayName(b.day)}, ${b.time}. מה שיש עכשיו נשמר בצד, ואפשר לחזור אליו.`, 'כן, להחזיר')) return;
      if (await act('restore', { p_backup: b.id }, 'הסידור שוחזר')) win.close();
    })), h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
}
