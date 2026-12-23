'use strict';
/* Tries to break the rules of the server. Every line of the result is [name, passed, what came back]. */
const newToken = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
async function attack(devCode, managerCode) {
  const out = [], ok = (name, good, got) => out.push([name, !!good, good ? '' : JSON.stringify(got)]);
  const day = (n) => { const d = new Date(Date.now() + n * 864e5); return d.toISOString().slice(0, 10); };
  const next = 7 - new Date().getDay() + 1, D = day(next);
  const boss = newToken(), a = newToken(), b = newToken(), a2 = newToken();
  const login = (name, code, token, ip) => rpc('login', { p_name: name, p_code: code, p_token: token, p_label: 'test' }, ip);
  const see = (t, d = D) => rpc('state', { p_token: t, p_week: d });
  const pick = (t, s) => rpc('pick', { p_token: t, p_shift: s }), unpick = (t, s) => rpc('unpick', { p_token: t, p_shift: s });
  let r = await login('', managerCode, boss); ok('manager enters', r.role === 'manager' && r.status === 'ok', r);
  const A = await rpc('person_add', { p_token: boss, p_name: 'Dana' }), B = await rpc('person_add', { p_token: boss, p_name: 'Yossi' }); ok('codes of 9 digits', /^\d{9}$/.test(A.code) && A.code !== B.code, A);
  r = await rpc('person_add', { p_token: boss, p_name: ' dana ' }); ok('same name twice refused', r.error === 'name', r);
  r = await login('Yossi', A.code, a); ok('right code with wrong name refused', r.error === 'wrong', r);
  r = await login('dana ', A.code, a); ok('worker A enters', r.status === 'ok', r);
  r = await login('Dana', A.code, a); ok('asking again from the same phone is fine', r.status === 'ok', r);
  r = await login('Yossi', B.code, b); ok('worker B enters', r.status === 'ok', r);
  /* the code belongs to one phone */
  r = await login('Dana', A.code, a2); ok('second phone waits', r.status === 'waiting', r);
  r = await see(a2); ok('waiting phone sees nothing', r.status === 'waiting' && !r.shifts, r);
  /* the week */
  const save = (t, o = {}) => rpc('shift_save', { p_token: t, p_id: null, p_day: D, p_starts: '08:00', p_ends: '14:00', p_title: 'Morning', p_need: 1, ...o });
  r = await save(boss); ok('manager adds a shift', r.ok, r);
  r = await save(boss, { p_starts: '16:00', p_ends: '22:00', p_need: 2, p_title: '<b>Evening\u202e' }); ok('and another', r.ok, r);
  r = await see(a); ok('worker does not see a week that is not open', r.state === 'none' && !r.shifts.length, r);
  const all = (await see(boss)).shifts, S1 = all[0].id, S2 = all[1].id; ok('text is cleaned', all[1].title === 'b Evening', all[1].title);
  r = await pick(a, S1); ok('and can not choose in it', r.error === 'gone', r);
  await rpc('week', { p_token: boss, p_week: D, p_state: 'open' });
  r = await pick(a2, S1); ok('waiting phone can not choose', r.error === 'out', r);
  r = await pick(a, S1); ok('A chooses', r.ok, r);
  r = await pick(a, S1); ok('A twice does not take two places', r.ok && (await see(a)).shifts[0].who.length === 1, r);
  r = await pick(b, S1); ok('full shift is locked for B', r.error === 'full', r);
  /* one worker against another */
  r = await unpick(b, S1); ok('B CAN NOT cancel the shift of A', r.error === 'notmine', r);
  const bossSees = await see(boss), idA = bossSees.people.find((p) => p.name === 'Dana').id, idB = bossSees.people.find((p) => p.name === 'Yossi').id, idM = bossSees.people.find((p) => p.role === 'manager').id;
  const tries = {
    'remove A with the manager function': ['assign', { p_shift: S1, p_person: idA, p_on: false }], 'put B in with the manager function': ['assign', { p_shift: S2, p_person: idB, p_on: true }],
    'change a shift': ['shift_save', { p_id: S1, p_day: D, p_starts: '01:00', p_ends: '02:00', p_title: 'x', p_need: 9 }], 'delete a shift': ['shift_remove', { p_id: S1 }],
    'close the week': ['week', { p_week: D, p_state: 'draft' }], 'copy a week': ['week_copy', { p_from: D, p_to: day(next + 7) }], 'add a person': ['person_add', { p_name: 'Z' }],
    'replace the code of A': ['person_code', { p_person: idA }], 'replace the code of the manager': ['person_code', { p_person: idM }], 'remove A from the list': ['person_remove', { p_person: idA }],
    'approve a phone': ['device', { p_device: bossSees.people.find((p) => p.id === idA).waiting[0].id, p_yes: true }], 'see the backups': ['backups', {}], 'restore a backup': ['restore', { p_backup: 1 }] };
  for (const [name, [fn, args]] of Object.entries(tries)) for (const [who, t] of [['B', b], ['a stranger', newToken()], ['a waiting phone', a2], ['no token', null], ['quotes', "' or 1=1 --"]]) {
    r = await rpc(fn, { p_token: t, ...args }); ok(`${who} CAN NOT ${name}`, r.error === 'manager', r);
  }
  r = await see(boss); ok('after all that, A still has the shift', r.shifts.find((s) => s.id === S1).who.map((w) => w.name).join() === 'Dana' && r.shifts.length === 2 && r.people.length === 4, r);
  r = await see(b); ok('B sees names, but no ids, codes, phones or people list', !r.people && !/"(id|code|phone|token)"/.test(JSON.stringify(r.shifts.map((s) => s.who))) && r.shifts[0].who[0].name === 'Dana' && r.shifts[0].who[0].mine === false, r);
  /* ---------- hours, wages and tips ---------- */
  const row = (k, person, name, o = {}) => ({ source: `x1/${k}`, shift: 'x1', person, name, place: 'Cafe', day: D, min: 300, rate: 4500, ...o });
  const tip = (amount) => [{ shift: 'x1', day: D, place: 'Cafe', amount }];
  const give = (t, rows, tips = [], remove = []) => rpc('hours_save', { p_token: t, p_rows: rows, p_tips: tips, p_remove: remove }), wage = (t, m = D) => rpc('pay', { p_token: t, p_month: m });
  r = await give(boss, [row('a', idA, 'Dana', { rate: 7777 }), row('b', idB, 'Yossi', { rate: 5000 }), row('c', null, 'Nobody')], tip(30000)); ok('manager sends hours, wages and tips', r.ok && r.n === 3, r);
  r = await give(boss, [row('a', idA, 'Dana', { rate: 7777 })], tip(30000)); ok('sending again does not double anything', r.ok && r.n === 3, r);
  const all3 = await wage(boss), ids = Object.fromEntries(all3.rows.map((x) => [x.name, x.id])); ok('manager sees what everyone earns, and the tips', all3.rows.length === 3 && all3.tips[0].amount === 30000, all3);
  r = await rpc('tip_split', { p_token: boss, p_shift: 'x1', p_parts: { [ids.Dana]: 20001, [ids.Yossi]: 10000 } }); ok('more tip than there was is refused', r.error === 'toomuch', r);
  r = await rpc('tip_split', { p_token: boss, p_shift: 'x1', p_parts: { [ids.Dana]: 12345, [ids.Yossi]: 10000 } }); ok('manager shares out the tip', r.ok, r);
  r = await wage(b); ok('B sees the hours, wage and tip of B', r.role === 'worker' && r.rows.length === 1 && r.rows[0].name === 'Yossi' && r.rows[0].rate === 5000 && r.rows[0].tip === 10000, r);
  ok('B CAN NOT see the wage of A', !/7777|12345|Dana|Nobody|30000/.test(JSON.stringify(r)) && !JSON.stringify(r).includes(idA) && r.tips.length === 0, r);
  r = await wage(a); ok('A sees only A', r.rows.length === 1 && r.rows[0].rate === 7777, r);
  for (const [who, t] of [['a stranger', newToken()], ['a waiting phone', a2], ['no token', null], ['quotes', "' or 1=1 --"], ['the id of the manager instead of a token', idM]]) { r = await wage(t); ok(`${who} CAN NOT see any wage`, r.error === 'out' && !r.rows, r); }
  for (const [who, t] of [['B', b], ['a stranger', newToken()], ['a waiting phone', a2], ['no token', null]]) {
    r = await give(t, [row('b', idB, 'Yossi', { rate: 9900 })]); ok(`${who} CAN NOT raise a wage`, r.error === 'manager', r);
    r = await give(t, [], [], ['x1/a']); ok(`${who} CAN NOT delete the hours of A`, r.error === 'manager', r);
    r = await rpc('tip_split', { p_token: t, p_shift: 'x1', p_parts: { [ids.Yossi]: 30000 } }); ok(`${who} CAN NOT take the tip`, r.error === 'manager', r);
    r = await rpc('move', { p_token: t, p_from: S1, p_to: S2, p_person: idA }); ok(`${who} CAN NOT move A to another shift`, r.error === 'manager', r);
  }
  ok('the schedule never has wages in it', !/"(rate|pay|wage|tip|min)"/.test(JSON.stringify([await see(b), await see(boss)])), 0);
  if (window.db) { /* B goes around the app and writes SQL. Only Row Level Security stands in the way here. */
    const raw = async (text, t = b) => { try { const x = await asAnon(text, [], '1.1.1.1', t); return x.rows.length ? x.rows : x.affectedRows || 0; } catch (e) { return `refused: ${e.message}`; } }, no = (x) => typeof x === 'string';
    r = await raw('select * from yomit.hours'); ok('RLS: B asks the table for ALL wages and gets only B', r.length === 1 && r[0].name === 'Yossi', r);
    r = await raw("select * from yomit.hours where name = 'Dana'"); ok('RLS: B asks for the wage of A by name and gets nothing', r === 0, r);
    r = await raw('select sum(rate) s, count(*)::int n from yomit.wages'); ok('RLS: B can not guess it from a total', r[0].n === 1 && +r[0].s === 5000, r);
    r = await raw('select * from yomit.tips'); ok('RLS: B gets no tips of shifts', r === 0, r);
    r = await raw('update yomit.wages set rate = 99000'); ok('RLS: B can not change wages, not even of B', r === 0, r);
    r = await raw(`update yomit.hours set person_id = '${idB}'`); ok('RLS: B can not take the hours of A', r === 0, r);
    r = await raw(`insert into yomit.hours (source, shift, person_id, day, minutes) values ('z/z', 'z', '${idB}', '${D}', 60)`); ok('RLS: B can not add hours', no(r), r);
    r = await raw("insert into yomit.tips values ('z', '2026-12-01', '', 5)"); ok('RLS: B can not add tips', no(r), r);
    r = await raw('delete from yomit.hours'); ok('nobody can delete hours', no(r), r);
    r = await raw('delete from yomit.hours', boss); ok('not even the manager', no(r), r);
    r = await raw('truncate yomit.hours'); ok('or empty the table', no(r), r);
    r = await raw('alter table yomit.hours disable row level security'); ok('B can not switch the rules off', no(r), r);
    r = await raw('select * from yomit.hours', ''); ok('RLS: without a token there are no rows', r === 0, r);
    r = await raw('select * from yomit.hours', a2); ok('RLS: a waiting phone gets no rows', r === 0, r);
    r = await raw(`select set_config('yomit.token', '${idM}', true), (select count(*)::int from yomit.hours) n`, ''); ok('RLS: pretending to be the manager gives nothing', r[0].n === 0, r);
    for (const q of ['people', 'devices', 'backups', 'log', 'picks', 'groups', 'weeks', 'alive']) { r = await raw(`select * from yomit.${q}`); ok(`B can not read the table ${q}`, no(r), r); }
    const open = (await db.query("select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'yomit' and c.relkind = 'r' and not c.relrowsecurity")).rows; ok('Row Level Security is on in every table', !open.length, open);
    const cols = (await db.query("select table_name t, column_name c, privilege_type p from information_schema.role_column_grants where table_schema = 'yomit' and grantee in ('anon', 'authenticated', 'PUBLIC') and table_name in ('people', 'groups', 'picks') order by 1, 2")).rows.map((x) => `${x.t}.${x.c} ${x.p}`).join();
    ok('of people, groups and choices only harmless columns can be read, and never the mark of a code', cols === 'groups.id SELECT,groups.leader_id SELECT,groups.name SELECT,groups.see_hours SELECT,groups.see_shifts SELECT,groups.see_wages SELECT,people.active SELECT,people.id SELECT,people.name SELECT,people.role SELECT,picks.gone_at SELECT,picks.person_id SELECT,picks.shift_id SELECT', cols);
    const given = (await db.query("select table_name t, privilege_type p from information_schema.role_table_grants where table_schema = 'yomit' and grantee in ('anon', 'authenticated', 'PUBLIC') order by 1, 2")).rows.map((x) => `${x.t} ${x.p}`).join(); ok('only the tables of hours, wages and tips can be written, and nothing can be deleted', given === 'hours INSERT,hours SELECT,hours UPDATE,members SELECT,shifts SELECT,tips INSERT,tips SELECT,tips UPDATE,wages INSERT,wages SELECT,wages UPDATE', given);
    const fns = (await db.query("select p.proname f from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'yomit' and has_function_privilege('anon', p.oid, 'execute') order by 1")).rows.map((x) => x.f).join(); ok('and only the small helpers', fns === 'err,is_boss,me,my_people,my_role,my_viewers,shape,tidy,week_of,week_shown', fns);
  }
  r = await wage(boss); ok('after all that, no wage or tip has changed', r.rows.find((x) => x.name === 'Dana').rate === 7777 && r.rows.find((x) => x.name === 'Dana').tip === 12345 && r.rows.find((x) => x.name === 'Yossi').rate === 5000 && r.rows.length === 3, r);
  r = await give(boss, [row('b', idB, 'Yossi', { rate: 5500 })]); ok('a new wage keeps the shares of the tip', r.ok && (await wage(b)).rows[0].tip === 10000 && (await wage(b)).rows[0].rate === 5500, r);
  r = await give(boss, [row('b', idB, 'Yossi', { min: 360 })]); ok('other hours: the tip has to be shared out again', r.ok && (await wage(b)).rows[0].tip === null, r);
  for (const [name, o] of [['rate', { rate: -1 }], ['hours', { min: 5000 }], ['day', { day: 'x' }], ['person', { person: 'x' }], ['source', { source: "x1/'" }]]) { r = await give(boss, [row('b', idB, 'Y', o)]); ok(`a wrong ${name} is refused`, r.error === 'bad', r); }
  r = await give(boss, [row('b', newToken().slice(0, 8) + '-0000-4000-8000-000000000000', 'Y')]); ok('an unknown person is refused', r.error === 'gone', r);
  r = await give(boss, [], tip(0), ['x1/c']); ok('manager removes a row', r.ok && r.n === 2 && (await wage(boss)).tips.length === 0, r);
  r = await rpc('ping', {}); ok('the sign of life works and says nothing', JSON.stringify(r) === '{"ok":true}', r);
  /* the manager moves a person */
  r = await rpc('move', { p_token: boss, p_from: S1, p_to: S2, p_person: idA }); let at = (await see(boss)).shifts; ok('manager moves A to another shift', r.ok && !at[0].who.length && at[1].who[0].name === 'Dana', r);
  r = await rpc('move', { p_token: boss, p_from: S2, p_to: S1, p_person: idA }); ok('and back', r.ok, r);
  await rpc('assign', { p_token: boss, p_shift: S2, p_person: idB, p_on: true }); r = await rpc('move', { p_token: boss, p_from: S2, p_to: S1, p_person: idB }); at = (await see(boss)).shifts; ok('to a full shift: refused, and nobody loses a place', r.error === 'full' && at[0].who[0].name === 'Dana' && at[1].who[0].name === 'Yossi', [r, at]);
  await rpc('assign', { p_token: boss, p_shift: S2, p_person: idB, p_on: false });

  for (const q of ['people', 'devices', 'weeks', 'shifts', 'picks', 'backups', 'log', 'tries']) for (const text of window.db ? [`select * from yomit.${q}`, `delete from yomit.${q}`] : [q]) {
    let got; try { got = window.db ? (await asAnon(text)).rows : await rawTable(text); } catch (e) { got = 'refused'; } ok(`direct: ${text}`, got === 'refused' || (Array.isArray(got) && !got.length), got);
  }
  if (window.db) for (const text of ["select yomit.take(gen_random_uuid(), gen_random_uuid(), null, true)", 'select yomit.new_manager_code()', 'select yomit.new_dev_code()', 'select yomit.ranks()', 'select yomit.backup()', 'select * from yomit.finish()']) {
    let got; try { got = (await asAnon(text)).rows; } catch { got = 'refused'; } ok(`direct: ${text}`, got === 'refused', got);
  }
  /* own choices */
  r = await pick(b, S2); ok('B chooses another shift', r.ok, r);
  r = await pick(a, S2); ok('A joins it', r.ok, r);
  r = await unpick(b, S2); const now = (await see(a)).shifts[1].who; ok('B cancels only B', r.ok && now.length === 1 && now[0].name === 'Dana', now);
  r = await save(boss, { p_starts: '20:00', p_ends: '02:00', p_need: 3, p_title: 'Night' }); const S3 = (await see(boss)).shifts[2].id;
  r = await pick(a, S3); ok('two shifts at the same time refused', r.error === 'overlap', r);
  await save(boss, { p_day: day(next + 1), p_starts: '01:00', p_ends: '05:00', p_need: 3 }); const S4 = (await see(boss)).shifts.find((s) => s.starts === '01:00').id;
  await pick(b, S3); r = await pick(b, S4); ok('also over midnight', r.error === 'overlap', r); await unpick(b, S3);
  r = await save(boss, { p_id: S2, p_starts: '16:00', p_ends: '22:00', p_need: 0 }); ok('0 people refused', r.error === 'bad', r);
  r = await rpc('assign', { p_token: boss, p_shift: S1, p_person: idB, p_on: true }); ok('even the manager can not overfill', r.error === 'full', r);
  await rpc('week', { p_token: boss, p_week: D, p_state: 'locked' });
  r = await pick(b, S2); ok('locked week: no choosing', r.error === 'closed', r); r = await unpick(a, S1); ok('locked week: no cancelling', r.error === 'closed', r);
  r = await rpc('assign', { p_token: boss, p_shift: S2, p_person: idB, p_on: true }); ok('manager can still fix it', r.ok, r);
  await rpc('assign', { p_token: boss, p_shift: S2, p_person: idB, p_on: false }); await rpc('week', { p_token: boss, p_week: D, p_state: 'open' });
  if (window.db) { /* a shift that has started */
    await db.query("insert into yomit.weeks(start,state) values (yomit.week_of((yomit.now_here()-interval '1 day')::date),'open') on conflict (start) do update set state='open'");
    const id = (await db.query("insert into yomit.shifts(week,day,starts,ends,need) select yomit.week_of(d),d,'08:00','12:00',2 from (select (yomit.now_here()-interval '1 day')::date d) x returning id")).rows[0].id;
    r = await pick(b, id); ok('a shift in the past is closed', r.error === 'past', r); await db.query('update yomit.shifts set gone=true where id=$1', [id]);
  }
  /* phones and codes */
  const wait = (await see(boss)).people.find((p) => p.id === idA).waiting; r = await rpc('device', { p_token: boss, p_device: wait[0].id, p_yes: true });
  ok('after approval the new phone works and the old one does not', r.ok && (await see(a2)).status === 'ok' && (await see(a)).error === 'out', r);
  ok('and the shifts of A are still there', (await see(a2)).shifts[0].who[0].mine === true, 0);
  const fresh = await rpc('person_code', { p_token: boss, p_person: idA });
  ok('new code: the old phone stops at once', (await see(a2)).error === 'out' && (await unpick(a2, S1)).error === 'out', 0);
  r = await login('Dana', A.code, newToken()); ok('new code: the old code stops at once', r.error === 'wrong', r);
  const a3 = newToken(); r = await login('Dana', fresh.code, a3); ok('the new code works', r.status === 'ok' && (await see(a3)).shifts[0].who[0].mine, r);
  r = await login('Dana', fresh.code, a2); ok('a token that was switched off can not come back', r.error === 'again', r);
  /* backup and restore */
  if (window.db) await db.query('select yomit.backup()');
  const list = (await rpc('backups', { p_token: boss })).list; ok('there is a backup of today', list.some((x) => x.kind === 'daily'), list);
  if (window.db) {
    const print = async () => JSON.stringify((await see(boss)).shifts), before = await print(), daily = list.find((x) => x.kind === 'daily').id;
    await rpc('shift_remove', { p_token: boss, p_id: S1 }); await unpick(a3, S2); await pick(b, S2); const damaged = await print();
    await db.query("update yomit.backups set day = day - 1 where id=$1", [daily]);
    r = await rpc('restore', { p_token: boss, p_backup: daily }); ok('restore brings everything back', r.ok && await print() === before && before !== damaged, r);
    const undo = (await rpc('backups', { p_token: boss })).list.find((x) => x.kind === 'before'); await rpc('restore', { p_token: boss, p_backup: undo.id }); ok('and can be undone', await print() === damaged, 0);
    await rpc('restore', { p_token: boss, p_backup: daily });
    for (let i = 1; i <= 45; i++) await db.query("insert into yomit.backups(day,kind,data) values (current_date - $1::int - 5,'daily',yomit.snapshot()) on conflict do nothing", [i]);
    await db.query('select yomit.backup()'); const n = (await db.query("select count(*)::int n from yomit.backups where kind='daily'")).rows[0].n; ok('30 days are kept', n === 30, n);
    /* running the file again */
    const was = await print(), again = Object.values((await db.exec(window.sql)).at(-1).rows[0]); ok('running the setup again changes nothing', await print() === was && (await see(boss)).status === 'ok' && !/-/.test(again[0]), again);
    const paid = await wage(boss); ok('restoring the schedule and running the setup again changed no hours or wages', paid.rows.length === 2 && paid.rows.some((x) => x.rate === 7777), paid);
    ok('the wages are in the daily backup too', (await db.query("select jsonb_array_length(data -> 'hours') n from yomit.backups where kind = 'daily' order by day desc limit 1")).rows[0].n === 2, 0);
    ok('no code is kept, only its mark', !(await db.query("select string_agg(p::text, '') || (select string_agg(d::text, '') from yomit.devices d) || (select coalesce(string_agg(l::text, ''), '') from yomit.log l) t from yomit.people p")).rows[0].t.match(new RegExp(`${A.code}|${fresh.code}|${managerCode}|${managerCode.replace(/-/g, "")}|${devCode.replace(/-/g, "")}|${boss}`)), 0);
  }
  r = await rpc('person_remove', { p_token: boss, p_person: idA }); ok('a removed worker sees no wages, and the manager keeps them', (await wage(a3)).error === 'out' && (await wage(boss)).rows.some((x) => x.rate === 7777), 0); ok('a removed worker is out', r.ok && (await see(a3)).error === 'out' && !JSON.stringify((await see(boss)).shifts).includes('Dana'), r);
  /* leaving */
  {
    const P = await rpc('person_add', { p_token: boss, p_name: 'Leaver' }), one = newToken(), two = newToken(), three = newToken(), out1 = (t) => rpc('logout', { p_token: t });
    await login('Leaver', P.code, one); r = await login('Leaver', P.code, two); ok('before leaving, another phone waits', r.status === 'waiting', r);
    for (const t of [newToken(), null, '', "' or 1=1 --", P.code]) await out1(t);
    ok('a stranger CAN NOT throw anyone out', (await see(one)).status === 'ok' && (await see(boss)).status === 'ok', 0);
    await out1(two); ok('a waiting phone that leaves switches off only itself', (await see(one)).status === 'ok' && (await see(two)).error === 'out', 0);
    await out1(one); r = await see(one); ok('after leaving, the phone sees nothing', r.error === 'out' && (await wage(one)).error === 'out', r);
    r = await login('Leaver', P.code, one); ok('the old token can not come back', r.error === 'again', r);
    r = await login('Leaver', P.code, three); ok('the same code enters again without an approval', r.status === 'ok' && (await see(boss)).status === 'ok', r);
    await rpc('person_remove', { p_token: boss, p_person: (await see(boss)).people.find((p) => p.name === 'Leaver').id });
  }
  await ranks({ ok, login, see, wage, devCode, boss, idM, D, S2 });
  if (window.db) { /* guessing codes */
    let slow = 0; for (let i = 0; i < 14; i++) { r = await login('Yossi', String(100000000 + i), newToken(), '9.9.9.9'); if (r.error === 'slow') slow++; } ok('guessing is stopped after 10 mistakes', slow === 4, slow);
    r = await login('Yossi', B.code, newToken(), '9.9.9.9'); ok('even with the right code then', r.error === 'slow', r);
    r = await login('Yossi', B.code, newToken(), '8.8.8.8'); ok('other people are not blocked', r.status === 'waiting', r);
  }
  return { passed: out.filter((x) => x[1]).length, failed: out.filter((x) => !x[1]), list: out };
}

