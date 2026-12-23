'use strict';
/* Tries to break the rules of the server. Every line of the result is [name, passed, what came back]. */
const newToken = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
async function attack(managerCode) {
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
  r = await see(boss); ok('after all that, A still has the shift', r.shifts.find((s) => s.id === S1).who.map((w) => w.name).join() === 'Dana' && r.shifts.length === 2 && r.people.length === 3, r);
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
    r = await raw('select sum(rate) s, count(*)::int n from yomit.hours'); ok('RLS: B can not guess it from a total', r[0].n === 1 && +r[0].s === 5000, r);
    r = await raw('select * from yomit.tips'); ok('RLS: B gets no tips of shifts', r === 0, r);
    r = await raw('update yomit.hours set rate = 99000'); ok('RLS: B can not change wages, not even of B', r === 0, r);
    r = await raw(`update yomit.hours set person_id = '${idB}'`); ok('RLS: B can not take the hours of A', r === 0, r);
    r = await raw(`insert into yomit.hours (source, shift, person_id, day, minutes, rate) values ('z/z', 'z', '${idB}', '${D}', 60, 1)`); ok('RLS: B can not add hours', no(r), r);
    r = await raw("insert into yomit.tips values ('z', '2026-12-01', '', 5)"); ok('RLS: B can not add tips', no(r), r);
    r = await raw('delete from yomit.hours'); ok('nobody can delete hours', no(r), r);
    r = await raw('delete from yomit.hours', boss); ok('not even the manager', no(r), r);
    r = await raw('truncate yomit.hours'); ok('or empty the table', no(r), r);
    r = await raw('alter table yomit.hours disable row level security'); ok('B can not switch the rules off', no(r), r);
    r = await raw('select * from yomit.hours', ''); ok('RLS: without a token there are no rows', r === 0, r);
    r = await raw('select * from yomit.hours', a2); ok('RLS: a waiting phone gets no rows', r === 0, r);
    r = await raw(`select set_config('yomit.token', '${idM}', true), (select count(*)::int from yomit.hours) n`, ''); ok('RLS: pretending to be the manager gives nothing', r[0].n === 0, r);
    for (const q of ['people', 'devices', 'backups', 'log', 'picks', 'alive']) { r = await raw(`select * from yomit.${q}`); ok(`B can not read the table ${q}`, no(r), r); }
    const open = (await db.query("select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'yomit' and c.relkind = 'r' and not c.relrowsecurity")).rows; ok('Row Level Security is on in every table', !open.length, open);
    const given = (await db.query("select table_name t, privilege_type p from information_schema.role_table_grants where table_schema = 'yomit' and grantee in ('anon', 'authenticated', 'PUBLIC') order by 1, 2")).rows.map((x) => `${x.t} ${x.p}`).join(); ok('only two tables are reachable, and without delete', given === 'hours INSERT,hours SELECT,hours UPDATE,tips INSERT,tips SELECT,tips UPDATE', given);
    const fns = (await db.query("select p.proname f from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'yomit' and has_function_privilege('anon', p.oid, 'execute') order by 1")).rows.map((x) => x.f).join(); ok('and only six small helpers', fns === 'err,is_boss,me,my_role,shape,tidy', fns);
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
    let got; try { got = window.db ? (await asAnon(text)).rows : await rawTable(text); } catch (e) { got = 'refused'; } ok(`direct: ${text}`, got === 'refused', got);
  }
  if (window.db) for (const text of ["select yomit.take(gen_random_uuid(), gen_random_uuid(), null, true)", 'select yomit.new_manager_code()', 'select yomit.backup()', 'select * from yomit.finish()']) {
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
    ok('no code is kept, only its mark', !(await db.query("select string_agg(p::text, '') || (select string_agg(d::text, '') from yomit.devices d) || (select coalesce(string_agg(l::text, ''), '') from yomit.log l) t from yomit.people p")).rows[0].t.match(new RegExp(`${A.code}|${fresh.code}|${managerCode}|${boss}`)), 0);
  }
  r = await rpc('person_remove', { p_token: boss, p_person: idA }); ok('a removed worker sees no wages, and the manager keeps them', (await wage(a3)).error === 'out' && (await wage(boss)).rows.some((x) => x.rate === 7777), 0); ok('a removed worker is out', r.ok && (await see(a3)).error === 'out' && !JSON.stringify((await see(boss)).shifts).includes('Dana'), r);
  if (window.db) { /* guessing codes */
    let slow = 0; for (let i = 0; i < 14; i++) { r = await login('Yossi', String(100000000 + i), newToken(), '9.9.9.9'); if (r.error === 'slow') slow++; } ok('guessing is stopped after 10 mistakes', slow === 4, slow);
    r = await login('Yossi', B.code, newToken(), '9.9.9.9'); ok('even with the right code then', r.error === 'slow', r);
    r = await login('Yossi', B.code, newToken(), '8.8.8.8'); ok('other people are not blocked', r.status === 'waiting', r);
  }
  return { passed: out.filter((x) => x[1]).length, failed: out.filter((x) => !x[1]), list: out };
}
