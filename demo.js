'use strict';
/* מצב בדיקה: the address with #demo at the end. Four ranks of made-up people, workers that choose by themselves, and a pretend server
   that lives only in the memory of this page. It follows the same rules as server/setup.sql.
   While DEMO is true nothing is read from the phone's storage, nothing is written to it, and nothing is sent anywhere:
   read() and write() use FAKE, the hours are never opened, and fetch is switched off. */
const DEMO = location.hash === '#demo';
const FAKE = new Map();
const B = { people: [], devices: [], weeks: {}, shifts: [], picks: [], backups: [], hours: [], tips: [], groups: [], mine: {}, phones: [], codes: {}, on: true, sneak: false, tools: false, news: [], n: 0 };
if (DEMO) window.fetch = () => Promise.reject(new TypeError('demo'));

const demoToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const demoId = () => `d${++B.n}`;
const demoCode = (role) => { const abc = isTop(role) ? '23456789abcdefghjklmnpqrstuvwxyz' : '0123456789'; return Array.from(crypto.getRandomValues(new Uint32Array(isTop(role) ? 12 : 9)), (x) => abc[x % abc.length]).join(''); };
const demoNow = () => { const d = new Date(); return `${isoOf(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const samePerson = (a, b) => tidy(a, 80).toLowerCase() === tidy(b, 80).toLowerCase();
const personOf = (id) => B.people.find((p) => p.id === id);
const inside = (s) => B.picks.filter((k) => k.shift === s.id);
const started = (s) => `${s.day}T${s.starts}` <= demoNow();
const span = (s) => { const day = Math.round(Date.UTC(...s.day.split('-').map((x, i) => x - (i === 1 ? 1 : 0))) / 6e4), at = (t) => day + t.slice(0, 2) * 60 + +t.slice(3); return [at(s.starts), at(s.ends) + (s.ends <= s.starts ? 1440 : 0)]; };
const clash = (s, person) => B.picks.some((k) => { if (k.person !== person) return false; const o = B.shifts.find((x) => x.id === k.shift); const [a, b] = span(s), [c, d] = span(o); return a < d && c < b; });
const demoSnap = () => JSON.stringify({ weeks: B.weeks, shifts: B.shifts, picks: B.picks });

/* ---------- the rules, like on the real server ---------- */
function demoTake(shift, person, boss) {
  const s = B.shifts.find((x) => x.id === shift);
  if (!s || !personOf(person)?.active || (!boss && B.weeks[s.week] === 'draft')) return { error: 'gone' };
  if (!boss && B.weeks[s.week] !== 'open') return { error: 'closed' };
  if (!boss && started(s)) return { error: 'past' };
  if (inside(s).some((k) => k.person === person)) return { ok: true };
  if (inside(s).length >= s.need) return { error: 'full' };
  if (clash(s, person)) return { error: 'overlap' };
  B.picks.push({ shift, person });
  return { ok: true };
}
function demoDrop(shift, person) {
  const s = B.shifts.find((x) => x.id === shift);
  if (!s) return { error: 'gone' };
  if (!inside(s).some((k) => k.person === person)) return { error: 'notmine' };
  if (B.weeks[s.week] !== 'open') return { error: 'closed' };
  if (started(s)) return { error: 'past' };
  B.picks = B.picks.filter((k) => k.shift !== shift || k.person !== person);
  return { ok: true };
}
const DEMO_ALL = {
  login({ p_name, p_code, p_token, p_label }) {
    const code = p_code.toLowerCase().replace(/[^0-9a-z]/g, ''), p = B.people.find((x) => x.active && x.code === code);
    if (!p || (!isTop(p.role) && !samePerson(p.name, p_name))) return { error: 'wrong' };
    if (B.devices.some((d) => d.token === p_token)) return { error: 'again' };
    const status = !isTop(p.role) && B.devices.some((d) => d.person === p.id && d.status === 'ok') ? 'waiting' : 'ok';
    B.devices.push({ id: demoId(), person: p.id, token: p_token, label: p_label, status });
    B.mine[p.id] = p_token;
    return { status, name: p.name, role: p.role };
  },
  state({ p_week, p_app }, d) {
    const p = d && personOf(d.person);
    if (!p?.active || d.status === 'off') return { error: 'out' };
    if (d.status === 'waiting') return { status: 'waiting', name: p.name };
    d.app = p_app; const boss = isTop(p.role), week = weekOf(p_week || today()), state = B.weeks[week], shown = boss || (state && state !== 'draft');
    const who = (k) => ({ name: personOf(k.person).name, mine: k.person === p.id, ...(boss ? { id: k.person } : {}) });
    return { status: 'ok', me: { name: p.name, role: p.role }, now: demoNow(), week, state: shown && state ? state : 'none',
      open: Object.keys(B.weeks).filter((w) => B.weeks[w] === 'open' && w >= weekOf(today())).sort(),
      shifts: shown ? B.shifts.filter((s) => s.week === week).sort((a, b) => (a.day + a.starts).localeCompare(b.day + b.starts)).map((s) => ({ id: s.id, day: s.day, starts: s.starts, ends: s.ends, title: s.title, need: s.need, past: started(s), who: inside(s).map(who) })) : [],
      ...(p.role === 'dev' ? { dev: { server: NEED_SERVER, visit: demoNow(), backup: demoNow(), phones: B.devices.filter((y) => y.status === 'ok').map((y) => ({ name: personOf(y.person).name, label: y.label, app: y.app || VERSION - (y.id.length % 2) })) } } : {}),
      ...(boss ? { groups: B.groups.map((g) => ({ ...g, members: [...g.members] })), people: B.people.filter((x) => x.active).sort((a, b) => RANKS.indexOf(a.role) - RANKS.indexOf(b.role)).map((x) => ({ id: x.id, name: x.name, role: x.role, mine: x.id === p.id, phone: x.role === 'dev' && p.role !== 'dev' ? null : B.devices.findLast((y) => y.person === x.id && y.status === 'ok')?.label || null,
        waiting: B.devices.filter((y) => y.person === x.id && y.status === 'waiting').map((y) => ({ id: y.id, label: y.label })) })) } : {}) };
  },
};
const RANKS = ['dev', 'manager', 'leader', 'worker'];
/* The workers that a leader may see this about. */
const demoLed = (me, what) => new Set(me.role === 'leader' ? B.groups.filter((g) => g.leader === me.id && (!what || g[what])).flatMap((g) => g.members) : []);
/* A person is a leader as long as there is a group to lead, and whoever leads is in no group. */
function demoRanks() {
  for (const g of B.groups) { const p = personOf(g.leader); if (!p?.active || isTop(p.role)) g.leader = null; }
  for (const p of B.people) if (!isTop(p.role)) p.role = B.groups.some((g) => g.leader === p.id) ? 'leader' : 'worker';
  for (const g of B.groups) g.members = g.members.filter((id) => personOf(id)?.active && personOf(id).role === 'worker');
}
const DEMO_WORKER = {
  pick({ p_shift }, me) { if (B.sneak) demoSneak(p_shift, me.id); return demoTake(p_shift, me.id, false); },
  unpick: ({ p_shift }, me) => demoDrop(p_shift, me.id),
  /* Who gets which row. On the real server the database itself does this. */
  pay({ p_month }, me) {
    const m = p_month.slice(0, 7), boss = isTop(me.role), hours = demoLed(me, 'hours'), wages = demoLed(me, 'wages');
    return { ok: true, role: me.role, month: `${m}-01`, viewers: B.groups.filter((g) => g.leader && g.hours && g.members.includes(me.id)).map((g) => ({ name: personOf(g.leader).name, hours: true, wages: g.wages })),
      rows: B.hours.filter((x) => x.day.startsWith(m) && (boss || x.person === me.id || hours.has(x.person))).sort((a, b) => a.day.localeCompare(b.day)).map(({ source, ...x }) => ({ id: source, ...x, mine: x.person === me.id, ...(boss || x.person === me.id || wages.has(x.person) ? {} : { rate: null, tip: null }) })),
      tips: boss ? B.tips.filter((t) => t.day.startsWith(m) && t.amount) : [] };
  },
  team({ p_week }, me) {
    const groups = B.groups.filter((g) => isTop(me.role) || g.leader === me.id), can = isTop(me.role) ? new Set(groups.flatMap((g) => g.members)) : demoLed(me, 'shifts');
    return { ok: true, role: me.role, groups: groups.map(({ leader, ...g }) => ({ ...g, members: g.members.map((id) => ({ id, name: personOf(id).name })) })),
      shifts: B.shifts.filter((s) => s.week === weekOf(p_week)).sort((a, b) => (a.day + a.starts).localeCompare(b.day + b.starts)).flatMap((s) => inside(s).filter((k) => can.has(k.person)).map((k) => ({ person: k.person, day: s.day, starts: s.starts, ends: s.ends, title: s.title }))) };
  },
};
const demoShape = (shift) => JSON.stringify([B.tips.find((t) => t.shift === shift)?.amount, B.hours.filter((x) => x.shift === shift).map((x) => [x.source, x.min, x.person]).sort()]);
const DEMO_BOSS = {
  hours_save({ p_rows, p_tips, p_remove }) {
    const shifts = [...new Set([...p_rows, ...p_tips].map((x) => x.shift).concat(p_remove.map((k) => k.split('/')[0])))], was = shifts.map(demoShape);
    for (const r of p_rows) { const old = B.hours.find((x) => x.source === r.source); if (old) Object.assign(old, r); else B.hours.push({ ...r, tip: null }); }
    for (const t of p_tips) { B.tips = B.tips.filter((x) => x.shift !== t.shift); B.tips.push({ ...t }); }
    B.hours = B.hours.filter((x) => !p_remove.includes(x.source));
    shifts.forEach((s, i) => { if (demoShape(s) !== was[i]) for (const x of B.hours) if (x.shift === s) x.tip = null; });
    return { ok: true, n: B.hours.length };
  },
  tip_split({ p_shift, p_parts }) {
    const t = B.tips.find((x) => x.shift === p_shift); if (!t) return { error: 'gone' };
    if (Object.values(p_parts).reduce((a, b) => a + b, 0) > t.amount) return { error: 'toomuch' };
    for (const x of B.hours) if (x.shift === p_shift) x.tip = p_parts[x.source] || 0; return { ok: true };
  },
  move({ p_from, p_to, p_person }) {
    const was = B.picks; if (!was.some((k) => k.shift === p_from && k.person === p_person)) return { error: 'gone' };
    B.picks = was.filter((k) => k.shift !== p_from || k.person !== p_person);
    const r = demoTake(p_to, p_person, true); if (r.error) B.picks = was; return r;
  },
  assign({ p_shift, p_person, p_on }) { if (p_on) return demoTake(p_shift, p_person, true); B.picks = B.picks.filter((k) => k.shift !== p_shift || k.person !== p_person); return { ok: true }; },
  shift_save({ p_id, p_day, p_starts, p_ends, p_title, p_need }) {
    if (!p_starts || !p_ends || p_starts === p_ends || p_need < 1 || p_need > 30) return { error: 'bad' };
    const week = weekOf(p_day), next = { week, day: p_day, starts: p_starts, ends: p_ends, title: tidy(p_title, 40), need: p_need };
    B.weeks[week] ||= 'draft';
    if (!p_id) { B.shifts.push({ id: demoId(), ...next }); return { ok: true }; }
    const s = B.shifts.find((x) => x.id === p_id);
    if (!s) return { error: 'gone' };
    if (inside(s).length > p_need) return { error: 'many' };
    Object.assign(s, next); return { ok: true };
  },
  shift_remove({ p_id }) { B.shifts = B.shifts.filter((s) => s.id !== p_id); B.picks = B.picks.filter((k) => k.shift !== p_id); return { ok: true }; },
  week({ p_week, p_state }) { B.weeks[weekOf(p_week)] = p_state; return { ok: true }; },
  week_copy({ p_from, p_to }) {
    if (B.shifts.some((s) => s.week === p_to)) return { error: 'notempty' };
    const list = B.shifts.filter((s) => s.week === p_from), days = Math.round((dateOf(p_to) - dateOf(p_from)) / 864e5);
    if (!list.length) return { error: 'empty' };
    B.weeks[p_to] ||= 'draft'; B.shifts.push(...list.map((s) => ({ ...s, id: demoId(), week: p_to, day: addDays(s.day, days) }))); return { ok: true };
  },
  person_add({ p_name }) {
    const name = tidy(p_name, 40);
    if (!name) return { error: 'bad' };
    if (B.people.some((p) => p.active && samePerson(p.name, name))) return { error: 'name' };
    const p = { id: demoId(), name, role: 'worker', active: true, code: demoCode('worker') };
    B.people.push(p); return { ok: true, name, code: p.code };
  },
  person_name({ p_person, p_name }, me) {
    const p = personOf(p_person), name = tidy(p_name, 40); if (!p?.active) return { error: 'gone' };
    if (p.role === 'dev' && me.role !== 'dev') return { error: 'rank' };
    if (!name) return { error: 'bad' };
    if (B.people.some((x) => x !== p && x.active && samePerson(x.name, name))) return { error: 'name' };
    p.name = name; return { ok: true };
  },
  group_save({ p_id, p_name, p_leader, p_members, p_shifts, p_hours, p_wages }) {
    const name = tidy(p_name, 40); if (!name) return { error: 'bad' };
    if ((p_leader && (!personOf(p_leader)?.active || isTop(personOf(p_leader).role))) || p_members.includes(p_leader) || p_members.some((id) => !personOf(id)?.active || personOf(id).role !== 'worker')) return { error: 'rank' };
    let g = B.groups.find((x) => x.id === p_id); if (!g) { if (p_id) return { error: 'gone' }; g = { id: demoId() }; B.groups.push(g); }
    Object.assign(g, { name, leader: p_leader, members: [...p_members], shifts: p_shifts, hours: p_hours || p_wages, wages: p_wages }); demoRanks(); return { ok: true, id: g.id };
  },
  group_remove({ p_id }) { B.groups = B.groups.filter((g) => g.id !== p_id); demoRanks(); return { ok: true }; },
  person_code({ p_person, p_token }, me) {
    const p = personOf(p_person); if (!p?.active) return { error: 'gone' };
    if (p.role === 'dev' && me.role !== 'dev') return { error: 'rank' };
    p.code = demoCode(p.role);
    for (const d of B.devices) if (d.person === p.id && d.token !== p_token) d.status = 'off';
    return { ok: true, name: p.name, role: p.role, code: p.code };
  },
  person_remove({ p_person }) {
    const p = personOf(p_person); if (!p?.active) return { error: 'gone' };
    if (isTop(p.role)) return { error: 'rank' };
    p.active = false; demoRanks(); for (const d of B.devices) if (d.person === p.id) d.status = 'off';
    B.picks = B.picks.filter((k) => k.person !== p.id || started(B.shifts.find((s) => s.id === k.shift))); return { ok: true };
  },
  device({ p_device, p_yes }) {
    const d = B.devices.find((x) => x.id === p_device && x.status === 'waiting'); if (!d) return { error: 'gone' };
    if (p_yes) for (const o of B.devices) if (o.person === d.person) o.status = 'off';
    d.status = p_yes ? 'ok' : 'off'; return { ok: true };
  },
  backups: () => ({ ok: true, list: [...B.backups].sort((a, b) => b.day.localeCompare(a.day) || b.n - a.n).map((b) => { const x = JSON.parse(b.data); return { id: b.n, day: b.day, kind: b.kind, time: b.time, shifts: x.shifts.length, picks: x.picks.length }; }) }),
  restore({ p_backup }) {
    const b = B.backups.find((x) => x.n === p_backup); if (!b) return { error: 'gone' };
    B.backups.push({ n: ++B.n, day: today(), kind: 'before', time: demoNow().slice(11), data: demoSnap() });
    const x = JSON.parse(b.data); B.weeks = x.weeks; B.shifts = x.shifts;
    B.picks = x.picks.filter((k) => personOf(k.person)?.active); return { ok: true };
  },
};
const DEMO_DEV = {
  manager_set({ p_person }) {
    const p = personOf(p_person); if (!p?.active) return { error: 'gone' };
    if (isTop(p.role)) return { error: 'rank' };
    for (const x of B.people) if (x.role === 'manager') x.role = 'worker';
    p.role = 'manager'; p.code = demoCode('manager'); demoRanks(); return { ok: true, name: p.name, role: p.role, code: p.code };
  },
};
async function demoCall(fn, args) {
  await new Promise((r) => setTimeout(r, 180));
  const d = B.devices.find((x) => x.token === args.p_token), me = d?.status === 'ok' && personOf(d.person)?.active ? personOf(d.person) : null;
  if (Object.hasOwn(DEMO_ALL, fn)) return DEMO_ALL[fn](args, d);
  if (Object.hasOwn(DEMO_WORKER, fn)) return me ? DEMO_WORKER[fn](args, me) : { error: 'out' };
  if (Object.hasOwn(DEMO_DEV, fn)) return me?.role === 'dev' ? DEMO_DEV[fn](args) : { error: 'dev' };
  return isTop(me?.role) ? DEMO_BOSS[fn](args, me) : { error: 'manager' };
}

/* ---------- the workers that are not real ---------- */
const demoMe = () => B.devices.find((d) => d.token === read(KEY_TEAM))?.person || B.asking;
const botsFree = () => B.people.filter((p) => p.bot && p.active && p.id !== demoMe());
const canTake = (s) => botsFree().filter((p) => !inside(s).some((k) => k.person === p.id) && !clash(s, p.id));
const choosable = () => B.shifts.filter((s) => B.weeks[s.week] === 'open' && !started(s));
const oneOf = (list) => list[Math.floor(Math.random() * list.length)];
const shiftName = (s) => `${dayName(s.day).split(',')[0]} ${s.title || hoursOf(s)}`;
const say = (p, he, she) => `${p.name} ${p.she ? she : he}`;
const newsBox = {};
function news(text) {
  B.news.unshift(text); B.news.length = Math.min(B.news.length, 3);
  newsBox.el?.replaceChildren(...B.news.map((t) => h('li', {}, t)));
}
/* Two at once for one place: both ask, the server answers one after the other, and only the first gets it. */
function demoRace() {
  let s = choosable().filter((x) => x.need > inside(x).length && canTake(x).length > x.need - inside(x).length).sort((a, b) => (a.need - inside(a).length) - (b.need - inside(b).length))[0];
  if (!s) {
    s = choosable().find((x) => inside(x).some((k) => botsFree().some((p) => p.id === k.person)) && canTake(x).length);
    if (!s) return false;
    const out = inside(s).find((k) => botsFree().some((p) => p.id === k.person)); demoDrop(s.id, out.person); news(`${say(personOf(out.person), 'ביטל', 'ביטלה')} את ${shiftName(s)}. התפנה מקום.`);
  }
  while (s.need - inside(s).length > 1) demoTake(s.id, oneOf(canTake(s)).id, false);
  const [a, b] = canTake(s).sort(() => Math.random() - .5);
  if (!a || !b) return false;
  const first = demoTake(s.id, a.id, false), second = demoTake(s.id, b.id, false);
  if (first.error || second.error !== 'full') return false;
  const text = `שניים על המקום האחרון ב${shiftName(s)}: ${say(a, 'הספיק', 'הספיקה')}. ${say(b, 'קיבל', 'קיבלה')} "המשמרת כבר מלאה".`;
  news(text); return text;
}
function demoSneak(shift, me) {
  const s = B.shifts.find((x) => x.id === shift); B.sneak = false;
  if (!s || clash(s, me)) return;
  while (inside(s).length < s.need) { const p = oneOf(canTake(s)); if (!p) return; demoTake(s.id, p.id, false); news(`${say(p, 'לחץ', 'לחצה')} רגע לפניך על ${shiftName(s)}.`); }
}
function demoTick() {
  if (!B.on || document.hidden) return;
  const dice = Math.random(), few = (p) => B.picks.filter((k) => k.person === p.id && choosable().some((s) => s.id === k.shift)).length < 4;
  const free = choosable().filter((s) => inside(s).length < s.need && canTake(s).some(few));
  if (dice < .25 && demoRace()) { /* told already */ }
  else if (free.length && dice < .9) {
    const s = oneOf(free), p = oneOf(canTake(s).filter(few)); demoTake(s.id, p.id, false);
    news(`${say(p, 'בחר', 'בחרה')} את ${shiftName(s)}.${inside(s).length >= s.need ? ' המשמרת מלאה וננעלה.' : ''}`);
  } else {
    const k = oneOf(B.picks.filter((x) => botsFree().some((p) => p.id === x.person) && choosable().some((s) => s.id === x.shift))); if (!k) return;
    demoDrop(k.shift, k.person); news(`${say(personOf(k.person), 'ביטל', 'ביטלה')} את ${shiftName(B.shifts.find((s) => s.id === k.shift))}. התפנה מקום.`);
  }
  if (!T.busy) loadTeam();
}

/* Someone who tries to be clever. It asks the pretend server the same questions that a real thief would ask. */
async function demoSteal() {
  const me = personOf(demoMe()), t = teamToken(), led = demoLed(me), month1 = { p_token: t, p_month: `${today().slice(0, 7)}-01` }, rows = [];
  const row = (text, good) => rows.push(h('div', { class: `line proof ${good ? '' : 'bad'}` }, h('span', {}, text), h('b', {}, good ? '✓ נחסם' : '✗ נכשל')));
  const other = B.people.find((p) => p.bot && p.active && p.role === 'worker' && p.id !== me.id && !led.has(p.id)), dev = B.people.find((p) => p.role === 'dev');
  let end;
  if (me.role === 'manager') {
    row('למנות מנהל אחר', (await call('manager_set', { p_token: t, p_person: other.id })).error);
    row('להחליף את הקוד של המתכנת', (await call('person_code', { p_token: t, p_person: dev.id })).error);
    row('להסיר את המתכנת', (await call('person_remove', { p_token: t, p_person: dev.id })).error);
    end = 'את כל השאר מנהל רואה ומשנה.';
  } else {
    const got = await call('pay', month1), has = got.rows || [], team = await call('team', { p_token: t, p_week: T.week }), closed = me.role === 'leader' && B.groups.find((g) => g.leader === me.id && !g.wages && g.members.length);
    row(`לראות שעות ושכר של ${other.name}`, !has.some((x) => x.person === other.id));
    if (closed) { const p = personOf(closed.members[0]); row(`לראות את השכר של ${p.name} מהקבוצה, בלי רשות`, !has.some((x) => x.person === p.id && (x.rate !== null || x.tip !== null))); }
    row('לראות את הטיפים של כולם', !got.tips?.length);
    if (me.role === 'worker') row('לפתוח קבוצה של ראש צוות', !team.groups?.length);
    row(`להוריד את השכר של ${other.name}`, (await call('hours_save', { p_token: t, p_rows: B.hours.filter((x) => x.person === other.id).slice(0, 1).map((x) => ({ ...x, rate: 100 })), p_tips: [], p_remove: [] })).error);
    row(`להסיר את ${other.name} ממשמרת`, (await call('assign', { p_token: t, p_shift: B.shifts[0].id, p_person: other.id, p_on: false })).error);
    if (me.role === 'leader') row('להוסיף לעצמי עובדים והרשאות', (await call('group_save', { p_token: t, p_id: B.groups.find((g) => g.leader === me.id).id, p_name: 'x', p_leader: me.id, p_members: [other.id], p_shifts: true, p_hours: true, p_wages: true })).error);
    row('להפוך למנהל', (await call('manager_set', { p_token: t, p_person: me.id })).error);
    const mine = has.filter((x) => x.mine).length;
    end = got.error ? 'הטלפון הזה לא מחובר, ולכן לא קיבל כלום.' : `השרת החזיר ${mine} שורות של ${me.name}${me.role === 'leader' ? ` ו-${has.length - mine} שורות של הקבוצה` : ''}, ושום דבר אחר.`;
  }
  const win = sheet(`${me.name} (${RANK[me.role]}) מנסה לרמות`, h('div', {}, rows, h('p', {}, end), h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
}
/* ---------- being someone else ---------- */
function demoBe(person, token = B.mine[person.id]) {
  /* A worker without a phone in the app gets the message from the manager, so the name and the code are filled in. */
  write(KEY_TEAMLINK, !isTop(person.role) ? JSON.stringify({ code: person.code, name: person.name }) : null);
  write(KEY_NEWTOKEN, null); write(KEY_TEAM, token || null);
  T.data = null; T.note = ''; T.offline = ''; B.asking = person.id; B.sneak = false;
  draw(true); loadTeam();
}
function demoNewPhone(person) {
  const token = demoToken(); B.devices.push({ id: demoId(), person: person.id, token, label: 'טלפון חדש', status: 'waiting' });
  B.phones.push({ token, person: person.id });
  news(`טלפון חדש מנסה להיכנס עם הקוד של ${person.name}, ומחכה לאישור של המנהל.`);
  draw(true); loadTeam();
}
const RANK_CAN = { dev: 'רואה הכול, ורק הוא ממנה מנהל', manager: 'רואה ומשנה הכול', leader: 'רואה רק את הקבוצה שלו', worker: 'רואה רק את עצמו' };
function demoPanel() {
  const now = read(KEY_TEAM), me = personOf(demoMe()), chip = (text, on, press) => h('button', { 'aria-pressed': String(on), onclick: press }, text);
  const phones = B.phones.filter((x) => personOf(x.person).active && B.devices.some((d) => d.token === x.token && d.status !== 'off'));
  newsBox.el = h('ul', { class: 'news', 'aria-live': 'off' }, B.news.map((t) => h('li', {}, t)));
  const extra = phones.some((x) => x.token === now);
  return h('section', { class: 'card glass demo-card' }, h('h2', {}, 'מי אני עכשיו?'),
    RANKS.map((rank) => [rank, B.people.filter((p) => p.active && p.role === rank)]).filter(([, l]) => l.length).map(([rank, l]) => h('div', {}, h('p', { class: 'rank' }, `${RANK[rank]}: ${RANK_CAN[rank]}`), h('div', { class: 'chips' }, l.map((p) => chip(p.name, me?.id === p.id && !extra, () => demoBe(p)))))),
    !phones.length ? null : h('div', { class: 'chips' },
      phones.map((x) => chip(`${personOf(x.person).name}, טלפון חדש`, x.token === now, () => demoBe(personOf(x.person), x.token)))),
    h('h2', { class: 'gap' }, 'מה הבוטים עושים'), newsBox.el,
    h('details', { open: B.tools, ontoggle: (e) => { B.tools = e.target.open; } }, h('summary', {}, 'דברים לנסות'), h('div', { class: 'chips' }, chip(B.on ? 'לעצור את הבוטים' : 'להפעיל את הבוטים', false, () => { B.on = !B.on; draw(true); }),
      chip('שניים על אותו מקום', false, () => { const t = demoRace(); toast(t || 'אין עכשיו משמרת מתאימה. פתח שבוע או הוסף משמרת.'); loadTeam(); }),
      me && !isTop(me.role) ? chip('שבוט יקדים אותי', B.sneak, () => { B.sneak = !B.sneak; draw(true); if (B.sneak) toast('עכשיו לחץ "אני רוצה לעבוד". בוט ילחץ רגע לפניך.'); }) : null,
      me && me.role !== 'dev' ? chip('לנסות לעשות מה שאסור לי', false, demoSteal) : null,
      chip('טלפון חדש מנסה להיכנס', false, () => { const p = me && !isTop(me.role) ? me : oneOf(B.people.filter((x) => x.bot && x.active)); if (p) { demoNewPhone(p); toast(`טלפון חדש של ${p.name} מחכה לאישור`); } }),
      chip('מדריך התקנה: סמסונג', false, () => openGuide('android', true)), chip('מדריך התקנה: אייפון', false, () => openGuide('iphone', true)))));
}

/* ---------- start and end ---------- */
function leaveDemo() { history.replaceState(null, '', location.pathname); location.reload(); }
function startDemo() {
  const add = (name, role, she) => { const p = { id: demoId(), name, role, she, bot: role === 'worker', active: true, code: demoCode(role) }, token = demoToken(); B.people.push(p); B.mine[p.id] = token; B.devices.push({ id: demoId(), person: p.id, token, label: role === 'worker' ? 'טלפון של בוט' : 'הטלפון הזה', status: 'ok' }); return p; };
  const dev = add('המתכנת', 'dev'); add('אבא', 'manager'); const bots = [['דנה', true], ['רון', false], ['מאיה', true], ['עומר', false], ['ליאת', true], ['תומר', false]].map(([n, she]) => add(n, 'worker', she));
  const now = weekOf(today()), next = addDays(now, 7), fill = (week) => { for (let i = 0; i < 6; i++) for (const [starts, ends, title, need] of i === 5 ? [['08:00', '14:00', 'בוקר', 1]] : [['08:00', '16:00', 'בוקר', 2], ['16:00', '23:00', 'ערב', i % 2 ? 1 : 2]]) B.shifts.push({ id: demoId(), week, day: addDays(week, i), starts, ends, title, need }); };
  /* This week is finished and closed, the next one is open, and the one after it waits for the manager. */
  B.weeks[now] = 'locked'; fill(now); B.shifts.forEach((s, i) => { for (let j = 0; j < s.need; j++) B.picks.push({ shift: s.id, person: bots[(i * 2 + j) % 6].id }); });
  for (let n = 14; n > 5; n--) B.backups.push({ n: ++B.n, day: addDays(today(), -n), kind: 'daily', time: '23:07', data: demoSnap() });
  B.weeks[next] = 'open'; fill(next);
  const open = choosable();
  for (let n = 5; n > 0; n--) { demoTake(open[(5 - n) * 2].id, bots[n].id, false); B.backups.push({ n: ++B.n, day: addDays(today(), -n), kind: 'daily', time: '23:07', data: demoSnap() }); }
  B.backups.push({ n: ++B.n, day: today(), kind: 'daily', time: demoNow().slice(11), data: demoSnap() });
  /* Made-up hours and wages: the older days are already on the pretend server, and the last three are only "on the phone". */
  const rates = [4500, 5000, 4500, 5500, 4800, 5000], on = (n) => [bots[n % 6], bots[(n * 2 + 1) % 6]].filter((p, i, l) => l.indexOf(p) === i);
  for (let n = 45; n > 3; n--) { const day = addDays(today(), -n); if (dateOf(day).getDay() === 6) continue;
    const list = on(n), amount = 20000 + n % 5 * 5000; B.tips.push({ shift: `old${n}`, day, place: 'בית קפה לדוגמה', amount });
    list.forEach((p, i) => B.hours.push({ source: `old${n}/${i}`, shift: `old${n}`, person: p.id, name: p.name, place: 'בית קפה לדוגמה', day, min: 300 + (n + i) % 4 * 30, rate: rates[bots.indexOf(p)], tip: n > 6 ? Math.floor(amount / list.length) : null })); }
  state = clean({ workers: [...bots.slice(0, 3).map((p, i) => ({ id: `w${i}`, name: p.name, rate: rates[i] / 100 })), { id: 'w9', name: 'אבי', rate: 45 }], places: [{ id: 'p0', name: 'בית קפה לדוגמה', note: '' }],
    shifts: [3, 2, 1].map((n) => ({ id: `new${n}`, date: addDays(today(), -n), placeId: 'p0', tip: 200 + n * 50, rows: [{ id: `new${n}a`, workerId: `w${n - 1}`, min: 330, rate: rates[n - 1] / 100 }, { id: `new${n}b`, workerId: 'w9', min: 300, rate: 45 }] })) });
  B.groups = [{ id: demoId(), name: 'צוות בוקר', leader: bots[1].id, members: [bots[0].id, bots[2].id, bots[3].id], shifts: true, hours: true, wages: false }]; demoRanks();
  B.news = ['הבוטים מתחילים לבחור...']; T.week = next; T.anyway = true;
  document.documentElement.classList.add('demo');
  document.body.prepend(h('div', { id: 'strip', role: 'note' }, h('b', {}, 'מצב בדיקה – הכל מזויף'), h('button', { onclick: leaveDemo }, 'צא ממצב בדיקה')));
  write(KEY_TEAM, B.mine[dev.id]); B.asking = dev.id;
  showTeam(); demoNewPhone(bots[3]);
  setInterval(demoTick, 5000);
}