/* The four ranks. Lea leads Gal and Noa. Shir is in no group. Every wage is a number that can be recognised. */
async function ranks({ ok, login, see, wage, devCode, boss, idM, D, S2 }) {
  let r; const dev = newToken(), T = {}, ID = {}, NAMES = ['Lea', 'Gal', 'Noa', 'Shir'], RATE = { Lea: 6333, Gal: 6111, Noa: 6222, Shir: 6555 }, str = (x) => JSON.stringify(x), no = (x) => typeof x === 'string';
  const raw = async (text, t) => { try { const x = await asAnon(text, [], '1.1.1.1', t); return x.rows.length ? x.rows : x.affectedRows || 0; } catch (e) { return `refused: ${e.message}`; } };
  const team = (t) => rpc('team', { p_token: t, p_week: D }), names = (x) => x.map((y) => y.name).sort().join();
  r = await login('', devCode, dev); ok('the dev enters', r.role === 'dev' && r.status === 'ok', r);
  for (const n of NAMES) { const p = await rpc('person_add', { p_token: boss, p_name: n }); T[n] = newToken(); await login(n, p.code, T[n]); }
  for (const p of (await see(boss)).people) ID[p.name] = p.id; const idDev = (await see(boss)).people.find((p) => p.role === 'dev').id;
  await rpc('hours_save', { p_token: boss, p_rows: [...NAMES.map((n) => [n, ID[n], RATE[n]]), ['Boss', idM, 6444], ['Dev', idDev, 6777]].map(([name, person, rate]) => ({ source: `r1/${name}`, shift: 'r1', person, name, place: '', day: D, min: 100, rate })), p_tips: [{ shift: 'r1', day: D, place: '', amount: 88800 }], p_remove: [] });
  await rpc('week', { p_token: boss, p_week: D, p_state: 'open' });
  const s = {}; for (const [n, from, to] of [['Gal', '05:00', '06:00'], ['Shir', '06:00', '07:00'], ['Lea', '07:00', '07:30']]) { await rpc('shift_save', { p_token: boss, p_id: null, p_day: D, p_starts: from, p_ends: to, p_title: n, p_need: 1 }); s[n] = (await see(boss)).shifts.find((x) => x.title === n).id; await rpc('pick', { p_token: T[n], p_shift: s[n] }); }
  const G = { p_id: null, p_name: 'Team', p_leader: ID.Lea, p_members: [ID.Gal, ID.Noa], p_shifts: true, p_hours: false, p_wages: false }, group = (t, o = {}) => rpc('group_save', { p_token: t, ...G, ...o });
  r = await group(T.Lea); ok('a worker CAN NOT make a group and lead it', r.error === 'manager', r);
  r = await group(boss); G.p_id = r.id; ok('manager makes a group and names a leader', r.ok && (await see(T.Lea)).me.role === 'leader', r);

  /* step by step: only the shifts, then also hours, then also wages */
  r = await team(T.Lea); ok('leader sees the workers of the group, and only them', r.groups.length === 1 && names(r.groups[0].members) === 'Gal,Noa' && !str(r).includes('Shir') && !str(r).includes(ID.Shir), r);
  ok('and their shifts', r.shifts.length === 1 && r.shifts[0].person === ID.Gal, r.shifts);
  r = await wage(T.Lea); ok('leader without permission sees NO hours or wages of the group', r.rows.length === 1 && r.rows[0].rate === 6333 && r.rows[0].mine && !r.tips.length, r);
  r = await wage(T.Gal); ok('Gal is told that no leader sees the hours', !r.viewers.length, r.viewers);
  await group(boss, { p_hours: true });
  r = await wage(T.Lea); ok('with hours allowed: hours of the group, but NO wages', r.rows.length === 3 && r.rows.filter((x) => !x.mine).every((x) => x.min === 100 && x.rate === null && x.tip === null) && !/6111|6222|6555|6444|6777|88800|Shir/.test(str(r)), r);
  if (window.db) {
    r = await raw('select * from yomit.wages', T.Lea); ok('RLS: leader asks the table for all wages and gets only the own one', r.length === 1 && r[0].rate === 6333, r);
    r = await raw('select name from yomit.hours', T.Lea); ok('RLS: and only the hours of the group', names(r) === 'Gal,Lea,Noa', r);
  }
  r = await wage(T.Gal); ok('Gal is told who sees the hours', r.viewers.length === 1 && r.viewers[0].name === 'Lea' && r.viewers[0].hours && !r.viewers[0].wages && r.rows.length === 1, r);
  await group(boss, { p_hours: false, p_wages: true });
  r = await wage(T.Lea); ok('with wages allowed: wages of the group, and nobody else', r.rows.length === 3 && /6111/.test(str(r)) && /6222/.test(str(r)) && !/6555|6444|6777|88800|Shir|Boss|Dev/.test(str(r)) && !r.tips.length, r);

  /* everything a leader or a worker must not do */
  const wants = { group_save: { ...G, p_wages: true, p_members: [ID.Gal, ID.Noa, ID.Shir] }, group_remove: { p_id: G.p_id }, assign: { p_shift: s.Shir, p_person: ID.Shir, p_on: false }, move: { p_from: s.Gal, p_to: s.Lea, p_person: ID.Gal },
    shift_save: { p_id: s.Gal, p_day: D, p_starts: '05:00', p_ends: '06:00', p_title: 'x', p_need: 9 }, shift_remove: { p_id: s.Gal }, week: { p_week: D, p_state: 'locked' }, week_copy: { p_from: D, p_to: D }, person_add: { p_name: 'X' }, person_name: { p_person: ID.Gal, p_name: 'X' }, person_code: { p_person: ID.Gal }, person_remove: { p_person: ID.Gal },
    hours_save: { p_rows: [{ source: 'r1/Gal', shift: 'r1', person: ID.Gal, name: 'Gal', place: '', day: D, min: 100, rate: 1 }], p_tips: [], p_remove: [] }, tip_split: { p_shift: 'r1', p_parts: {} }, backups: {}, restore: { p_backup: 1 } };
  for (const [who, t] of [['a leader', T.Lea], ['a worker', T.Gal]]) {
    for (const [fn, args] of Object.entries(wants)) { r = await rpc(fn, { p_token: t, ...args }); ok(`${who} CAN NOT use ${fn}`, r.error === 'manager', r); }
    r = await rpc('manager_set', { p_token: t, p_person: ID.Lea }); ok(`${who} CAN NOT become the manager`, r.error === 'dev', r);
    r = await see(t); ok(`${who} gets no list of people, groups or versions`, !r.people && !r.groups && !r.dev, r);
  }
  r = await team(T.Gal); ok('a worker has no group to look at', !r.groups.length && !r.shifts.length, r); r = await team(newToken()); ok('a stranger neither', r.error === 'out', r);
  if (window.db) {
    for (const [who, t, see1] of [['leader', T.Lea, 'Gal,Lea,Noa'], ['worker', T.Gal, 'Gal']]) {
      r = await raw('select id, name from yomit.people', t); ok(`RLS: a ${who} reads the list of people and gets ${see1}`, names(r) === see1, r);
      r = await raw('select code_hash from yomit.people', t); ok(`RLS: a ${who} CAN NOT read the marks of the codes`, no(r), r);
      for (const q of ["update yomit.people set role = 'manager'", "update yomit.groups set see_wages = true", `insert into yomit.members values ('${G.p_id}', '${ID.Shir}')`, 'delete from yomit.members', 'update yomit.picks set gone_at = now()', 'update yomit.shifts set need = 9']) { r = await raw(q, t); ok(`RLS: a ${who} CAN NOT: ${q.slice(0, 48)}`, no(r), r); }
      for (const q of ['update yomit.wages set rate = 1', 'update yomit.hours set minutes = 1', 'update yomit.tips set amount = 1']) { r = await raw(q, t); ok(`RLS: a ${who} changes nothing with: ${q}`, r === 0, r); }
    }
    r = await raw('select person_id from yomit.picks', T.Lea); ok('RLS: leader gets only the choices of the group', r.length > 0 && r.every((x) => [ID.Lea, ID.Gal, ID.Noa].includes(x.person_id)), r);
    r = await raw('select * from yomit.groups', T.Gal); ok('RLS: a worker sees no groups', no(r), r); r = await raw('select id from yomit.groups', T.Gal); ok('RLS: not even their ids', r === 0, r);
  }
  /* taking a permission or a person away works at once */
  await group(boss, { p_shifts: false }); r = await team(T.Lea); ok('without permission for shifts there are none', !r.shifts.length && r.groups[0].members.length === 2, r);
  if (window.db) { r = await raw(`select person_id from yomit.picks where person_id <> '${ID.Lea}'`, T.Lea); ok('RLS: also not in the table', r === 0, r); }
  await group(boss, { p_wages: true, p_members: [ID.Gal] }); r = await wage(T.Lea); ok('whoever left the group is not seen any more', !/Noa|6222/.test(str(r)) && !str(await team(T.Lea)).includes('Noa'), r);

  /* the manager is below the dev */
  r = await rpc('manager_set', { p_token: boss, p_person: ID.Shir }); ok('the manager CAN NOT appoint another manager', r.error === 'dev', r);
  for (const [fn, args] of [['person_code', {}], ['person_remove', {}], ['person_name', { p_name: 'X' }]]) { r = await rpc(fn, { p_token: boss, p_person: idDev, ...args }); ok(`the manager CAN NOT use ${fn} on the dev`, r.error === 'rank', r); }
  r = await see(boss); ok('the manager gets no screen of the dev, and no phone of the dev', !r.dev && r.people.find((p) => p.id === idDev).phone === null, r);
  r = await group(boss, { p_id: null, p_leader: ID.Shir, p_members: [idDev], p_wages: true }); ok('the dev can not be put into a group', r.error === 'rank', r);
  r = await group(boss, { p_id: null, p_leader: ID.Shir, p_members: [idM] }); ok('nor the manager', r.error === 'rank', r);
  r = await group(boss, { p_id: null, p_leader: ID.Shir, p_members: [ID.Lea] }); ok('nor another leader', r.error === 'rank', r);
  r = await group(boss, { p_id: null, p_leader: idDev, p_members: [] }); ok('nor can the dev become a leader', r.error === 'rank', r);
  r = await group(boss, { p_id: null, p_leader: ID.Gal, p_members: [ID.Gal] }); ok('nobody leads themselves', r.error === 'rank', r);
  if (window.db) { r = await raw("update yomit.people set role = 'dev'", boss); ok('RLS: the manager CAN NOT change ranks in the table', no(r), r); }

  /* the dev */
  r = await wage(dev); ok('the dev sees everything the manager sees', r.role === 'dev' && /6111/.test(str(r)) && /6555/.test(str(r)) && /6444/.test(str(r)) && r.tips.length > 0, r);
  r = await rpc('state', { p_token: dev, p_week: D, p_app: 8 }); ok('and the versions', r.dev.server === 9 && r.dev.phones.some((x) => x.app === 8) && r.people.length > 5, r.dev);
  r = await rpc('manager_set', { p_token: dev, p_person: idDev }); ok('the dev stays the dev', r.error === 'rank', r);
  await group(boss, { p_id: null, p_name: 'Two', p_leader: ID.Shir, p_members: [ID.Noa], p_wages: true });
  const top = await rpc('manager_set', { p_token: dev, p_person: ID.Shir }); ok('the dev appoints another manager', top.ok && /^[2-9a-z]{12}$/.test(top.code), top);
  r = await see(dev); ok('there is exactly one manager', r.people.filter((p) => p.role === 'manager').map((p) => p.name).join() === 'Shir' && r.people.find((p) => p.id === idM).role === 'worker' && r.groups.find((g) => g.name === 'Two').leader === null, r.people);
  r = await wage(boss); ok('the one before sees only the own wage from that moment', r.role === 'worker' && r.rows.every((x) => x.mine) && !r.tips.length && !/6111|6555/.test(str(r)), r);
  r = await rpc('person_add', { p_token: boss, p_name: 'Q' }); ok('and CAN NOT manage any more', r.error === 'manager', r);
  r = await wage(T.Shir); ok('the new manager sees everyone', r.role === 'manager' && /6111/.test(str(r)) && /6444/.test(str(r)), r);
  const s2 = newToken(); r = await login('', top.code, s2); ok('the new code of the manager works', r.role === 'manager' && r.status === 'ok' && (await see(T.Shir)).status === 'ok', r);
  if (window.db) { let two; try { await db.query("update yomit.people set role = 'manager' where id = $1", [idM]); two = 'made'; } catch { two = 'refused'; } ok('the database itself refuses a second manager', two === 'refused', two); }
  r = await rpc('manager_set', { p_token: dev, p_person: idM }); ok('and the first one can come back', r.ok && (await see(boss)).me.role === 'manager' && (await see(T.Shir)).error === 'out' && (await wage(s2)).role === 'worker' && (await wage(s2)).rows.every((x) => x.mine), r);
  r = await rpc('group_remove', { p_token: boss, p_id: G.p_id }); ok('without a group the leader is a worker again, and sees only the own wage', r.ok && (await see(T.Lea)).me.role === 'worker' && (await wage(T.Lea)).rows.length === 1, r);
  r = await wage(boss); ok('after all that, no wage has changed', NAMES.every((n) => r.rows.find((x) => x.name === n).rate === RATE[n] && r.rows.find((x) => x.name === n).min === 100), r.rows);
}