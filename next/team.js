'use strict';
/* סידור עבודה: the part that everyone shares, with names only. Hours, wages and tips are in pay.js.
   What a person may do is decided by the server, not here. The key below only says which project to talk to, and is meant to be public. */
const SERVER = { url: 'https://feadbiuajeifwhdapeom.supabase.co', key: 'sb_publishable_KRYpq2sa56AjC1BCddj_GQ_1zf6GswV' };
const KEY_TEAM = 'yomit.team', KEY_NEWTOKEN = 'yomit.teamtoken', KEY_TEAMLAST = 'yomit.teamlast', KEY_TEAMLINK = 'yomit.teamlink', KEY_MODE = 'yomit.mode', KEY_TEAMOUT = 'yomit.teamout', KEY_HALT = 'yomit.halt';
const teamOn = () => DEMO || !!(SERVER.url && SERVER.key);
const T = { data: null, week: null, note: '', offline: '', turn: 0, busy: false, anyway: false, halted: false };
let teamShell = false, leaveShell = null;

const WHY = {
  wrong: 'השם או הקוד לא נכונים. כתוב אותם בדיוק כמו בהודעה שקיבלת.', slow: 'יותר מדי ניסיונות. נסה שוב בעוד רבע שעה.', again: 'משהו השתבש. נסה שוב.',
  full: 'המשמרת כבר מלאה. מישהו הספיק לפניך.', closed: 'הסידור סגור לשינויים. דבר עם המנהל.', past: 'המשמרת כבר התחילה.', overlap: 'יש כבר משמרת אחרת באותן שעות.',
  gone: 'זה כבר לא קיים. הסידור התעדכן.', notmine: 'זו לא משמרת שלך.', manager: 'רק המנהל יכול לעשות את זה.', many: 'כבר רשומים יותר אנשים. הסר קודם מישהו.',
  notempty: 'בשבוע הזה כבר יש משמרות.', empty: 'בשבוע הקודם אין משמרות להעתיק.', name: 'כבר יש עובד עם השם הזה. הוסף שם משפחה.', toomuch: 'זה יותר מהטיפ שהיה.', bad: 'חסר משהו או שמשהו לא נכון. בדוק ונסה שוב.', net: 'אין חיבור לסידור. בדוק את האינטרנט ונסה שוב.',
};
Object.assign(WHY, {
  busy: 'המשתמש הזה כבר מחובר במכשיר אחר. צריך להתנתק שם קודם. המכשיר אבד? המנהל או המתכנת יכולים לשחרר אותו.', stopped: 'האפליקציה בתחזוקה קצרה, נחזור בקרוב', old: 'השרת עוד לא עודכן. המתכנת צריך להריץ שם את setup.sql.',
  weak: 'הקוד חלש מדי. צריך לפחות 10 סימנים, גם אותיות באנגלית וגם מספרים, ולא אותו סימן שוב ושוב.', short: 'הקוד קצר מדי. צריך לפחות 6 אותיות באנגלית או מספרים.', taken: 'הקוד הזה כבר תפוס. בחר קוד אחר.',
});
Object.assign(WHY, { rank: 'אי אפשר לעשות את זה למי שבדרגה הזאת.', dev: 'רק המתכנת יכול למנות או להחליף מנהל.' });
/* The ranks, from the highest. What each one may do is decided in server/setup.sql, and these are only the names. */
const RANK = { dev: 'מתכנת', manager: 'מנהל', leader: 'ראש צוות', worker: 'עובד' }, isTop = (role) => role === 'dev' || role === 'manager';
const why = (e) => WHY[e] || WHY.again;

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

