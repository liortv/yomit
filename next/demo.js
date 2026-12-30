'use strict';
/* מצב בדיקה: a ready world of made-up people, workers that choose by themselves, and a pretend server that lives only in the memory
   of this page. It follows the same rules as server/setup.sql. It opens only from the screen of the dev.
   Before it opens, the real server is asked one thing: does this phone belong to the dev (demoAllowed). After that, while DEMO is true,
   nothing is read from the phone's storage, nothing is written to it, and nothing is sent anywhere:
   read() and write() use FAKE, the hours are never opened, and fetch is switched off. */
const DEMO = location.hash === '#demo';
/* The folder try/ is the second icon of the dev, for the test user. It is the same app, but everything it keeps on the phone has other names,
   so it never reads or changes what the regular icon keeps, even if the phone gives both icons the same storage. */
const TRY = /\/try\/(index\.html)?$/.test(location.pathname), keyOf = (key) => (TRY ? key.replace(/^yomit\./, 'yomit.try.') : key);
const FAKE = new Map();
const B = { people: [], devices: [], weeks: {}, shifts: [], picks: [], backups: [], hours: [], tips: [], groups: [], places: [], reports: [], chats: [], knocks: [], back: null, mine: {}, stopped: false, on: true, sneak: false, tools: false, news: [], n: 0, last: {}, gone: false, timer: 0 };
let realFetch = window.fetch.bind(window);
if (DEMO) window.fetch = () => Promise.reject(new TypeError('demo'));

const demoToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const demoId = () => `d${++B.n}`;
const demoCode = (role) => { const abc = isTop(role) ? '23456789abcdefghjklmnpqrstuvwxyz' : '0123456789'; return Array.from(crypto.getRandomValues(new Uint32Array(isTop(role) ? 12 : 9)), (x) => abc[x % abc.length]).join(''); };
const demoNow = () => { const d = new Date(); return `${isoOf(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const samePerson = (a, b) => tidy(a, 80).toLowerCase() === tidy(b, 80).toLowerCase();
const personOf = (id) => B.people.find((p) => p.id === id);
const demoTag = (p) => (p.active && B.people.some((x) => x !== p && x.active && samePerson(x.name, p.name)) ? B.people.indexOf(p) + 1 : null);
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
  if (B.picks.some((k) => k.person === person && B.shifts.find((x) => x.id === k.shift).day === s.day) || B.hours.some((x) => x.person === person && x.day === s.day)) return { error: 'twice' };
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
function demoKnock(person, device) { B.knocks.unshift({ person, device, n: 1, at: demoNow(), fresh: true }); demoHot(); }
const demoHot = () => { T.knocks = new Set(B.knocks.filter((k) => k.fresh && personOf(k.person)?.active).map((k) => k.person)).size; };
const DEMO_ALL = {
  login({ p_name, p_code, p_token, p_label }) {
    const code = p_code.toLowerCase().replace(/[^0-9a-z]/g, ''), p = B.people.find((x) => x.active && x.code === code);
    if (!p || (!isTop(p.role) && !samePerson(p.name, p_name))) return { error: 'wrong' };
    if (B.stopped && p.role !== 'dev') return { error: 'stopped' };
    if (B.devices.some((d) => d.token === p_token)) return { error: 'again' };
    if (B.devices.some((d) => d.person === p.id && d.status === 'ok')) { demoKnock(p.id, p_label); return { error: 'busy' }; }
    B.devices.push({ id: demoId(), person: p.id, token: p_token, label: p_label, status: 'ok' });
    B.mine[p.id] = p_token;
    return { status: 'ok', name: p.name, role: p.role };
  },
  logout(args, d) { if (d) { d.status = 'off'; if (B.mine[d.person] === d.token) delete B.mine[d.person]; } return { ok: true }; },
  state({ p_week, p_app }, d) {
    const p = d && personOf(d.person);
    if (!p?.active || d.status === 'off') return { error: 'out' };
    if (B.stopped && p.role !== 'dev') return { error: 'stopped' };
    d.app = p_app; const boss = isTop(p.role), week = weekOf(p_week || today()), state = B.weeks[week], shown = boss || (state && state !== 'draft');
    const who = (k) => ({ name: personOf(k.person).name, tag: demoTag(personOf(k.person)), mine: k.person === p.id, ...(boss ? { id: k.person } : {}) });
    return { status: 'ok', me: { name: p.name, role: p.role }, now: demoNow(), week, state: shown && state ? state : 'none',
      open: Object.keys(B.weeks).filter((w) => B.weeks[w] === 'open' && w >= weekOf(today())).sort(),
      shifts: shown ? B.shifts.filter((s) => s.week === week).sort((a, b) => (a.day + a.starts).localeCompare(b.day + b.starts)).map((s) => ({ id: s.id, day: s.day, starts: s.starts, ends: s.ends, title: s.title, need: s.need, past: started(s), who: inside(s).map(who) })) : [],
      ...(p.role === 'dev' ? { dev: { server: NEED_SERVER, stopped: B.stopped, back: B.back, allow: demoLet(), visit: demoNow(), backup: demoNow(), phones: B.devices.filter((y) => y.status === 'ok').map((y) => ({ name: personOf(y.person).name, role: personOf(y.person).role, label: y.label, app: y.app || VERSION - (y.id.length % 2) })) } } : {}),
      ...(boss ? { groups: B.groups.map((g) => ({ ...g, members: [...g.members] })), people: B.people.filter((x) => x.active).sort((a, b) => RANKS.indexOf(a.role) - RANKS.indexOf(b.role)).map((x) => ({ id: x.id, name: x.name, num: B.people.indexOf(x) + 1, tag: demoTag(x), role: x.role, mine: x.id === p.id, phone: x.role === 'dev' && p.role !== 'dev' ? null : B.devices.findLast((y) => y.person === x.id && y.status === 'ok')?.label || null })) } : {}) };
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
const demoLet = () => B.allow || { all: VERSION, manager: VERSION };
/* The talk about a message: only the dev and whoever wrote it. */
const demoTalk = (report) => B.chats.filter((c) => c.report === report), demoSide = (me, report) => { const x = B.reports.find((y) => y.id === report); return !x ? null : me.role === 'dev' ? (x.person === me.id ? null : 'dev') : x.person === me.id ? 'sender' : null; };
const DEMO_WORKER = {
  report_add({ p_id, p_text, p_app }, me) { if (!B.reports.some((x) => x.id === p_id)) B.reports.unshift({ id: p_id, person: me.id, text: p_text, app: p_app, at: demoNow(), state: 'new', [me.role]: true }); return { ok: true }; },
  reports(args, me) { const all = isTop(me.role); return { ok: true, all, can: me.role === 'dev', list: B.reports.filter((x) => all || x.person === me.id).map((x) => ({ id: x.id, at: x.at, app: x.app, text: x.text, state: x.state, mine: x.person === me.id, name: all ? personOf(x.person).name : null, role: all ? personOf(x.person).role : null, fresh: all && !x[me.role], chat: demoSide(me, x.id) ? { n: demoTalk(x.id).length, wait: demoTalk(x.id).filter((c) => !c.seen && c.dev !== (me.role === 'dev')).length } : null })) }; },
  chat({ p_report }, me) { const side = demoSide(me, p_report); if (!side) return { error: 'private' }; for (const c of demoTalk(p_report)) if (c.dev !== (side === 'dev')) c.seen = true; return { ok: true, list: demoTalk(p_report).map(({ dev, report, ...c }) => ({ ...c, mine: dev === (side === 'dev') })) }; },
  chat_add({ p_id, p_report, p_text }, me) { const side = demoSide(me, p_report); if (!side) return { error: 'private' }; if (!B.chats.some((c) => c.id === p_id)) B.chats.push({ id: p_id, report: p_report, dev: side === 'dev', text: p_text, at: demoNow(), seen: false }); return { ok: true }; },
  pick({ p_shift }, me) { if (B.sneak) demoSneak(p_shift, me.id); return demoTake(p_shift, me.id, false); },
  unpick: ({ p_shift }, me) => demoDrop(p_shift, me.id),
  /* Who gets which row. On the real server the database itself does this. */
  pay({ p_month }, me) {
    const m = p_month.slice(0, 7), boss = isTop(me.role), hours = demoLed(me, 'hours'), wages = demoLed(me, 'wages');
    return { ok: true, role: me.role, month: `${m}-01`, viewers: B.groups.filter((g) => g.leader && g.hours && g.members.includes(me.id)).map((g) => ({ name: personOf(g.leader).name, hours: true, wages: g.wages })),
      rows: B.hours.filter((x) => x.day.startsWith(m) && (boss || x.person === me.id || hours.has(x.person))).sort((a, b) => a.day.localeCompare(b.day)).map(({ source, at, ...x }) => ({ id: source, ...x, ...(boss ? { source } : {}), ...(x.added ? { undo: Date.now() - at < 864e5 } : {}), mine: x.person === me.id, ...(boss || x.person === me.id || wages.has(x.person) ? {} : { rate: null, tip: null }) })),
      tips: boss ? B.tips.filter((t) => t.day.startsWith(m) && t.amount) : [] };
  },
  /* The same for any dates. A leader gets only their own here. */
  span({ p_from, p_to }, me) {
    const boss = isTop(me.role), now = (x) => x.day >= p_from && x.day <= p_to;
    return { ok: true, role: me.role, from: p_from, to: p_to, viewers: DEMO_WORKER.pay({ p_month: p_from }, me).viewers, rows: B.hours.filter((x) => now(x) && (boss || x.person === me.id)).sort((a, b) => a.day.localeCompare(b.day)).map(({ source, at, ...x }) => ({ id: source, ...x, ...(boss ? { source } : {}), ...(x.added ? { undo: Date.now() - at < 864e5 } : {}), mine: x.person === me.id })), tips: boss ? B.tips.filter((t) => now(t) && t.amount) : [] };
  },
  team({ p_week }, me) {
    const groups = B.groups.filter((g) => isTop(me.role) || g.leader === me.id), can = isTop(me.role) ? new Set(groups.flatMap((g) => g.members)) : demoLed(me, 'shifts');
    return { ok: true, role: me.role, groups: groups.map(({ leader, ...g }) => ({ ...g, members: g.members.map((id) => ({ id, name: personOf(id).name })) })),
      shifts: B.shifts.filter((s) => s.week === weekOf(p_week)).sort((a, b) => (a.day + a.starts).localeCompare(b.day + b.starts)).flatMap((s) => inside(s).filter((k) => can.has(k.person)).map((k) => ({ person: k.person, day: s.day, starts: s.starts, ends: s.ends, title: s.title }))) };
  },
};
/* A shift that the worker adds, like on the real server. */
Object.assign(DEMO_WORKER, {
  add_places: () => ({ ok: true, list: B.places.filter((x) => !x.gone).map((x) => ({ id: x.id, name: x.name })) }),
  shift_add({ p_id, p_day, p_place, p_min, p_starts, p_ends }, me) {
    if (isTop(me.role)) return { error: 'rank' };
    const at = (t) => +t.slice(0, 2) * 60 + +t.slice(3), min = p_starts && p_ends ? (at(p_ends) - at(p_starts) + 1440) % 1440 : p_min, source = `w${p_id}/r`; if (!goodDate(p_day) || !(min >= 1 && min <= 1440)) return { error: 'bad' };
    if (p_day > today() || p_day < addDays(today(), -90)) return { error: 'day' };
    if (B.hours.some((x) => x.source === source)) return { ok: true }; if (B.hours.some((x) => x.person === me.id && x.day === p_day)) return { error: 'twice' };
    const last = B.hours.filter((x) => x.person === me.id && x.rate).sort((a, b) => b.day.localeCompare(a.day))[0];
    B.hours.push({ source, at: Date.now(), shift: `w${p_id}`, person: me.id, name: me.name, place: B.places.find((x) => x.id === p_place)?.name || '', day: p_day, min, rate: last?.rate || 0, tip: null, added: true, late: p_day < today(), ...(p_starts ? { starts: p_starts, ends: p_ends } : {}) }); return { ok: true };
  },
  shift_cancel({ p_hour }, me) { const x = B.hours.find((y) => y.source === p_hour && y.added && (y.person === me.id || isTop(me.role))); if (!x) return { error: 'gone' }; B.hours = B.hours.filter((y) => y !== x); return { ok: true }; },
});
const demoTwice = (x, not) => B.hours.some((y) => y.person && y.person === x.person && y.day === x.day && y.source !== x.source && !not.includes(y.source));
const demoShape = (shift) => JSON.stringify([B.tips.find((t) => t.shift === shift)?.amount, B.hours.filter((x) => x.shift === shift).map((x) => [x.source, x.min, x.person]).sort()]);
const DEMO_BOSS = {
  added: () => ({ ok: true, rows: [] }),
  hours_save({ p_rows, p_tips, p_remove }) {
    const two = p_rows.filter((x) => { const old = B.hours.find((y) => y.source === x.source); return !(old && old.person === x.person && old.day === x.day) && demoTwice(x, p_remove); }); if (two.length) return { error: 'twice', list: two.map((x) => ({ name: x.name, day: x.day })) };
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
    B.weeks[p_to] ||= 'draft'; B.shifts.push(...list.map((s) => ({ ...s, id: demoId(), set: false, week: p_to, day: addDays(s.day, days) }))); return { ok: true };
  },
  person_add({ p_name, p_code = true }) {
    const name = tidy(p_name, 40);
    if (!name) return { error: 'bad' };
    if (B.people.some((p) => p.active && samePerson(p.name, name))) return { error: 'name' };
    const p = { id: demoId(), name, role: 'worker', active: true, code: p_code ? demoCode('worker') : null };
    B.people.push(p); return { ok: true, id: p.id, num: B.people.length, name, ...(p_code ? { code: p.code } : {}) };
  },
  person_name({ p_person, p_name }, me) {
    const p = personOf(p_person), name = tidy(p_name, 40); if (!p?.active) return { error: 'gone' };
    if (p.role === 'dev' && me.role !== 'dev') return { error: 'rank' };
    if (!name) return { error: 'bad' };
    if (B.people.some((x) => x !== p && x.active && samePerson(x.name, name))) return { error: 'name' };
    p.name = name; for (const x of B.hours) if (x.person === p.id) x.name = name; return { ok: true };
  },
  person_merge({ p_from, p_to, p_sure }, me) {
    const f = personOf(p_from), t = personOf(p_to); if (!f?.active || !t?.active) return { error: 'gone' };
    if (f === t) return { error: 'bad' }; if (isTop(f.role) || (t.role === 'dev' && me.role !== 'dev')) return { error: 'rank' };
    if (!p_sure && B.hours.some((x) => x.person === f.id && B.hours.some((y) => y.person === t.id && y.shift === x.shift))) return { error: 'both' };
    let n = 0; for (const x of B.hours) if (x.person === f.id) { x.person = t.id; x.name = t.name; n++; }
    B.picks = B.picks.filter((k) => k.person !== f.id || !B.picks.some((o) => o.shift === k.shift && o.person === t.id)); for (const k of B.picks) if (k.person === f.id) k.person = t.id;
    for (const g of B.groups) { if (g.leader === f.id) g.leader = isTop(t.role) ? null : t.id; if (g.members.includes(f.id)) g.members = [...new Set(g.members.map((id) => (id === f.id ? t.id : id)))].filter((id) => !isTop(personOf(id).role)); g.members = g.members.filter((id) => id !== g.leader); }
    f.active = false; for (const d of B.devices) if (d.person === f.id) d.status = 'off'; demoRanks(); return { ok: true, n, name: t.name };
  },
  hour_fix({ p_hour, p_min, p_day, p_person, p_rate }) {
    const x = B.hours.find((y) => y.source === p_hour), p = p_person ? personOf(p_person) : null; if (!x || (p_person && !p?.active)) return { error: 'gone' };
    if ((p_day && p_day !== x.day) || (p && p.id !== x.person)) { const all = B.hours.filter((y) => y.shift === x.shift).map((y) => ({ ...y, day: p_day || y.day, person: y === x && p ? p.id : y.person })); if (all.some((y) => demoTwice(y, all.map((z) => z.source)))) return { error: 'twice' }; }
    if (p_rate && !x.rate) x.rate = p_rate; if (p_min && p_min !== x.min) { delete x.starts; delete x.ends; }
    if (p && p.id !== x.person) { if (B.hours.some((y) => y !== x && y.shift === x.shift && y.person === p.id)) return { error: 'inside' }; x.person = p.id; x.name = p.name; }
    if (p_min) x.min = p_min; if (p_day) for (const y of [...B.hours, ...B.tips]) if (y.shift === x.shift) y.day = p_day; return { ok: true };
  },
  fixes: () => ({ ok: true, merged: {}, names: {}, rows: [] }),
  group_save({ p_id, p_name, p_leader, p_members, p_shifts, p_hours, p_wages }) {
    const name = tidy(p_name, 40); if (!name) return { error: 'bad' };
    if ((p_leader && (!personOf(p_leader)?.active || isTop(personOf(p_leader).role))) || p_members.includes(p_leader) || p_members.some((id) => !personOf(id)?.active || personOf(id).role !== 'worker')) return { error: 'rank' };
    let g = B.groups.find((x) => x.id === p_id); if (!g) { if (p_id) return { error: 'gone' }; g = { id: demoId() }; B.groups.push(g); }
    Object.assign(g, { name, leader: p_leader, members: [...p_members], shifts: p_shifts, hours: p_hours || p_wages, wages: p_wages }); demoRanks(); return { ok: true, id: g.id };
  },
  group_remove({ p_id }) { B.groups = B.groups.filter((g) => g.id !== p_id); demoRanks(); return { ok: true }; },
  /* Everyone in the test world and nobody else. The real people are not here, and these are not in the real list. */
  places: () => ({ ok: true, list: B.places.map((x) => ({ ...x })) }),
  place_save({ p_id, p_name, p_note, p_gone }) {
    const name = tidy(p_name), x = B.places.find((y) => y.id === p_id); if (!name) return { error: 'bad' };
    if (!p_gone && B.places.some((y) => y !== x && !y.gone && samePerson(y.name, name))) return { error: 'place' };
    const y = x || { id: demoId() }; if (!x) { if (p_id) return { error: 'gone' }; B.places.push(y); } Object.assign(y, { name, note: tidy(p_note, 120), gone: p_gone }); return { ok: true, id: y.id };
  },
  reports_seen(args, me) { for (const x of B.reports) x[me.role] = true; return { ok: true }; },
  users(args, me) {
    const on = B.people.filter((p) => p.active), n = (r) => on.filter((p) => p.role === r).length;
    return { ok: true, role: me.role, count: { dev: n('dev'), manager: n('manager'), leader: n('leader'), worker: n('worker'), all: on.length },
      people: [...on].sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ id: p.id, name: p.name, num: B.people.indexOf(p) + 1, tag: demoTag(p), coded: !!p.code, role: p.role, mine: p.id === me.id, code: isTop(p.role) ? null : p.code, phone: p.role === 'dev' && me.role !== 'dev' ? null : B.devices.find((d) => d.person === p.id && d.status === 'ok')?.label || null,
        groups: B.groups.filter((g) => g.leader === p.id || g.members.includes(p.id)).map((g) => ({ name: g.name, leader: personOf(g.leader)?.name || null })) })) };
  },
  release({ p_person }, me) {
    const p = personOf(p_person); if (!p?.active) return { error: 'gone' };
    if (isTop(p.role) && me.role !== 'dev') return { error: 'rank' };
    for (const d of B.devices) if (d.person === p.id) d.status = 'off'; return { ok: true };
  },
  person_code({ p_person, p_token, p_code }, me) {
    const p = personOf(p_person); if (!p?.active) return { error: 'gone' };
    if (isTop(p.role) && me.role !== 'dev') return { error: 'rank' };
    if (p_code && me.role !== 'dev') return { error: 'dev' };
    if (isTop(p.role) && !demoStrong(p_code)) return { error: 'weak' };
    if (p_code && B.people.some((x) => x !== p && x.active && x.code === p_code)) return { error: 'taken' };
    p.code = p_code || demoCode(p.role);
    for (const d of B.devices) if (d.person === p.id && d.token !== p_token) d.status = 'off';
    return { ok: true, name: p.name, role: p.role, ...(isTop(p.role) ? {} : { code: p.code }) };
  },
  person_remove({ p_person }, me) {
    const p = personOf(p_person); if (!p?.active) return { error: 'gone' };
    if (p.role === 'dev' || (p.role === 'manager' && me.role !== 'dev')) return { error: 'rank' };
    p.active = false; demoRanks(); for (const d of B.devices) if (d.person === p.id) d.status = 'off';
    B.picks = B.picks.filter((k) => k.person !== p.id || started(B.shifts.find((s) => s.id === k.shift))); return { ok: true };
  },
  backups: () => ({ ok: true, list: [...B.backups].sort((a, b) => b.day.localeCompare(a.day) || b.n - a.n).map((b) => { const x = JSON.parse(b.data); return { id: b.n, day: b.day, kind: b.kind, time: b.time, shifts: x.shifts.length, picks: x.picks.length }; }) }),
  restore({ p_backup }) {
    const b = B.backups.find((x) => x.n === p_backup); if (!b) return { error: 'gone' };
    B.backups.push({ n: ++B.n, day: today(), kind: 'before', time: demoNow().slice(11), data: demoSnap() });
    const x = JSON.parse(b.data); B.weeks = x.weeks; B.shifts = x.shifts;
    B.picks = x.picks.filter((k) => personOf(k.person)?.active); return { ok: true };
  },
};
const demoStrong = (c) => !!c && c.length >= 10 && /[a-z]/.test(c) && /\d/.test(c) && new Set(c).size >= 6;
const DEMO_DEV = {
  crashes: () => ({ ok: true, list: [] }),
  /* The bots are not real phones, so two of them are shown as if they are open now. */
  online({ p_token }) { const me = B.devices.find((d) => d.token === p_token).person; return { ok: true, list: B.people.filter((p) => p.active && (p.id === me || !isTop(p.role))).slice(0, 3).map((p) => ({ name: p.name, role: p.role, label: B.devices.findLast((d) => d.person === p.id && d.status === 'ok')?.label || 'אנדרואיד', mine: p.id === me })) }; },
  watch() { return { ok: true, people: B.people.filter((p) => p.active).map((p) => { const y = B.devices.findLast((x) => x.person === p.id && x.status === 'ok') || B.devices.findLast((x) => x.person === p.id); return { id: p.id, app: y ? y.app || VERSION - (B.people.indexOf(p) % 4 === 3 ? 1 : 0) : null, on: y?.status === 'ok', seen: y ? demoNow() : null, until: 1, knocks: B.knocks.filter((k) => k.person === p.id).map(({ person, ...k }) => k) }; }) }; },
  watch_seen({ p_person }) { for (const k of B.knocks) if (k.person === p_person) k.fresh = false; demoHot(); return { ok: true }; },
  power({ p_stop, p_back = null }) { B.stopped = p_stop; B.back = p_stop ? p_back : null; return { ok: true, stopped: p_stop, back: B.back }; },
  allow({ p_who, p_version }) { B.allow = p_who === 'all' ? { all: p_version, manager: p_version } : { all: demoLet().all, manager: Math.max(p_version, demoLet().all) }; return { ok: true, ...B.allow }; },
  report_state({ p_id, p_state }) { const x = B.reports.find((r) => r.id === p_id); if (!x) return { error: 'gone' }; x.state = p_state; return { ok: true }; },
  manager_set({ p_person, p_code }) {
    const p = personOf(p_person); if (!p?.active) return { error: 'gone' };
    if (isTop(p.role)) return { error: 'rank' };
    if (!demoStrong(p_code)) return { error: 'weak' };
    for (const x of B.people) if (x.role === 'manager') x.role = 'worker';
    p.role = 'manager'; p.code = p_code; demoRanks(); return { ok: true, name: p.name, role: p.role };
  },
};
async function demoCall(fn, args) {
  await new Promise((r) => setTimeout(r, 180));
  const d = B.devices.find((x) => x.token === args.p_token), me = d?.status === 'ok' && personOf(d.person)?.active ? personOf(d.person) : null;
  if (Object.hasOwn(DEMO_ALL, fn)) return DEMO_ALL[fn](args, d);
  if (B.stopped && me?.role !== 'dev') return { error: 'stopped' };
  if (Object.hasOwn(DEMO_WORKER, fn)) return me ? DEMO_WORKER[fn](args, me) : { error: 'out' };
  if (Object.hasOwn(DEMO_DEV, fn)) return me?.role === 'dev' ? DEMO_DEV[fn](args) : { error: 'dev' };
  return isTop(me?.role) ? DEMO_BOSS[fn](args, me) : { error: 'manager' };
}

/* ---------- the workers that are not real ---------- */
const demoMe = () => B.devices.find((d) => d.token === read(KEY_TEAM))?.person || B.asking;
const botsFree = () => B.people.filter((p) => p.bot && p.active && p.id !== demoMe());
const canTake = (s) => botsFree().filter((p) => !inside(s).some((k) => k.person === p.id) && !clash(s, p.id) && !B.picks.some((k) => k.person === p.id && B.shifts.find((x) => x.id === k.shift).day === s.day) && !B.hours.some((x) => x.person === p.id && x.day === s.day));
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
    s = choosable().find((x) => !x.set && inside(x).some((k) => botsFree().some((p) => p.id === k.person)) && canTake(x).length);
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
  const dice = Math.random(), few = (p) => B.picks.filter((k) => k.person === p.id && choosable().some((s) => s.id === k.shift)).length < 6;
  const free = choosable().filter((s) => inside(s).length < s.need && canTake(s).some(few));
  if (dice < .25 && demoRace()) { /* told already */ }
  else if (free.length && dice < .9) {
    const s = oneOf(free), p = oneOf(canTake(s).filter(few)); demoTake(s.id, p.id, false);
    news(`${say(p, 'בחר', 'בחרה')} את ${shiftName(s)}.${inside(s).length >= s.need ? ' המשמרת מלאה וננעלה.' : ''}`);
  } else {
    const k = oneOf(B.picks.filter((x) => botsFree().some((p) => p.id === x.person) && choosable().some((s) => s.id === x.shift && !s.set))); if (!k) return;
    demoDrop(k.shift, k.person); news(`${say(personOf(k.person), 'ביטל', 'ביטלה')} את ${shiftName(B.shifts.find((s) => s.id === k.shift))}. התפנה מקום.`);
  }
  if (!T.busy) loadTeam();
}

/* Someone who tries to be clever. It asks the pretend server the same questions that a real thief would ask. */
async function demoSteal() {
  const me = personOf(demoMe()), t = teamToken(), led = demoLed(me), month1 = { p_token: t, p_month: `${today().slice(0, 7)}-01` }, rows = [];
  const row = (text, good) => rows.push(h('div', { class: `line proof ${good ? '' : 'bad'}` }, h('span', {}, text), h('b', {}, good ? '✓ נחסם' : '✗ נכשל')));
  const other = B.people.find((p) => p.bot && p.active && p.role === 'worker' && p.id !== me.id && !led.has(p.id)), dev = B.people.find((p) => p.role === 'dev');
  let end; const talk1 = B.reports.find((x) => x.person !== me.id); if (talk1) row('לקרוא צ\'אט של מישהו אחר עם המתכנת', (await call('chat', { p_token: t, p_report: talk1.id })).error);
  if (me.role === 'manager') {
    row('למנות מנהל אחר', (await call('manager_set', { p_token: t, p_person: other.id })).error);
    row('להחליף את הקוד של המתכנת', (await call('person_code', { p_token: t, p_person: dev.id })).error);
    row('להסיר את המתכנת', (await call('person_remove', { p_token: t, p_person: dev.id })).error);
    row('לנתק את המכשיר של המתכנת', (await call('release', { p_token: t, p_person: dev.id })).error);
    row('לעצור את האפליקציה', (await call('power', { p_token: t, p_stop: false })).error);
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
    row('לראות את כל המשתמשים והקודים', (await call('users', { p_token: t })).error);
    row('לראות אזהרות על ניסיונות כניסה', (await call('watch', { p_token: t })).error);
    row('לנתק מכשיר של מישהו אחר', (await call('release', { p_token: t, p_person: other.id })).error);
    row('לעצור את האפליקציה', (await call('power', { p_token: t, p_stop: false })).error);
    row('להפוך למנהל', (await call('manager_set', { p_token: t, p_person: me.id })).error);
    const mine = has.filter((x) => x.mine).length;
    end = got.error ? 'הטלפון הזה לא מחובר, ולכן לא קיבל כלום.' : `השרת החזיר ${mine} שורות של ${me.name}${me.role === 'leader' ? ` ו-${has.length - mine} שורות של הקבוצה` : ''}, ושום דבר אחר.`;
  }
  const win = sheet(`${me.name} (${RANK[me.role]}) מנסה לרמות`, h('div', {}, rows, h('p', {}, end), h('button', { class: 'btn plain', onclick: () => win.close() }, 'סגירה')));
}
/* ---------- being someone else ---------- */
function demoBe(person, token = B.mine[person.id]) {
  /* No codes here: whoever has no phone in the app right now, like a new worker or someone who left, simply gets one. */
  if (!B.devices.some((d) => d.token === token && d.status !== 'off')) {
    token = demoToken(); for (const d of B.devices) if (d.person === person.id && d.status === 'ok') d.status = 'off';
    B.mine[person.id] = token; B.devices.push({ id: demoId(), person: person.id, token, label: 'הטלפון הזה', status: 'ok' });
  }
  B.last[person.role] = person.id;
  write(KEY_TEAMLINK, null); write(KEY_NEWTOKEN, null); write(KEY_TEAM, token);
  T.data = null; T.note = ''; T.offline = ''; B.asking = person.id; B.sneak = false;
  draw(true); loadTeam();
}
/* Looking as someone else is a step too, so back returns to whoever it was before. */
function demoLook(person, token) {
  const was = personOf(demoMe()), old = read(KEY_TEAM), y = window.scrollY; if (was === person && old && (token || B.mine[person.id]) === old) return;
  const layer = { screen: true, back: () => { dropLayer(layer); if (was?.active) demoBe(was, old || undefined); window.scrollTo(0, y); } };
  layers.push(layer); sync(); demoBe(person, token);
}
/* Someone tries a code that is already connected on another phone. */
async function demoNewPhone(person) {
  const r = await call('login', { p_name: person.name, p_code: person.code, p_token: demoToken(), p_label: 'סמסונג' });
  news(`מישהו ניסה להיכנס עם הקוד של ${person.name} ממכשיר שני. ${r.error ? 'הוא לא נכנס.' : 'הוא נכנס, כי המכשיר הקודם שוחרר.'}`); toast(r.error ? why(r.error) : 'הקוד היה פנוי, והמכשיר השני נכנס');
}
const RANK_CAN = { dev: 'רואה הכול, ורק הוא ממנה מנהל', manager: 'רואה ומשנה הכול', leader: 'רואה רק את הקבוצה שלו', worker: 'רואה רק את עצמו' };
function demoPanel() {
  const me = personOf(demoMe()), chip = (text, on, press) => h('button', { 'aria-pressed': String(on), onclick: press }, text);
  newsBox.el = h('ul', { class: 'news', 'aria-live': 'off' }, B.news.map((t) => h('li', {}, t)));
  const of = (rank) => B.people.filter((p) => p.active && p.role === rank), role = me?.role, group = (p) => B.groups.find((g) => g.leader === p.id || g.members.includes(p.id))?.name;
  const as = (rank, text) => h('button', { class: 'btn', 'aria-pressed': String(role === rank), onclick: () => { const l = of(rank), p = l.find((x) => x.id === B.last[rank]) || l[0]; if (p) demoLook(p); else toast('אין עכשיו ראש צוות. המנהל בוחר אותו ב"קבוצות וראשי צוות".'); } }, text);
  return h('section', { class: 'card glass demo-card' }, h('h2', {}, 'עולם הבדיקה'),
    as('manager', 'תראה לי בתור מנהל'), as('leader', 'תראה לי בתור ראש צוות'), as('worker', 'תראה לי בתור עובד'), role === 'dev' ? null : as('dev', 'חזרה למסך המתכנת'),
    me ? h('p', { class: 'rank' }, `עכשיו אתה רואה מה ש${me.name} רואה. ${RANK[role]}: ${RANK_CAN[role]}.`) : null,
    role === 'leader' || role === 'worker' ? h('div', { class: 'chips' }, of(role).map((p) => chip(group(p) ? `${p.name}, ${group(p)}` : p.name, me.id === p.id, () => demoLook(p)))) : null,
    h('h2', { class: 'gap' }, 'מה הבוטים עושים'), newsBox.el,
    h('details', { open: B.tools, ontoggle: (e) => { B.tools = e.target.open; } }, h('summary', {}, 'דברים לנסות'), h('div', { class: 'chips' }, chip(B.on ? 'לעצור את הבוטים' : 'להפעיל את הבוטים', false, () => { B.on = !B.on; draw(true); }),
      chip('שניים על אותו מקום', false, () => { const t = demoRace(); toast(t || 'אין עכשיו משמרת מתאימה. פתח שבוע או הוסף משמרת.'); loadTeam(); }),
      me && !isTop(me.role) ? chip('שבוט יקדים אותי', B.sneak, () => { B.sneak = !B.sneak; draw(true); if (B.sneak) toast('עכשיו לחץ "אני רוצה לעבוד". בוט ילחץ רגע לפניך.'); }) : null,
      me && me.role !== 'dev' ? chip('לנסות לעשות מה שאסור לי', false, demoSteal) : null,
      chip('מכשיר שני עם אותו קוד', false, () => { const p = me && !isTop(me.role) ? me : oneOf(B.people.filter((x) => x.bot && x.active)); if (p) demoNewPhone(p); }),
      chip('מדריך התקנה: סמסונג', false, () => openGuide('android', true)), chip('מדריך התקנה: אייפון', false, () => openGuide('iphone', true)))),
    h('button', { class: 'btn danger', onclick: demoWipe }, 'מחק את כל הבדיקה'));
}

/* ---------- start and end ---------- */
/* Back to the screen it was opened from, which is the step before this page in the history. If there is no such step, the app simply opens. */
function leaveDemo() {
  const plain = () => { sessionStorage.removeItem(KEY_RETURN); history.replaceState(null, '', location.pathname); location.reload(); };
  if (sessionStorage.getItem(KEY_RETURN) === null) { plain(); return; }
  layers.length = 0; clearTimeout(moving); moving = setTimeout(plain, 1500); history.go(-(depth + 1));
}
/* Only the phone of the dev may open this, and the real server is the one that says so. This is the one question that leaves the phone. */
async function demoAllowed() {
  let token = null; try { token = localStorage.getItem(keyOf(KEY_TEAM)); } catch { /* then there is none */ }
  if (!/^[0-9a-f]{64}$/.test(token || '')) return 'no';
  try {
    const r = await realFetch(`${SERVER.url}/rest/v1/rpc/yomit_state`, { method: 'POST', cache: 'no-store', credentials: 'omit', headers: { apikey: SERVER.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_token: token, p_app: VERSION }), signal: AbortSignal.timeout?.(12000) });
    return !r.ok ? 'net' : (await r.json())?.me?.role === 'dev' ? 'yes' : 'no';
  } catch { return 'net'; }
}
/* One press, and nothing is left: the people, the shifts, the wages, and the pretend server itself. */
function demoWipe() {
  clearInterval(B.timer); FAKE.clear(); state = blank(); newsBox.el = null;
  Object.assign(B, { people: [], devices: [], weeks: {}, shifts: [], picks: [], backups: [], hours: [], tips: [], groups: [], places: [], reports: [], chats: [], knocks: [], back: null, mine: {}, stopped: false, news: [], last: {}, asking: null, allow: null, gone: true });
  T.turn++; T.data = null; T.week = null; T.note = ''; T.offline = '';
  layers.splice(1); draw(); window.scrollTo(0, 0); sync();
}
const demoGone = () => [h('section', { class: 'empty glass' }, h('h2', {}, 'הבדיקה נמחקה'), h('p', {}, 'לא נשאר ממנה כלום. העובדים והמשמרות האמיתיים לא השתנו.'),
  h('button', { class: 'btn primary', onclick: leaveDemo }, 'חזרה לסידור האמיתי'), h('button', { class: 'btn', onclick: () => location.reload() }, 'עולם בדיקה חדש'))];
async function startDemo() {
  layers.push({ screen: true, back: leaveDemo }); drawHead(); sync();
  $('main').replaceChildren(h('section', { class: 'empty glass' }, h('h2', {}, 'פותח את עולם הבדיקה...')));
  const may = await demoAllowed();
  if (may === 'no') { leaveDemo(); return; }
  if (may === 'net') { $('main').replaceChildren(h('section', { class: 'empty glass' }, h('h2', {}, 'אין חיבור לשרת'), h('p', {}, 'צריך אינטרנט כדי לפתוח את עולם הבדיקה.'), h('button', { class: 'btn primary', onclick: () => location.reload() }, 'לנסות שוב'), h('button', { class: 'btn plain', onclick: () => leaveDemo() }, 'חזרה ליומית'))); return; }
  demoWorld();
  document.documentElement.classList.add('demo');
  document.body.prepend(h('div', { id: 'strip', role: 'note' }, h('b', {}, 'מצב בדיקה – הכל מזויף'), h('button', { onclick: leaveDemo }, 'צא ממצב בדיקה')));
  showTeam();
  B.timer = setInterval(demoTick, 5000);
}
function demoWorld() {
  const add = (name, role, she) => { const p = { id: demoId(), name, role, she, bot: role === 'worker', active: true, code: demoCode(role) }, token = demoToken(); B.people.push(p); B.mine[p.id] = token; B.devices.push({ id: demoId(), person: p.id, token, label: role === 'worker' ? 'טלפון של בוט' : 'הטלפון הזה', status: 'ok' }); return p; };
  const dev = add('המתכנת', 'dev'); add('המנהל', 'manager'); const bots = (list) => list.map(([n, she]) => add(n, 'worker', she));
  /* Two groups that lead and work, and two workers that are in no group. */
  const early = bots([['רון', false], ['דנה', true], ['עומר', false], ['מאיה', true]]), late = bots([['ליאת', true], ['תומר', false], ['נועה', true], ['יובל', false]]), [shira, itay] = bots([['שירה', true], ['איתי', false]]);
  const all = [...early, ...late, shira, itay], rate = new Map(all.map((p, i) => [p.id, [5500, 4500, 5000, 4800][i % 4]])), place = 'בית קפה לדוגמה', now = weekOf(today());
  const snap = (n) => B.backups.push({ n: ++B.n, day: addDays(today(), -n), kind: 'daily', time: n ? '23:07' : demoNow().slice(11), data: demoSnap() });
  const paid = (shift, day, list, min, amount, shared = true) => {
    B.tips.push({ shift, day, place, amount });
    list.forEach((p, i) => B.hours.push({ source: `${shift}/${i}`, shift, person: p.id, name: p.name, place, day, min: min + i % 2 * 30, rate: rate.get(p.id), tip: shared ? Math.floor(amount / list.length) : null }));
  };
  /* Every shift is full, and every one already has hours, a wage and a tip. In the week that has not come yet too, so there is something to look at. */
  const fill = (week, turn) => { for (let i = 0; i < 6; i++) for (const [starts, ends, title, need, team, min] of i === 5 ? [['08:00', '14:00', 'בוקר', 3, [...early, shira], 330]] : [['08:00', '16:00', 'בוקר', 3, [...early, shira], 450], ['16:00', '23:00', 'ערב', 3, [...late, itay], 390]]) {
    const s = { id: demoId(), week, day: addDays(week, i), starts, ends, title, need, set: true }, list = Array.from({ length: need }, (_, j) => team[(i * need + j + turn) % team.length]);
    B.shifts.push(s); for (const p of list) B.picks.push({ shift: s.id, person: p.id }); paid(`demo${s.id}`, s.day, list, min, 24000 + (i + turn) % 4 * 6000);
  } };
  B.weeks[now] = 'locked'; fill(now, 0); for (let n = 14; n > 5; n--) snap(n);
  /* Three small extra shifts next week still have room, to try choosing. The bots choose there too. */
  const next = addDays(now, 7); B.weeks[next] = 'open'; fill(next, 1); for (let n = 5; n > 0; n--) snap(n);
  for (const [i, starts, ends, need] of [[1, '17:00', '21:00', 2], [2, '10:00', '14:00', 2], [4, '17:00', '20:00', 1]]) B.shifts.push({ id: demoId(), week: next, day: addDays(next, i), starts, ends, title: 'תגבור', need });
  snap(0);
  /* The weeks before: the last two tips still wait to be shared, and three shifts are only "on the phone" of the manager. */
  for (let n = 40; n > 4; n--) { const day = addDays(now, -n); if (dateOf(day).getDay() !== 6) paid(`old${n}`, day, [all[n % 10], all[(n + 3) % 10], all[(n + 7) % 10]], 300 + n % 4 * 30, 20000 + n % 5 * 5000, n > 6); }
  state = clean({ workers: [...[early[1], late[1], shira].map((p, i) => ({ id: `w${i}`, name: p.name, rate: rate.get(p.id) / 100 })), { id: 'w9', name: 'אבי', rate: 45 }], places: [{ id: 'p0', name: place, note: '' }],
    shifts: [4, 3, 2].map((n, i) => ({ id: `new${n}`, date: addDays(now, -n), placeId: 'p0', tip: 200 + n * 50, rows: [{ id: `new${n}a`, workerId: `w${i}`, min: 330, rate: rate.get([early[1], late[1], shira][i].id) / 100 }, { id: `new${n}b`, workerId: 'w9', min: 300, rate: 45 }] })) });
  const group = (name, [leader, ...members], wages) => ({ id: demoId(), name, leader: leader.id, members: members.map((p) => p.id), shifts: true, hours: true, wages });
  B.groups = [group('צוות בוקר', early, false), group('צוות ערב', late, true)]; demoRanks();
  B.knocks = [{ person: early[1].id, device: 'אייפון', n: 2, at: demoNow(), fresh: true }, { person: early[1].id, device: 'מחשב', n: 1, at: `T21:40`, fresh: false }]; demoHot();
  const told = { id: demoId(), person: early[0].id, text: 'לחצתי על "אני רוצה לעבוד" ולא קרה כלום', app: VERSION, at: demoNow(), state: 'new' }; B.reports = [told];
  B.chats = [{ id: demoId(), report: told.id, dev: false, text: 'זה קרה לי גם אתמול', at: demoNow(), seen: false }];
  B.news = ['הבוטים מתחילים לבחור...']; T.week = now; T.anyway = true;
  write(KEY_TEAM, B.mine[dev.id]); B.asking = dev.id;
}