async function loadTeam(week = T.week) {
  const token = teamToken(), turn = ++T.turn;
  if (!token) return;
  const r = await call('state', { p_token: token, p_week: week, p_app: VERSION });
  if (turn !== T.turn || token !== teamToken()) return; /* a newer question was asked meanwhile */
  if (r.error === 'stopped') { if (DEMO) { T.data = null; T.halted = true; redrawTeam(); } return; }
  if (NEXT && (r.error === 'out' || (r.status === 'ok' && r.me.role !== 'dev'))) goRegular();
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
    T.offline = last?.at ? `אין חיבור. מוצג הסידור מ${dayName(isoOf(new Date(last.at)))}, ${pad(new Date(last.at).getHours())}:${pad(new Date(last.at).getMinutes())}.` : why('net');
  } else {
    const same = !back && !T.offline && JSON.stringify(T.data) === JSON.stringify(r);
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

/* ---------- a new version is first only for the dev ---------- */
/* The regular version is in the main folder, and the one that waits for an approval is in next/. Both read and write the same data on the phone
   and talk to the same server, so moving between them moves and deletes nothing. Who is the dev is said by the server. */
const NEXT = /\/next\/(index\.html)?$/.test(location.pathname), ROOT = location.pathname.replace(/(next\/)?(index\.html)?$/, '');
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
  if (!T.data?.dev || DEMO) return;
  /* One more copy of the hours, which nothing deletes. */
  if (!isEmpty(state) && known) await copies('readwrite', (s) => s.put({ saved: Date.now(), shifts: state.shifts.length, text: known }, 'before-next')).catch(() => {});
  write(KEY_NEXTTRY, null); if (!write(KEY_NEXT, '1')) { toast('לא הצלחתי לשמור בטלפון.'); return; }
  moveTo('next/', `עברת לגרסה ${version}. רק אתה רואה אותה.`);
}
const versionAt = async (folder) => { const r = await fetch(`${ROOT}${folder}sw.js?now=${Date.now()}`, { cache: 'no-store' }); return r.ok ? Number((await r.text()).match(/yomit-(\d+)/)?.[1]) || 0 : 0; };
const lastRole = () => { try { return teamToken() ? JSON.parse(read(KEY_TEAMLAST)).data.me.role : null; } catch { return null; } };
/* Runs before anything is shown. True: this page is on its way to the other version. */
async function otherVersion() {
  let note = null; try { note = sessionStorage.getItem(KEY_NEXTNOTE); sessionStorage.removeItem(KEY_NEXTNOTE); } catch { /* no note */ }
  if (note) setTimeout(() => toast(note), 900);
  if (!NEXT) {
    if (read(KEY_NEXT) !== '1' || location.hash) return false;
    const tries = Number(read(KEY_NEXTTRY)) || 0;
    if (lastRole() !== 'dev' || tries >= 2) { write(KEY_NEXT, null); write(KEY_NEXTTRY, null); if (tries >= 2) setTimeout(() => toast('הגרסה החדשה לא נפתחה, אז חזרת לגרסה הרגילה.'), 900); return false; }
    if (navigator.onLine === false && !(await caches.keys().catch(() => [])).some((k) => k.startsWith('yomitnext-'))) return false;
    write(KEY_NEXTTRY, String(tries + 1)); location.replace(`${ROOT}next/`); return true;
  }
  const only = 'הגרסה החדשה פתוחה רק למתכנת.', asked = demoAllowed();
  const may = lastRole() === 'dev' ? 'yes' : await asked;
  if (may !== 'yes') { goRegular(only); return true; }
  write(KEY_NEXT, '1');
  asked.then((x) => { if (x === 'no') goRegular(only); });
  setTimeout(() => write(KEY_NEXTTRY, null), 3000);
  /* It was given to everyone: nothing is left to wait for here. */
  versionAt('').then((live) => { if (live >= VERSION) goRegular(`גרסה ${live} יצאה לכולם.`); }, () => {});
  document.documentElement.classList.add('demo');
  document.body.prepend(h('div', { id: 'strip', class: 'next', role: 'note' }, h('b', {}, `גרסה ${VERSION}, רק אצלך`), h('button', { onclick: () => goRegular('חזרת לגרסה הרגילה.') }, 'חזרה לרגילה')));
  return false;
}

/* ---------- the app is stopped ---------- */
/* The server is what stops: from that moment it answers only the dev. Here every open app asks it every two seconds, so the screen changes too. */
const H = { on: false, el: null, layer: null, next: 0, busy: false };
async function askStatus() {
  if (DEMO || !teamOn() || H.busy || document.hidden || Date.now() < H.next) return;
  H.busy = true;
  try {
    const token = teamToken(), r = await call('status', { p_token: token });
    if (r.error) { H.next = Date.now() + (r.error === 'old' ? 60000 : 4000); return; }
    if (token !== teamToken()) return;
    halt(r.stopped && !r.open);
    if (token && !r.in && !H.on) loadTeam(); /* the phone was released, or there is a new code */
    if (read(KEY_TEAMOUT)) flushOut();
  } finally { H.busy = false; }
}
setInterval(askStatus, 2000);
for (const [who, what] of [[document, 'visibilitychange'], [window, 'online']]) who.addEventListener(what, () => { H.next = 0; askStatus(); });
/* Covers everything, also windows that are open, and nothing under it is lost. */
function halt(on) {
  if (DEMO || on === H.on) return;
  H.on = on; write(KEY_HALT, on ? '1' : null);
  if (!on) { const { el, layer } = H; H.el = H.layer = null; el.remove(); dropLayer(layer); if (showing()) { if (teamToken()) loadTeam(); else draw(true); } return; }
  /* Five presses on the picture let the dev in, for the day when the phone of the dev is lost and the app is stopped. */
  let n = 0; const box = h('div', { class: 'lock-box' }, h('img', { src: 'icon-192.png', alt: '', width: '92', height: '92', onclick: () => { if (++n === 5) box.append(haltForm()); } }), h('h1', { tabindex: '-1', autofocus: true }, why('stopped')));
  H.el = h('dialog', { id: 'halt', closedby: 'none' }, box); H.layer = { back: () => {} };
  H.el.addEventListener('cancel', (e) => e.preventDefault());
  H.el.addEventListener('close', () => { if (H.on && H.el && !H.el.open) H.el.showModal(); });
  document.body.append(H.el); H.el.showModal(); layers.push(H.layer); sync();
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
async function openDevAgain() { await loadTeam(); if (T.data?.dev) { openManage(); openAppMenu(); } hold = false; sync(); }
const openTeam = () => { go('sidur'); loadTeam(); };

/* ---------- the screen ---------- */
function sidurScreen() {
  if (DEMO && B.gone) return demoGone();
  if (T.halted) return [demoPanel(), h('section', { class: 'empty glass' }, h('h2', {}, why('stopped')))];
  const banner = teamShell && !DEMO ? installBanner() : null, dev = myRole() === 'dev';
  const body = !teamToken() ? loginCard() : !T.data ? [h('section', { class: 'empty glass' }, h('h2', {}, T.offline || 'טוען את הסידור...'), T.offline ? h('button', { class: 'btn', onclick: () => loadTeam() }, 'לנסות שוב') : null)]
    : T.data.status === 'waiting' ? waitingCard() : weekCards();
  return [DEMO ? demoPanel() : null, ...body, banner,
    teamShell && !DEMO && !teamToken() && !banner ? wideTile('איך להתקין', 'להוסיף את יומית למסך הבית', 'more', openGuide) : null,
    teamShell && !DEMO && (!T.data?.me || isBoss()) ? wideTile('רישום שעות ושכר', 'למנהל: לרשום מי עבד וכמה. נפתח עם סיסמה', 'sum', () => leaveShell()) : null,
    teamToken() ? wideTile('הגדרות', teamShell ? 'התקנה במסך הבית, והתנתקות מהחשבון' : 'גיבוי, סיסמה, התקנה והתנתקות', 'more', () => go('more')) : null,
    /* Everything about the workers and the app is in one place, and this is the only way to it. */
    teamToken() && isBoss() ? wideTile(dev ? 'כניסת המתכנת' : 'ניהול', dev ? 'עובדים, מקומות, גרסאות, בדיקה ועצירה' : 'עובדים, מקומות, קבוצות ושחזור סידור', 'team', () => (T.offline ? toast(why('net')) : openManage()), 'users-tile') : null];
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
    } }, h('label', { for: 't-name' }, 'השם שלך (למנהל ולמתכנת לא חובה)'), name, h('label', { for: 't-code' }, 'הקוד האישי'), code, error, ok))];
}
async function enterTeam(name, code, quiet) {
  await flushOut();
  const label = `${apple ? 'אייפון' : phone === 'android' ? 'אנדרואיד' : 'מחשב'}${standalone() ? '' : ', בדפדפן'}`;
  for (let i = 0; i < 2; i++) {
    /* Kept before it is sent: if the answer gets lost on the way, the next try is still the same phone. */
    let token = read(KEY_NEWTOKEN);
    if (!/^[0-9a-f]{64}$/.test(token || '')) { token = hex(crypto.getRandomValues(new Uint8Array(32))); if (!write(KEY_NEWTOKEN, token)) return 'לא הצלחתי לשמור בטלפון.'; }
    const r = await call('login', { p_name: name, p_code: code, p_token: token, p_label: label });
    if (r.error === 'again') { leaveLater(token); write(KEY_NEWTOKEN, null); await flushOut(); continue; }
    if (r.error) return why(r.error);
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
  for (const k of [KEY_TEAM, KEY_TEAMLAST, KEY_TEAMLINK, KEY_NEWTOKEN]) write(k, null);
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
const teamMoreScreen = () => [h('section', { class: 'card glass' }, h('h2', {}, 'התקנה במסך הבית'), menuRow('איך להתקין', 'כדי שיומית תיפתח בלחיצה אחת', () => openGuide())),
  h('p', { class: 'version' }, `יומית, גרסה ${VERSION}.`), accountCard()];
const waitingCard = () => [h('section', { class: 'empty glass' }, h('h2', {}, 'מחכים לאישור של המנהל'), h('p', {}, `שלום ${T.data.name}. הקוד הזה כבר נכנס מטלפון אחר, אז המנהל צריך לאשר את הטלפון הזה.`), h('p', {}, 'המסך יתעדכן לבד אחרי האישור.'), h('button', { class: 'btn', onclick: () => loadTeam() }, 'לבדוק עכשיו'))];

const addDays = (iso, n) => { const d = dateOf(iso); d.setDate(d.getDate() + n); return isoOf(d); };
const weekOf = (iso) => addDays(iso, -dateOf(iso).getDay());
const shortDate = (iso) => `${+iso.slice(8)}.${+iso.slice(5, 7)}`;
const hoursOf = (s) => `\u2066${s.starts}-${s.ends}\u2069`;
function showWeek(week) { T.week = week; loadTeam(week); }

function weekCards() {
  const d = T.data, boss = isTop(d.me.role), dev = d.me.role === 'dev', leads = d.me.role === 'leader', now = weekOf(d.now.slice(0, 10)), next = addDays(now, 7), off = !!T.offline;
  const name = d.week === now ? 'השבוע' : d.week === next ? 'שבוע הבא' : d.week === addDays(now, -7) ? 'שבוע שעבר' : 'שבוע';
  const mine = d.shifts.filter((s) => s.who.some((w) => w.mine)).length, before = addDays(d.week, -7);
  const chip = (text, week) => h('button', { 'aria-pressed': String(d.week === week), onclick: () => showWeek(week) }, text);
  const other = d.open.find((w) => w !== d.week && w > now);
  const STATE = { none: ['השבוע הזה עוד לא נפתח', boss ? 'הוסף משמרות, ואז פתח אותו לעובדים.' : 'כשהמנהל יפתח אותו, המשמרות יופיעו כאן.'], draft: ['עוד לא פתוח לעובדים', 'העובדים עוד לא רואים את המשמרות של השבוע הזה.'], open: ['פתוח לבחירה', boss ? 'העובדים רואים ובוחרים משמרות.' : 'מי שבוחר ראשון מקבל. אפשר לבטל רק את שלך.'], locked: ['הסידור סגור', boss ? 'העובדים רואים, ורק אתה יכול לשנות.' : 'אפשר לראות. לשינוי דבר עם המנהל.'] };
  const move = (state, text) => h('button', { class: `btn ${state === 'open' ? 'primary' : ''}`, onclick: () => act('week', { p_week: d.week, p_state: state }, text) }, state === 'open' ? ['לפתוח את השבוע לעובדים', why1('מעכשיו הם יכולים לבחור משמרות')] : ['לסגור לשינויים', why1('העובדים ימשיכו לראות, אבל לא לשנות')]);
  const days = Array.from({ length: 7 }, (_, i) => addDays(d.week, i)).map((day) => [day, d.shifts.filter((s) => s.day === day)]).filter(([, list]) => boss || list.length);
  return [dev && d.dev?.stopped ? h('section', { class: 'card glass alert' }, h('h2', {}, 'האפליקציה עצורה'), h('p', {}, 'רק אתה נכנס. כל השאר רואים שיש תחזוקה.'), off ? null : h('button', { class: 'btn primary', onclick: startApp }, 'החזרת האפליקציה')) : null,
    h('section', { class: 'hello' }, h('h2', {}, `שלום ${d.me.name}`), h('p', {}, dev ? 'אתה המתכנת. הכול פתוח בפניך' : boss ? 'אתה המנהל של הסידור' : leads && !mine ? 'אתה ראש צוות' : mine ? `בחרת ${mine === 1 ? 'משמרת אחת' : `${mine} משמרות`} בשבוע הזה` : 'עוד לא בחרת משמרות בשבוע הזה')),
    off ? null : h('button', { class: 'tile glass wide team-tile', onclick: openPay }, icon('sum'), h('span', {}, h('strong', {}, boss ? 'שעות ושכר של כולם' : 'השעות והשכר שלי'), h('small', {}, boss ? 'כמה כל אחד עבד והרוויח, וטיפים' : 'כמה עבדת וכמה הרווחת'))),
    leads && !off ? h('button', { class: 'tile glass wide team-tile', onclick: openGroup }, icon('team'), h('span', {}, h('strong', {}, 'הקבוצה שלי'), h('small', {}, 'העובדים שהמנהל שם בקבוצה שלך'))) : null,
    off ? h('section', { class: 'card glass alert' }, h('p', {}, T.offline)) : null,
    h('div', { class: 'month glass' }, h('button', { 'aria-label': 'השבוע הקודם', onclick: () => showWeek(before) }, icon('right')), h('strong', { 'aria-live': 'polite' }, name, h('small', {}, `\u2066${shortDate(d.week)}\u2069 עד \u2066${shortDate(addDays(d.week, 6))}\u2069`)), h('button', { 'aria-label': 'השבוע הבא', onclick: () => showWeek(addDays(d.week, 7)) }, icon('left'))),
    h('div', { class: 'chips weeks' }, chip('השבוע', now), chip('שבוע הבא', next)),
    !boss && other ? h('button', { class: 'card glass alert', onclick: () => showWeek(other) }, icon('days'), h('span', {}, h('b', {}, `פתוח לבחירה: שבוע \u2066${shortDate(other)}\u2069`), h('small', {}, 'לחץ כדי לבחור משמרות')), icon('left')) : null,
    h('section', { class: `card glass ${d.state === 'open' ? 'is-open' : ''}` }, h('h2', {}, STATE[d.state][0]), h('p', {}, STATE[d.state][1]),
      boss && !off && !d.shifts.length ? h('button', { class: 'btn', onclick: () => act('week_copy', { p_from: before, p_to: d.week }, 'המשמרות הועתקו') }, 'להעתיק משמרות מהשבוע הקודם', why1('אותם ימים ושעות, בלי האנשים')) : null,
      boss && !off && d.shifts.length && d.state !== 'open' ? move('open', 'השבוע פתוח לעובדים') : null, boss && !off && d.state === 'open' ? move('locked', 'הסידור סגור לשינויים') : null),
    ...days.map(([day, list]) => h('section', { class: 'card glass' }, h('h2', {}, dayName(day)), list.length ? null : h('p', {}, 'אין משמרות.'), list.map((s) => shiftBox(s, boss, d.state, off)),
      boss && !off ? h('button', { class: 'btn plus', onclick: () => editShift(null, day) }, icon('plus'), 'הוסף משמרת') : null))];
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
    h('div', { class: 'names' }, s.who.map((w) => h('span', { class: w.mine ? 'me' : '' }, w.mine ? `${w.name} (אתה)` : w.name)), s.who.length ? null : h('small', {}, 'עוד אין אף אחד')),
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
  return l.find((w) => !w.gone) || state.workers.find((w) => !w.gone && !map[w.id] && sameName(w.name, p.name)) || l[0] || null;
}
const notOnPhone = () => serverPeople().filter((p) => !isTop(p.role) && (workerOf(p)?.gone ?? true));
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
/* The only way to add a worker. First the server keeps the worker and makes a code, and only then the phone writes the wage.
   w: someone who is on this phone and not on the server yet. The hours that were written stay. */
function openAdd(w) {
  const name = h('input', { type: 'text', id: 'a-name', maxlength: '40', autocomplete: 'off', placeholder: 'למשל: דנה כהן' }), rate = h('input', { type: 'text', inputmode: 'decimal', id: 'a-rate', autocomplete: 'off' }), error = h('p', { class: 'error', role: 'alert' });
  name.value = w?.name || ''; rate.value = w?.rate ?? RATE;
  const store = async (e) => {
    const b = e.currentTarget, n = tidy(name.value, 40), wage = typed(rate.value), find = () => serverPeople().find((p) => sameName(p.name, n)); error.textContent = '';
    if (!readable(n)) { error.textContent = 'צריך לכתוב שם.'; return; }
    if (onPhone() && (wage === null || !(wage <= 9999))) { error.textContent = WAGE_BAD; return; }
    b.disabled = true; b.textContent = 'שומר בשרת...';
    let r = await call('person_add', { p_token: teamToken(), p_name: n }); await loadTeam();
    b.disabled = false; b.textContent = 'שמירה בשרת';
    /* The answer got lost on the way, and the worker is there. */
    if (r.error === 'net' && !T.offline && find()) r = { ok: true, name: n };
    if (r.error) { error.textContent = r.error === 'net' ? 'אין חיבור לשרת, והעובד לא נוסף. בדוק את האינטרנט ונסה שוב.' : why(r.error); return; }
    const p = find() || { name: r.name }, local = w || workerOf(p) || (onPhone() ? state.workers.find((x) => !x.gone && sameName(x.name, n)) : null);
    const wrote = !onPhone() || toPhone(p, wage, local || null, r.name);
    win.close(); toast(wrote ? `${r.name} נשמר בשרת` : `${r.name} נשמר בשרת, אבל השכר לא נשמר בטלפון.`);
    if (r.code) showCode(r); else openUsers();
  };
  const win = sheet(w ? `להוסיף את ${w.name} לשרת` : 'הוספת עובד חדש', h('div', {}, h('p', {}, w ? 'השרת יצור לו קוד כניסה. השעות שכבר רשמת לו נשארות.' : 'השרת שומר את העובד ויוצר לו קוד כניסה.'), h('label', { for: 'a-name' }, 'שם'), name,
    onPhone() ? [h('label', { for: 'a-rate' }, 'שכר לשעה (₪)'), rate, h('p', {}, 'השכר נשמר בטלפון הזה, לרישום השעות.')] : h('p', {}, 'את השכר לשעה רושמים בטלפון שבו רושמים שעות.'), error,
    h('button', { class: 'btn primary', onclick: store }, 'שמירה בשרת'), h('button', { class: 'btn plain', onclick: () => win.close() }, 'ביטול')));
}

/* Everybody, by rank. The codes come from the server each time and are never kept on the phone. What the manager may not do, the server refuses. */
function openUsers() {
  const list = h('div', {});
  let d = null, turn = 0;
  const load = async () => {
    const mine = ++turn, r = await call('users', { p_token: teamToken() }); if (mine !== turn || !win.el.isConnected) return;
    if (r.error) { d = null; list.replaceChildren(h('p', { class: 'error' }, r.error === 'manager' ? 'הטלפון הזה כבר לא מחובר.' : why(r.error)), h('button', { class: 'btn', onclick: load }, 'לנסות שוב')); return; }
    d = r; fill();
  };
  const does = async (fn, args, done) => { const r = await act(fn, args, done); await load(); return r; };
  const change = (p) => {
    const boss = d.role === 'dev', top = isTop(p.role), can = boss || !top, w = workerOf(p);
    const rename = () => {
      const field = h('input', { type: 'text', id: 'p-new', maxlength: '40', autocomplete: 'off' }); field.value = p.name;
      const one = sheet('שינוי שם', h('div', {}, h('label', { for: 'p-new' }, 'כך כולם יראו את השם בסידור'), field, h('button', { class: 'btn primary', onclick: async () => {
        if (!await does('person_name', { p_person: p.id, p_name: field.value }, 'השם השתנה')) return;
        /* The same worker on this phone gets the same name. */
        const n = tidy(field.value, 40); if (w && !w.gone && !state.workers.some((x) => x !== w && !x.gone && sameName(x.name, n))) toPhone(p, w.rate, w, n);
        one.close(); box.close();
      } }, 'שמירה'), h('button', { class: 'btn plain', onclick: () => one.close() }, 'ביטול')));
    };
    const fresh = async () => {
      if (!await ask('ליצור קוד חדש?', `הקוד הישן של ${p.name} יפסיק לעבוד מיד, והמכשיר שלו יתנתק. המשמרות שלו יישארו.`, 'כן, ליצור')) return;
      const r = await does('person_code', { p_person: p.id }); if (r) { box.close(); showCode(r); }
    };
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
    const box = sheet(p.name, h('div', {}, h('section', { class: 'card glass' },
      p.code ? menuRow('שליחת הקוד', 'הודעה מוכנה עם הקישור, השם והקוד', () => showCode(p)) : null,
      menuRow('שינוי שם', 'כך כולם רואים אותו בסידור', rename),
      onPhone() && !top ? menuRow('שכר לשעה', w && !w.gone ? `עכשיו ${money(Math.round(w.rate * 100))} לשעה, למשמרות חדשות` : 'עוד לא נרשם בטלפון הזה', () => openRate(p, () => { box.close(); load(); })) : null,
      can ? menuRow('שחרור מכשיר', p.phone ? `מנתק את ${p.phone}, כדי להיכנס ממכשיר אחר` : 'אין מכשיר רשום', release, '', !p.phone) : null),
      boss || !top ? h('section', { class: 'card glass' }, h('h2', {}, 'קוד'),
        top ? null : menuRow('יצירת קוד חדש', 'השרת ממציא קוד, והקוד הישן מפסיק לעבוד', fresh),
        boss ? menuRow('לבחור קוד בעצמי', 'אתה כותב את הקוד, והקוד הישן מפסיק לעבוד', choose) : null) : null,
      can && p.role !== 'dev' ? h('section', { class: 'card glass' }, menuRow('מחיקת המשתמש', 'לא ייכנס יותר. השעות והשכר שנרשמו נשארים', remove, 'danger')) : null,
      h('button', { class: 'btn plain', onclick: () => box.close() }, 'סגירה')));
  };
  const one = (p) => {
    const boss = d.role === 'dev', top = isTop(p.role), can = boss || !top, hidden = p.role === 'dev' && !boss, w = top ? null : workerOf(p);
    return h('div', { class: 'row user' }, h('div', { class: 'top' }, h('b', {}, p.mine ? `${p.name} (אתה)` : p.name), h('small', {}, hidden ? '' : p.phone ? `מכשיר רשום: ${p.phone}` : 'אין מכשיר רשום')),
      p.role === 'worker' ? (p.groups.length ? p.groups.map((g) => h('div', {}, `קבוצה: ${g.name}, ראש צוות: ${g.leader || 'אין'}`)) : h('div', {}, 'לא בקבוצה')) : p.role === 'leader' ? h('div', {}, `מוביל את: ${p.groups.map((g) => g.name).join(', ')}`) : null,
      w && !w.gone ? h('div', {}, `${money(Math.round(w.rate * 100))} לשעה`) : null,
      top ? h('small', {}, 'הקוד נעול ולא מוצג לאף אחד.') : p.code ? h('p', { class: 'code', dir: 'ltr' }, niceCode(p.code)) : h('small', {}, 'הקוד יופיע כאן אחרי הכניסה הבאה שלו, או אחרי שתיצור קוד חדש.'),
      can || p.mine ? menuRow('עריכה', top ? 'שם, קוד ומכשיר' : 'שם, שכר, קוד, שחרור מכשיר ומחיקה', () => change(p), 'more') : null);
  };
  /* Workers that were added only on this phone, before there was one way to add. */
  const alone = () => { if (!onPhone()) return []; const map = whoIs(); return state.workers.filter((w) => !w.gone && !map[w.id]); };
  const loose = (l) => (l.length ? [h('h2', { class: 'users-head' }, `רק בטלפון הזה (${l.length})`), h('p', {}, 'רשומים כאן לשעות ושכר, אבל אין להם קוד והם לא בסידור. אם מישהו מהם כבר בשרת בשם אחר, חבר אותו ב"העברת שעות לשרת".'),
    ...l.map((w) => h('div', { class: 'row user' }, h('div', { class: 'top' }, h('b', {}, w.name), h('small', {}, `${money(Math.round(w.rate * 100))} לשעה`)),
      menuRow('להוסיף לשרת', 'יקבל קוד ויופיע בסידור. השעות נשארות', () => openAdd(w), 'more'), menuRow('עריכה', 'שם, שכר, או להוריד מהרשימה', () => openWorker(w))))] : []);
  const fill = () => list.replaceChildren(h('section', { class: 'card glass' }, Object.keys(RANKS_NAME).map((k) => line(RANKS_NAME[k], '', String(d.count[k]))), h('div', { class: 'line total' }, h('span', {}, 'בסך הכול'), h('small', {}), h('b', {}, String(d.count.all)))),
    ...loose(alone()),
    ...Object.keys(RANKS_NAME).flatMap((k) => { const l = d.people.filter((p) => p.role === k); return [h('h2', { class: 'users-head' }, `${RANKS_NAME[k]} (${d.count[k]})`), ...(l.length ? l.map(one) : [h('p', {}, 'אין.')])]; }));
  /* Whose app is open on the screen right now. Only the dev sees this, and the server refuses everyone else. */
  const now = T.data?.dev ? h('section', { class: 'card glass' }, h('h2', {}, 'מחוברים עכשיו'), h('p', {}, 'בודק...')) : null; let clockId = 0;
  const look = async () => {
    clearTimeout(clockId);
    if (!document.hidden) {
      const r = await call('online', { p_token: teamToken() }); if (!win.el.isConnected) return;
      const l = (r.list || []).filter((p) => !p.mine);
      now.replaceChildren(h('h2', {}, r.error ? 'מחוברים עכשיו: לא ידוע' : `מחוברים עכשיו חוץ ממך: ${l.length === 1 ? 'מכשיר אחד' : `${l.length} מכשירים`}`),
        ...(r.error ? [h('p', {}, why(r.error))] : l.length ? [...l.map((p) => line(p.name, p.label, RANK[p.role])), h('p', {}, 'כדאי לחכות עם בדיקת האבטחה.')] : [h('p', { class: 'quiet' }, 'אף אחד אחר לא מחובר. אפשר להריץ בדיקת אבטחה.')]),
        h('p', {}, 'מתעדכן לבד. מי שסגר את יומית יורד מכאן תוך חצי דקה. מי שאין לו אינטרנט לא מופיע.'));
    }
    if (win.el.isConnected) clockId = setTimeout(look, 4000);
  };
  const win = sheet('כל המשתמשים', h('div', {}, now, h('p', {}, 'כל קוד עובד במכשיר אחד בכל רגע.'), list, h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
  win.layer.shown = load; list.append(h('p', {}, 'טוען...')); load(); if (now) look();
}
/* ---------- groups and their leaders ---------- */
const seesText = (g) => { const l = [g.shifts && 'משמרות', g.hours && 'שעות', g.wages && 'שכר'].filter(Boolean); return l.length ? `רואה: ${l.join(', ')}` : 'רואה רק את השמות'; };
const toggle = (text, sub, on, press) => { const b = h('button', { class: 'item', role: 'switch', 'aria-checked': String(on), onclick: () => press() }, h('span', {}, text, h('small', {}, sub)), h('i', { class: 'switch' })); return b; };
function openGroups() {
  const list = h('div', {}), nameOf = (id) => T.data.people.find((p) => p.id === id)?.name;
  const fill = () => {
    if (!T.data?.groups) { win.close(); return; }
    list.replaceChildren(...(T.data.groups.length ? T.data.groups.map((g) => h('button', { class: 'shift', onclick: () => editGroup(g, fill) }, h('div', { class: 'top' }, h('b', {}, g.name), h('span', { class: `tag ${g.leader ? 'free' : ''}` }, g.leader ? `ראש צוות: ${nameOf(g.leader)}` : 'אין ראש צוות')),
      h('div', {}, g.members.length ? g.members.map(nameOf).join(', ') : 'עוד אין עובדים בקבוצה'), h('small', {}, seesText(g)))) : [h('p', {}, 'עוד אין קבוצות.')]));
  };
  const win = sheet('קבוצות וראשי צוות', h('div', {}, h('p', {}, 'ראש צוות רואה רק את העובדים שבקבוצה שלו, ורק את מה שתסמן.'), h('button', { class: 'btn primary', onclick: () => editGroup(null, fill) }, '+ קבוצה חדשה', why1('בוחרים ראש צוות, עובדים ומה הוא רואה')), list, h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
  fill();
}
function editGroup(g, done) {
  const name = h('input', { type: 'text', id: 'g-name', maxlength: '40', autocomplete: 'off', placeholder: 'למשל: צוות בוקר' }), error = h('p', { class: 'error', role: 'alert' }), body = h('div', {});
  name.value = g?.name || '';
  let leader = g?.leader || ''; const inside = new Set(g?.members || []), see = { shifts: g ? g.shifts : true, hours: g?.hours || false, wages: g?.wages || false };
  const fill = () => {
    const can = T.data.people.filter((p) => !isTop(p.role)), pick = h('select', { id: 'g-leader', onchange: () => { leader = pick.value; inside.delete(leader); fill(); } }, h('option', { value: '' }, 'עוד לא בחרתי'), can.map((p) => h('option', { value: p.id }, p.name))); pick.value = leader;
    const who = leader ? can.find((p) => p.id === leader)?.name : 'ראש הצוות', free = can.filter((p) => p.id !== leader && p.role === 'worker');
    const press = (k) => () => { see[k] = !see[k]; if (k === 'wages' && see.wages) see.hours = true; if (k === 'hours' && !see.hours) see.wages = false; fill(); };
    body.replaceChildren(h('label', { for: 'g-leader' }, 'מי ראש הצוות'), pick,
      h('div', { class: 'label' }, `מי בקבוצה (${inside.size})`), free.length ? h('div', { class: 'chips' }, free.map((p) => h('button', { 'aria-pressed': String(inside.has(p.id)), onclick: () => { if (!inside.delete(p.id)) inside.add(p.id); fill(); } }, p.name))) : h('p', {}, 'אין עובדים לבחור. הוסף אותם קודם ב"הוספת עובד חדש".'),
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
const NEED_SERVER = 14; /* the version of setup.sql that this app needs */
const HISTORY = ['16: תפריטים, צבע אחד, מי מחובר עכשיו והודעת גרסה חדשה', '15: כל הניהול במקום אחד, ודרך אחת להוסיף עובד', '14: גרסה חדשה יוצאת קודם רק למתכנת', '13: כל המשתמשים, מכשיר אחד לכל קוד, ועצירת האפליקציה', '12: התנתקות מהחשבון בהגדרות', '11: חץ חזרה קבוע בכל מסך וחלון', '10: עולם בדיקה רק למתכנת, וכפתור יציאה', '9: חיבור לשרת האמיתי', '8: ארבע דרגות, קבוצות וראשי צוות', '7: שעות ושכר בשרת', '6: מצב בדיקה', '5: סידור עבודה משותף', '4: מדריך התקנה', '3: שמירה כפולה של הנתונים', '2: מסך בית וסיסמה', '1: משמרות, שכר וטיפים'];
const startApp = async () => { if (await act('power', { p_stop: false }, 'האפליקציה חזרה לכולם')) draw(true); };
async function stopApp() {
  if (await ask('בטוח שאתה רוצה לעצור את האפליקציה לכולם?', 'כל השאר יראו רק "האפליקציה בתחזוקה קצרה, נחזור בקרוב". אתה ממשיך להיכנס. שום דבר לא נמחק.', 'כן, לעצור', true)) await act('power', { p_stop: true }, 'האפליקציה נעצרה לכולם');
}
/* What everyone has, what waits for the dev, and the way between them. */
function openVersions() {
  const box = h('div', {}); let live = null, next = null, failed = false;
  const fill = () => {
    const d = T.data?.dev; if (!d) { win.close(); return; }
    const waits = next > live, text = (v) => (failed ? 'לא נבדק' : v === null ? 'בודק...' : String(v || 'אין'));
    box.replaceChildren(h('section', { class: 'card glass' }, h('h2', {}, `אצלך עכשיו: גרסה ${VERSION}`), h('p', {}, NEXT ? 'זו הגרסה החדשה. רק אתה רואה אותה.' : 'זו הגרסה הרגילה, כמו אצל כולם.'),
      line('אצל כולם', '', text(live)), line('חדשה, רק לך', '', text(waits || next === null ? next : 0)),
      DEMO ? null : NEXT ? h('button', { class: 'btn primary', onclick: () => goRegular('חזרת לגרסה הרגילה.') }, 'חזרה לגרסה הרגילה') : waits ? h('button', { class: 'btn primary', onclick: () => goNext(next) }, `מעבר לגרסה ${next}`) : null,
      h('p', {}, 'המעבר לא מוחק כלום. המשמרות, העובדים והקודים הם אותם דברים בשתי הגרסאות, אז מה שתשנה בגרסה החדשה ישתנה באמת.')),
    NEXT ? h('section', { class: 'card glass' }, h('h2', {}, 'סיימת לבדוק?'), h('p', {}, 'הכול טוב: כתוב ל-Claude "תוציא את הגרסה לכולם".'), h('p', {}, 'יש תקלה: כתוב ל-Claude מה לא עובד. התיקון יגיע שוב קודם רק אליך.')) : '',
    h('section', { class: 'card glass' }, h('h2', {}, 'מי באיזו גרסה'), d.phones.map((p) => line(p.name, p.label, p.app ? `גרסה ${p.app}` : 'לא ידוע')), line('השרת', d.server < NEED_SERVER ? 'כדאי להריץ שוב את setup.sql' : '', String(d.server))),
    h('section', { class: 'card glass' }, h('details', {}, h('summary', {}, 'מה היה בכל גרסה'), HISTORY.map((t) => h('p', {}, t)))));
  };
  const win = sheet('גרסאות', h('div', {}, box, h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
  fill();
  Promise.all([versionAt(''), versionAt('next/')]).then((v) => { [live, next] = v; }, () => { failed = true; }).then(() => { if (win.el.isConnected) fill(); });
}
/* Two menus: the people and the places, and the app itself. The manager gets the same without what is only for the dev. */
function openManage() {
  const box = h('div', { class: 'tiles menu-tiles' });
  const fill = () => { if (!isBoss()) { win.close(); return; } box.replaceChildren(wideTile('עובדים ומקומות', 'להוסיף עובד, קודים, קבוצות ומקומות עבודה', 'team', openPeopleMenu), wideTile('האפליקציה והשרת', T.data.dev ? 'גרסאות, בדיקת אבטחה, עצירה ושחזור' : 'בדיקת אבטחה ושחזור סידור', 'phone', openAppMenu)); };
  const win = sheet(T.data.dev ? 'כניסת המתכנת' : 'ניהול', h('div', {}, box, h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
  win.layer.shown = fill; fill();
}
function openPeopleMenu() {
  const box = h('div', {});
  const fill = () => {
    if (!isBoss()) { win.close(); return; }
    const boss = T.data.people.find((p) => p.role === 'manager');
    box.replaceChildren(h('div', { class: 'tiles menu-tiles' }, wideTile('הוספת עובד חדש', 'כותבים שם ושכר, והשרת שומר ויוצר קוד', 'plus', () => openAdd(), 'main')),
      h('section', { class: 'card glass' }, menuRow('כל המשתמשים', T.data.dev ? 'מי מחובר עכשיו, עריכה, קודים, שכר ושחרור מכשיר' : 'עריכה, קודים, שכר, שחרור מכשיר ומחיקה', openUsers),
        menuRow('קבוצות וראשי צוות', 'מי מוביל את מי, ומה הוא רואה', openGroups),
        onPhone() ? menuRow('מקומות עבודה', 'להוסיף מקום, או לשנות שם וכתובת', openPlaces) : null,
        T.data.dev ? menuRow('החלפת מנהל', boss ? `המנהל עכשיו: ${boss.name}` : 'אין עכשיו מנהל', openBoss) : null));
  };
  const win = sheet('עובדים ומקומות', h('div', {}, box, h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
  win.layer.shown = fill; fill();
}
function openAppMenu() {
  const box = h('div', {});
  const fill = () => {
    if (!isBoss()) { win.close(); return; }
    const d = T.data.dev;
    box.replaceChildren(h('section', { class: 'card glass' },
      d ? menuRow('גרסאות', `אצלך גרסה ${VERSION}${NEXT ? ', החדשה' : ''}. לעבור לחדשה או לחזור`, openVersions) : null,
      menuRow('בדיקת אבטחה', 'בודק שאף אחד לא רואה שכר של אחרים', openCheck),
      d && !DEMO ? menuRow('עולם הבדיקה', 'עובדים ומשמרות מומצאים. לא נוגע באמיתיים', enterDemo) : null,
      menuRow('שחזור סידור', 'לחזור לסידור של תאריך קודם', openRestore),
      d ? menuRow('מצב השרת', 'מתי היה הגיבוי האחרון', openServer) : null),
    d ? h('section', { class: 'card glass' }, d.stopped ? menuRow('החזרת האפליקציה', 'עכשיו היא עצורה, ורק אתה נכנס', async () => { await startApp(); fill(); })
      : menuRow('עצירת האפליקציה', 'כולם יראו "תחזוקה קצרה", ורק אתה תמשיך להיכנס', async () => { if (d.server < 13) { toast(why('old')); return; } await stopApp(); fill(); }, 'danger')) : '');
  };
  const win = sheet('האפליקציה והשרת', h('div', {}, box, h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
  win.layer.shown = fill; fill();
}function openBoss() {
  const boss = T.data.people.find((p) => p.role === 'manager'), can = T.data.people.filter((p) => !isTop(p.role)), pick = h('select', { id: 'd-boss' }, h('option', { value: '' }, 'לבחור מנהל אחר...'), can.map((p) => h('option', { value: p.id }, p.name)));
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
  const win = sheet('מצב השרת', h('div', {}, h('section', { class: 'card glass' }, line('גיבוי אחרון', '', when(d.backup)), line('ביקור אחרון נגד הירדמות', '', when(d.visit)), line('גרסת השרת', '', String(d.server))),
    h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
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
