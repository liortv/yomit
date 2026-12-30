'use strict';
/* Tries to break the rules of the server. Every line of the result is [name, passed, what came back]. */
const newToken = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
/* Without the random ids: their digits can look like a wage by chance. */
const digits = (x) => JSON.stringify(x).replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, 'id');
async function attack(devCode, managerCode) {
  const out = [], ok = (name, good, got) => out.push([name, !!good, good ? '' : JSON.stringify(got)]);
  const day = (n) => { const d = new Date(Date.now() + n * 864e5); return d.toISOString().slice(0, 10); };
  const next = 7 - new Date().getDay() + 1, D = day(next), H = day(next + 2).slice(0, 7) === D.slice(0, 7) ? day(next + 2) : day(next - 2);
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
  r = await login('Dana', A.code, a2); ok('one code, one phone: the second is refused', r.error === 'busy', r);
  r = await see(a2); ok('and sees nothing', r.error === 'out' && !r.shifts, r);
  /* the week */
  const save = (t, o = {}) => rpc('shift_save', { p_token: t, p_id: null, p_day: D, p_starts: '08:00', p_ends: '14:00', p_title: 'Morning', p_need: 1, ...o });
  r = await save(boss); ok('manager adds a shift', r.ok, r);
  r = await save(boss, { p_starts: '16:00', p_ends: '22:00', p_need: 2, p_title: '<b>Evening\u202e' }); ok('and another', r.ok, r);
  r = await see(a); ok('worker does not see a week that is not open', r.state === 'none' && !r.shifts.length, r);
  const all = (await see(boss)).shifts, S1 = all[0].id, S2 = all[1].id; ok('text is cleaned', all[1].title === 'b Evening', all[1].title);
  r = await pick(a, S1); ok('and can not choose in it', r.error === 'gone', r);
  await rpc('week', { p_token: boss, p_week: D, p_state: 'open' });
  r = await pick(a2, S1); ok('and can not choose', r.error === 'out', r);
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
    'release the phone of A': ['release', { p_person: idA }], 'see all the users': ['users', {}], 'see the backups': ['backups', {}], 'restore a backup': ['restore', { p_backup: 1 }] };
  for (const [name, [fn, args]] of Object.entries(tries)) for (const [who, t] of [['B', b], ['a stranger', newToken()], ['a refused phone', a2], ['no token', null], ['quotes', "' or 1=1 --"]]) {
    r = await rpc(fn, { p_token: t, ...args }); ok(`${who} CAN NOT ${name}`, r.error === 'manager', r);
  }
  r = await see(boss); ok('after all that, A still has the shift', r.shifts.find((s) => s.id === S1).who.map((w) => w.name).join() === 'Dana' && r.shifts.length === 2 && r.people.length === 4, r);
  r = await see(b); ok('B sees names, but no ids, codes, phones or people list', !r.people && !/"(id|code|phone|token)"/.test(JSON.stringify(r.shifts.map((s) => s.who))) && r.shifts[0].who[0].name === 'Dana' && r.shifts[0].who[0].mine === false, r);
  /* ---------- hours, wages and tips ---------- */
  const row = (k, person, name, o = {}) => ({ source: `x1/${k}`, shift: 'x1', person, name, place: 'Cafe', day: H, min: 300, rate: 4500, ...o });
  const tip = (amount) => [{ shift: 'x1', day: H, place: 'Cafe', amount }];
  const give = (t, rows, tips = [], remove = []) => rpc('hours_save', { p_token: t, p_rows: rows, p_tips: tips, p_remove: remove }), wage = (t, m = D) => rpc('pay', { p_token: t, p_month: m });
  r = await give(boss, [row('a', idA, 'Dana', { rate: 7777 }), row('b', idB, 'Yossi', { rate: 5000 }), row('c', null, 'Nobody')], tip(30000)); ok('manager sends hours, wages and tips', r.ok && r.n === 3, r);
  r = await give(boss, [row('a', idA, 'Dana', { rate: 7777 })], tip(30000)); ok('sending again does not double anything', r.ok && r.n === 3, r);
  const all3 = await wage(boss), ids = Object.fromEntries(all3.rows.map((x) => [x.name, x.id])); ok('manager sees what everyone earns, and the tips', all3.rows.length === 3 && all3.tips[0].amount === 30000, all3);
  r = await rpc('tip_split', { p_token: boss, p_shift: 'x1', p_parts: { [ids.Dana]: 20001, [ids.Yossi]: 10000 } }); ok('more tip than there was is refused', r.error === 'toomuch', r);
  r = await rpc('tip_split', { p_token: boss, p_shift: 'x1', p_parts: { [ids.Dana]: 12345, [ids.Yossi]: 10000 } }); ok('manager shares out the tip', r.ok, r);
  r = await wage(b); ok('B sees the hours, wage and tip of B', r.role === 'worker' && r.rows.length === 1 && r.rows[0].name === 'Yossi' && r.rows[0].rate === 5000 && r.rows[0].tip === 10000, r);
  ok('B CAN NOT see the wage of A', !/7777|12345|Dana|Nobody|30000/.test(digits(r)) && !JSON.stringify(r).includes(idA) && r.tips.length === 0, r);
  r = await wage(a); ok('A sees only A', r.rows.length === 1 && r.rows[0].rate === 7777, r);
  for (const [who, t] of [['a stranger', newToken()], ['a refused phone', a2], ['no token', null], ['quotes', "' or 1=1 --"], ['the id of the manager instead of a token', idM]]) { r = await wage(t); ok(`${who} CAN NOT see any wage`, r.error === 'out' && !r.rows, r); }
  for (const [who, t] of [['B', b], ['a stranger', newToken()], ['a refused phone', a2], ['no token', null]]) {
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
    r = await raw('select * from yomit.hours', a2); ok('RLS: a refused phone gets no rows', r === 0, r);
    r = await raw(`select set_config('yomit.token', '${idM}', true), (select count(*)::int from yomit.hours) n`, ''); ok('RLS: pretending to be the manager gives nothing', r[0].n === 0, r);
    for (const q of ['people', 'devices', 'backups', 'log', 'picks', 'groups', 'weeks', 'alive']) { r = await raw(`select * from yomit.${q}`); ok(`B can not read the table ${q}`, no(r), r); }
    const open = (await db.query("select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'yomit' and c.relkind = 'r' and not c.relrowsecurity")).rows; ok('Row Level Security is on in every table', !open.length, open);
    const cols = (await db.query("select table_name t, column_name c, privilege_type p from information_schema.role_column_grants where table_schema = 'yomit' and grantee in ('anon', 'authenticated', 'PUBLIC') and table_name in ('people', 'groups', 'picks', 'devices') order by 1, 2")).rows.map((x) => `${x.t}.${x.c} ${x.p}`).join();
    ok('of people, groups and choices only harmless columns can be read, and never the mark of a code', cols === 'devices.label SELECT,devices.person_id SELECT,devices.status SELECT,groups.id SELECT,groups.leader_id SELECT,groups.name SELECT,groups.see_hours SELECT,groups.see_shifts SELECT,groups.see_wages SELECT,people.active SELECT,people.coded SELECT,people.id SELECT,people.name SELECT,people.num SELECT,people.role SELECT,picks.gone_at SELECT,picks.person_id SELECT,picks.shift_id SELECT', cols);
    const given = (await db.query("select table_name t, privilege_type p from information_schema.role_table_grants where table_schema = 'yomit' and grantee in ('anon', 'authenticated', 'PUBLIC') order by 1, 2")).rows.map((x) => `${x.t} ${x.p}`).join(); ok('only the tables of hours, wages and tips can be written, and nothing can be deleted', given === 'codes SELECT,hours INSERT,hours SELECT,hours UPDATE,members SELECT,shifts SELECT,tips INSERT,tips SELECT,tips UPDATE,wages INSERT,wages SELECT,wages UPDATE', given);
    const fns = (await db.query("select p.proname f from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'yomit' and has_function_privilege('anon', p.oid, 'execute') order by 1")).rows.map((x) => x.f).join(); ok('and only the small helpers', fns === 'err,is_boss,me,my_people,my_role,my_viewers,no,really,sees_boss,shape,stopped,tidy,told_hours,trial_group,trial_rows,twice,twin,week_of,week_shown', fns);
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

  for (const q of ['people', 'devices', 'weeks', 'shifts', 'picks', 'backups', 'log', 'tries', 'power']) for (const text of window.db ? [`select * from yomit.${q}`, `delete from yomit.${q}`] : [q]) {
    let got; try { got = window.db ? (await asAnon(text)).rows : await rawTable(text); } catch (e) { got = 'refused'; } ok(`direct: ${text}`, got === 'refused' || (Array.isArray(got) && !got.length), got);
  }
  if (window.db) for (const text of ["select yomit.take(gen_random_uuid(), gen_random_uuid(), null, true)", 'select yomit.new_manager_code()', 'select yomit.new_dev_code()', 'select yomit.ranks()', 'select yomit.backup()', 'select * from yomit.finish()', 'select yomit.free_dev()', 'select yomit.free_manager()', 'select yomit.app_on()', 'select code_lock from yomit.people', "update yomit.power set stopped = true"]) {
    let got; try { got = (await asAnon(text)).rows; } catch { got = 'refused'; } ok(`direct: ${text}`, got === 'refused', got);
  }
  /* own choices */
  r = await pick(a, S2); ok('a second shift on the same date refused', r.error === 'twice', r); await save(boss, { p_id: S2, p_day: day(next + 1), p_starts: '16:00', p_ends: '22:00', p_need: 2, p_title: 'b Evening' });
  r = await pick(b, S2); ok('B chooses another shift', r.ok, r);
  r = await pick(a, S2); ok('A joins it', r.ok, r);
  r = await unpick(b, S2); const now = (await see(a)).shifts.find((x) => x.id === S2).who; ok('B cancels only B', r.ok && now.length === 1 && now[0].name === 'Dana', now);
  r = await save(boss, { p_starts: '20:00', p_ends: '02:00', p_need: 3, p_title: 'Night' }); const S3 = (await see(boss)).shifts.find((x) => x.title === 'Night').id;
  r = await pick(a, S3); ok('two shifts at the same time refused', r.error === 'twice', r);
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
  r = await rpc('release', { p_token: boss, p_person: idA }); ok('the manager releases the lost phone of A, and it stops at once', r.ok && (await see(a)).error === 'out', r);
  r = await login('Dana', A.code, a2); ok('and the same code enters from a new phone', r.status === 'ok' && (await see(a2)).status === 'ok', r);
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
    /* Everything that the database holds, as one text. */
    const everything = async (but = '') => { let x = ''; for (const { t } of (await db.query("select tablename t from pg_tables where schemaname = 'yomit'")).rows) if (t !== but) x += (await db.query(`select coalesce(string_agg(x::text, ' '), '') t from yomit.${t} x`)).rows[0].t; return x; };
    const bareOf = (c) => c.replace(/-/g, ''), secret = [devCode, managerCode, bareOf(devCode), bareOf(managerCode)], hash = async (c) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(c)))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const held = await everything(), marks = [await hash(bareOf(devCode)), await hash(bareOf(managerCode))];
    ok('the codes of the dev and the manager are nowhere in the database', !secret.some((c) => held.includes(c)), 0);
    ok('not even their quick marks, only a slow lock', !marks.some((m) => held.includes(m)) && (await db.query("select bool_and(code_lock ~ '^.2a.10.') and bool_and(code_hash is null) g from yomit.people where role in ('dev', 'manager') and active")).rows[0].g, 0);
    ok('a code of a worker is only in its own table, and no token is kept at all', !(await everything('codes')).includes(fresh.code) && held.includes(fresh.code) && !held.includes(boss), 0);
    for (const q of [`update yomit.people set code_hash = 'x' where role = 'dev'`, `insert into yomit.codes select id, 'x1' from yomit.people where role = 'manager'`]) { try { await db.query(q); } catch { /* refused */ } }
    ok('the database itself refuses to keep a code of the dev or the manager', (await db.query("select (select count(*) from yomit.people where role in ('dev', 'manager') and code_hash is not null) + (select count(*) from yomit.codes c join yomit.people p on p.id = c.person_id where p.role in ('dev', 'manager')) n")).rows[0].n == 0, 0);
  }
  r = await rpc('person_remove', { p_token: boss, p_person: idA }); ok('a removed worker sees no wages, and the manager keeps them', (await wage(a3)).error === 'out' && (await wage(boss)).rows.some((x) => x.rate === 7777), 0); ok('a removed worker is out', r.ok && (await see(a3)).error === 'out' && !JSON.stringify((await see(boss)).shifts).includes('Dana'), r);
  /* leaving */
  {
    const P = await rpc('person_add', { p_token: boss, p_name: 'Leaver' }), one = newToken(), two = newToken(), three = newToken(), out1 = (t) => rpc('logout', { p_token: t });
    await login('Leaver', P.code, one); r = await login('Leaver', P.code, two); ok('before leaving, another phone is refused', r.error === 'busy', r);
    for (const t of [newToken(), null, '', "' or 1=1 --", P.code]) await out1(t);
    ok('a stranger CAN NOT throw anyone out', (await see(one)).status === 'ok' && (await see(boss)).status === 'ok', 0);
    await out1(two); ok('a refused phone that leaves switches off nobody', (await see(one)).status === 'ok' && (await see(two)).error === 'out', 0);
    await out1(one); r = await see(one); ok('after leaving, the phone sees nothing', r.error === 'out' && (await wage(one)).error === 'out', r);
    r = await login('Leaver', P.code, one); ok('the old token can not come back', r.error === 'again', r);
    r = await login('Leaver', P.code, three); ok('the same code enters again at once', r.status === 'ok' && (await see(boss)).status === 'ok', r);
    await rpc('person_remove', { p_token: boss, p_person: (await see(boss)).people.find((p) => p.name === 'Leaver').id });
  }
  await ranks({ ok, login, see, wage, devCode, boss, idM, D, H, S2 });
  await power({ ok, login, see, wage, pick, devCode, managerCode, boss, idM, D, H });
  if (window.db) { /* guessing codes */
    let slow = 0; for (let i = 0; i < 14; i++) { r = await login('Yossi', String(100000000 + i), newToken(), '9.9.9.9'); if (r.error === 'slow') slow++; } ok('guessing is stopped after 10 mistakes', slow === 4, slow);
    r = await login('Yossi', B.code, newToken(), '9.9.9.9'); ok('even with the right code then', r.error === 'slow', r);
    r = await login('Yossi', B.code, newToken(), '8.8.8.8'); ok('other people are not blocked', r.error === 'busy', r);
  }
  return { passed: out.filter((x) => x[1]).length, failed: out.filter((x) => !x[1]), list: out };
}

/* The four ranks. Lea leads Gal and Noa. Shir is in no group. Every wage is a number that can be recognised. */
async function ranks({ ok, login, see, wage, devCode, boss, idM, D, H, S2 }) {
  let r; const dev = newToken(), T = {}, ID = {}, NAMES = ['Lea', 'Gal', 'Noa', 'Shir'], RATE = { Lea: 6333, Gal: 6111, Noa: 6222, Shir: 6555 }, str = (x) => JSON.stringify(x), no = (x) => typeof x === 'string';
  const raw = async (text, t) => { try { const x = await asAnon(text, [], '1.1.1.1', t); return x.rows.length ? x.rows : x.affectedRows || 0; } catch (e) { return `refused: ${e.message}`; } };
  const team = (t) => rpc('team', { p_token: t, p_week: D }), names = (x) => x.map((y) => y.name).sort().join();
  r = await login('', devCode, dev); ok('the dev enters', r.role === 'dev' && r.status === 'ok', r);
  for (const n of NAMES) { const p = await rpc('person_add', { p_token: boss, p_name: n }); T[n] = newToken(); await login(n, p.code, T[n]); }
  for (const p of (await see(boss)).people) ID[p.name] = p.id; const idDev = (await see(boss)).people.find((p) => p.role === 'dev').id;
  await rpc('hours_save', { p_token: boss, p_rows: [...NAMES.map((n) => [n, ID[n], RATE[n]]), ['Boss', idM, 6444], ['Dev', idDev, 6777]].map(([name, person, rate]) => ({ source: `r1/${name}`, shift: 'r1', person, name, place: '', day: H, min: 100, rate })), p_tips: [{ shift: 'r1', day: H, place: '', amount: 88800 }], p_remove: [] });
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
  r = await wage(T.Lea); ok('with hours allowed: hours of the group, but NO wages', r.rows.length === 3 && r.rows.filter((x) => !x.mine).every((x) => x.min === 100 && x.rate === null && x.tip === null) && !/6111|6222|6555|6444|6777|88800|Shir/.test(digits(r)), r);
  if (window.db) {
    r = await raw('select * from yomit.wages', T.Lea); ok('RLS: leader asks the table for all wages and gets only the own one', r.length === 1 && r[0].rate === 6333, r);
    r = await raw('select name from yomit.hours', T.Lea); ok('RLS: and only the hours of the group', names(r) === 'Gal,Lea,Noa', r);
  }
  r = await wage(T.Gal); ok('Gal is told who sees the hours', r.viewers.length === 1 && r.viewers[0].name === 'Lea' && r.viewers[0].hours && !r.viewers[0].wages && r.rows.length === 1, r);
  await group(boss, { p_hours: false, p_wages: true });
  r = await wage(T.Lea); ok('with wages allowed: wages of the group, and nobody else', r.rows.length === 3 && /6111/.test(digits(r)) && /6222/.test(digits(r)) && !/6555|6444|6777|88800|Shir|Boss|Dev/.test(digits(r)) && !r.tips.length, r);

  /* everything a leader or a worker must not do */
  const wants = { group_save: { ...G, p_wages: true, p_members: [ID.Gal, ID.Noa, ID.Shir] }, group_remove: { p_id: G.p_id }, assign: { p_shift: s.Shir, p_person: ID.Shir, p_on: false }, move: { p_from: s.Gal, p_to: s.Lea, p_person: ID.Gal },
    shift_save: { p_id: s.Gal, p_day: D, p_starts: '05:00', p_ends: '06:00', p_title: 'x', p_need: 9 }, shift_remove: { p_id: s.Gal }, week: { p_week: D, p_state: 'locked' }, week_copy: { p_from: D, p_to: D }, person_add: { p_name: 'X' }, person_name: { p_person: ID.Gal, p_name: 'X' }, person_code: { p_person: ID.Gal }, person_merge: { p_from: ID.Gal, p_to: ID.Gal }, hour_fix: { p_hour: ID.Gal, p_min: 5 }, fixes: {}, person_remove: { p_person: ID.Gal },
    hours_save: { p_rows: [{ source: 'r1/Gal', shift: 'r1', person: ID.Gal, name: 'Gal', place: '', day: H, min: 100, rate: 1 }], p_tips: [], p_remove: [] }, tip_split: { p_shift: 'r1', p_parts: {} }, users: {}, release: { p_person: ID.Noa }, backups: {}, restore: { p_backup: 1 } };
  for (const [who, t] of [['a leader', T.Lea], ['a worker', T.Gal]]) {
    for (const [fn, args] of Object.entries(wants)) { r = await rpc(fn, { p_token: t, ...args }); ok(`${who} CAN NOT use ${fn}`, r.error === 'manager', r); }
    r = await rpc('manager_set', { p_token: t, p_person: ID.Lea }); ok(`${who} CAN NOT become the manager`, r.error === 'dev', r);
    r = await rpc('power', { p_token: t, p_stop: true }); ok(`${who} CAN NOT stop the app`, r.error === 'dev', r);
    r = await see(t); ok(`${who} gets no list of people, groups or versions`, !r.people && !r.groups && !r.dev, r);
  }
  r = await team(T.Gal); ok('a worker has no group to look at', !r.groups.length && !r.shifts.length, r); r = await team(newToken()); ok('a stranger neither', r.error === 'out', r);
  if (window.db) {
    for (const [who, t, see1] of [['leader', T.Lea, 'Gal,Lea,Noa'], ['worker', T.Gal, 'Gal']]) {
      r = await raw('select id, name from yomit.people', t); ok(`RLS: a ${who} reads the list of people and gets ${see1}`, names(r) === see1, r);
      r = await raw('select code_hash from yomit.people', t); ok(`RLS: a ${who} CAN NOT read the marks of the codes`, no(r), r); r = await raw('select * from yomit.codes', t); ok(`RLS: a ${who} gets no codes`, r === 0, r); r = await raw('select label from yomit.devices', t); ok(`RLS: a ${who} gets no phones`, r === 0, r);
      for (const q of ["update yomit.people set role = 'manager'", "update yomit.groups set see_wages = true", `insert into yomit.members values ('${G.p_id}', '${ID.Shir}')`, 'delete from yomit.members', 'update yomit.picks set gone_at = now()', 'update yomit.shifts set need = 9']) { r = await raw(q, t); ok(`RLS: a ${who} CAN NOT: ${q.slice(0, 48)}`, no(r), r); }
      for (const q of ['update yomit.wages set rate = 1', 'update yomit.hours set minutes = 1', 'update yomit.tips set amount = 1']) { r = await raw(q, t); ok(`RLS: a ${who} changes nothing with: ${q}`, r === 0, r); }
    }
    r = await raw('select person_id from yomit.picks', T.Lea); ok('RLS: leader gets only the choices of the group', r.length > 0 && r.every((x) => [ID.Lea, ID.Gal, ID.Noa].includes(x.person_id)), r);
    r = await raw('select * from yomit.groups', T.Gal); ok('RLS: a worker sees no groups', no(r), r); r = await raw('select id from yomit.groups', T.Gal); ok('RLS: not even their ids', r === 0, r);
  }
  /* taking a permission or a person away works at once */
  await group(boss, { p_shifts: false }); r = await team(T.Lea); ok('without permission for shifts there are none', !r.shifts.length && r.groups[0].members.length === 2, r);
  if (window.db) { r = await raw(`select person_id from yomit.picks where person_id <> '${ID.Lea}'`, T.Lea); ok('RLS: also not in the table', r === 0, r); }
  await group(boss, { p_wages: true, p_members: [ID.Gal] }); r = await wage(T.Lea); ok('whoever left the group is not seen any more', !/Noa|6222/.test(digits(r)) && !str(await team(T.Lea)).includes('Noa'), r);

  /* the manager is below the dev */
  r = await rpc('manager_set', { p_token: boss, p_person: ID.Shir }); ok('the manager CAN NOT appoint another manager', r.error === 'dev', r);
  for (const [fn, args] of [['person_code', {}], ['person_code', { p_code: 'abcdef123456' }], ['person_remove', {}], ['release', {}], ['person_name', { p_name: 'X' }]]) { r = await rpc(fn, { p_token: boss, p_person: idDev, ...args }); ok(`the manager CAN NOT use ${fn} on the dev`, r.error === 'rank', r); }
  r = await see(boss); ok('the manager gets no screen of the dev, and no phone of the dev', !r.dev && r.people.find((p) => p.id === idDev).phone === null, r);
  r = await group(boss, { p_id: null, p_leader: ID.Shir, p_members: [idDev], p_wages: true }); ok('the dev can not be put into a group', r.error === 'rank', r);
  r = await group(boss, { p_id: null, p_leader: ID.Shir, p_members: [idM] }); ok('nor the manager', r.error === 'rank', r);
  r = await group(boss, { p_id: null, p_leader: ID.Shir, p_members: [ID.Lea] }); ok('nor another leader', r.error === 'rank', r);
  r = await group(boss, { p_id: null, p_leader: idDev, p_members: [] }); ok('nor can the dev become a leader', r.error === 'rank', r);
  r = await group(boss, { p_id: null, p_leader: ID.Gal, p_members: [ID.Gal] }); ok('nobody leads themselves', r.error === 'rank', r);
  if (window.db) { r = await raw("update yomit.people set role = 'dev'", boss); ok('RLS: the manager CAN NOT change ranks in the table', no(r), r); }

  /* the dev */
  r = await wage(dev); ok('the dev sees everything the manager sees', r.role === 'dev' && /6111/.test(digits(r)) && /6555/.test(digits(r)) && /6444/.test(digits(r)) && r.tips.length > 0, r);
  r = await rpc('state', { p_token: dev, p_week: D, p_app: 8 }); ok('and the versions', r.dev.server === 23 && r.dev.stopped === false && r.dev.phones.some((x) => x.app === 8) && r.people.length > 5, r.dev);
  r = await rpc('manager_set', { p_token: dev, p_person: idDev }); ok('the dev stays the dev', r.error === 'rank', r);
  await group(boss, { p_id: null, p_name: 'Two', p_leader: ID.Shir, p_members: [ID.Noa], p_wages: true });
  r = await rpc('manager_set', { p_token: dev, p_person: ID.Shir, p_code: 'shir1' }); ok('a weak code for a manager is refused', r.error === 'weak' && (await see(boss)).me.role === 'manager', r);
  const top = await rpc('manager_set', { p_token: dev, p_person: ID.Shir, p_code: 'Shir-Boss-2468' }); ok('the dev appoints another manager with a chosen code, and it does not come back', top.ok && !/2468/.test(str(top)), top);
  r = await see(dev); ok('there is exactly one manager', r.people.filter((p) => p.role === 'manager').map((p) => p.name).join() === 'Shir' && r.people.find((p) => p.id === idM).role === 'worker' && r.groups.find((g) => g.name === 'Two').leader === null, r.people);
  r = await wage(boss); ok('the one before sees only the own wage from that moment', r.role === 'worker' && r.rows.every((x) => x.mine) && !r.tips.length && !/6111|6555/.test(digits(r)), r);
  r = await rpc('person_add', { p_token: boss, p_name: 'Q' }); ok('and CAN NOT manage any more', r.error === 'manager', r);
  r = await wage(T.Shir); ok('the new manager sees everyone', r.role === 'manager' && /6111/.test(digits(r)) && /6444/.test(digits(r)), r);
  const s2 = newToken(); r = await login('', 'shirboss2468', s2); ok('the manager too has one phone', r.error === 'busy' && (await see(T.Shir)).status === 'ok', r);
  await rpc('logout', { p_token: T.Shir }); r = await login('', 'shirboss2468', s2); ok('and after leaving, the chosen code enters', r.role === 'manager' && r.status === 'ok', r);
  if (window.db) { let two; try { await db.query("update yomit.people set role = 'manager' where id = $1", [idM]); two = 'made'; } catch { two = 'refused'; } ok('the database itself refuses a second manager', two === 'refused', two); }
  r = await rpc('manager_set', { p_token: dev, p_person: idM, p_code: 'first-Boss-1357' }); ok('and the first one can come back', r.ok && (await see(boss)).me.role === 'manager' && (await see(T.Shir)).error === 'out' && (await wage(s2)).role === 'worker' && (await wage(s2)).rows.every((x) => x.mine), r);
  r = await rpc('group_remove', { p_token: boss, p_id: G.p_id }); ok('without a group the leader is a worker again, and sees only the own wage', r.ok && (await see(T.Lea)).me.role === 'worker' && (await wage(T.Lea)).rows.length === 1, r);
  r = await wage(boss); ok('after all that, no wage has changed', NAMES.every((n) => r.rows.find((x) => x.name === n).rate === RATE[n] && r.rows.find((x) => x.name === n).min === 100), r.rows);
}

/* Version 13: all the users, one phone for each, stopping the app, and never being locked out. */
async function power({ ok, login, see, wage, pick, devCode, managerCode, boss, idM, D, H }) {
  let r; const str = (x) => JSON.stringify(x), users = (t) => rpc('users', { p_token: t }), code = (t, id, c) => rpc('person_code', { p_token: t, p_person: id, ...(c === undefined ? {} : { p_code: c }) }), release = (t, id) => rpc('release', { p_token: t, p_person: id });
  const raw = async (text, t) => { try { const x = await asAnon(text, [], '1.1.1.1', t); return x.rows.length ? x.rows : x.affectedRows || 0; } catch (e) { return `refused: ${e.message}`; } };
  const second = newToken(); r = await login('', devCode, second); ok('the dev too has one phone', r.error === 'busy', r);
  const list0 = (await see(boss)).people, idDev = list0.find((p) => p.role === 'dev').id;
  /* the dev is still inside on the phone of the test before, so it is released the way the owner would do it when the phone is lost */
  let dev = newToken(); if (window.db) await db.query('select yomit.free_dev()'); r = await login('', devCode, dev); ok('SQL: free_dev releases the lost phone, and the same code enters from another', r.status === 'ok' && r.role === 'dev', r);

  /* all the users */
  const W = await rpc('person_add', { p_token: boss, p_name: 'Wendy' }), L = await rpc('person_add', { p_token: boss, p_name: 'Leo' }), w = newToken(), l = newToken(); await login('Wendy', W.code, w); await login('Leo', L.code, l);
  const id = async (n) => (await users(dev)).people.find((p) => p.name === n).id, idW = await id('Wendy'), idL = await id('Leo');
  const g = await rpc('group_save', { p_token: boss, p_id: null, p_name: 'Kitchen', p_leader: idL, p_members: [idW], p_shifts: true, p_hours: true, p_wages: false }); ok('a group for the list', g.ok, g);
  const all = await users(dev), mine = await users(boss), real = (role) => all.people.filter((p) => p.role === role).length;
  ok('the counts are right', all.count.dev === 1 && all.count.manager === 1 && all.count.leader === real('leader') && all.count.worker === real('worker') && all.count.all === all.people.length && str(mine.count) === str(all.count) && real('leader') === 1, all.count);
  const Wx = all.people.find((p) => p.id === idW), Lx = all.people.find((p) => p.id === idL); ok('a worker has the group and its leader', str(Wx.groups) === str([{ name: 'Kitchen', leader: 'Leo' }]) || (Wx.groups[0].name === 'Kitchen' && Wx.groups[0].leader === 'Leo'), Wx);
  ok('the dev and the manager see the codes of leaders and workers', Wx.code === W.code && Lx.code === L.code && mine.people.find((p) => p.id === idW).code === W.code, [Wx, Lx]);
  for (const [who, x] of [['dev', all], ['manager', mine]]) ok(`the ${who} CAN NOT see the codes of the dev and the manager`, x.people.filter((p) => ['dev', 'manager'].includes(p.role)).every((p) => p.code === null) && x.people.filter((p) => p.code).every((p) => !['dev', 'manager'].includes(p.role)), x.people);
  ok('the manager does not see the phone of the dev', mine.people.find((p) => p.role === 'dev').phone === null && all.people.find((p) => p.role === 'dev').phone === 'test', mine.people);
  for (const [who, t] of [['a leader', l], ['a worker', w], ['a stranger', newToken()], ['no token', null]]) { r = await users(t); ok(`${who} CAN NOT see all the users`, r.error === 'manager' && !r.people, r); }
  if (window.db) for (const [who, t] of [['the manager', boss], ['the dev', dev]]) {
    r = await raw('select p.role from yomit.codes c join yomit.people p on p.id = c.person_id', t); ok(`RLS: ${who} reads the table of codes and gets only leaders and workers`, r.length > 1 && r.every((x) => ['leader', 'worker'].includes(x.role)), r);
    for (const q of ['select code_lock from yomit.people', 'select token_hash from yomit.devices', "update yomit.codes set code = 'x'", 'delete from yomit.codes', 'update yomit.power set stopped = true']) { r = await raw(q, t); ok(`RLS: ${who} CAN NOT: ${q}`, typeof r === 'string', r); }
  }

  /* codes */
  r = await code(boss, idM, 'abcdefg12345'); ok('the manager CAN NOT change the code of the manager', r.error === 'rank', r);
  r = await code(boss, idW, 'chosen123'); ok('the manager CAN NOT choose codes, so also can not try whether a code is taken', r.error === 'dev', r);
  const other = await code(boss, idW); ok('but can make a new one for a worker', other.ok && other.code !== W.code && (await see(w)).error === 'out', other);
  r = await code(dev, idW, 'Wendy-77'); ok('the dev chooses a code for a worker', r.ok && r.code === 'wendy77' && (await users(boss)).people.find((p) => p.id === idW).code === 'wendy77', r);
  const w2 = newToken(); r = await login('Wendy', 'wendy77', w2); ok('and it enters', r.status === 'ok', r);
  r = await code(dev, idL, 'wendy77'); ok('two people CAN NOT have the same code', r.error === 'taken' && (await see(l)).status === 'ok', r);
  r = await code(dev, idL, 'abc'); ok('a short code is refused', r.error === 'short', r);
  for (const c of [undefined, '', '123456789012', 'abcdefghijkl', 'aaaaaaaaaaa1', 'dana 1']) { r = await code(dev, idDev, c); ok(`a weak code for the dev is refused: ${c}`, r.error === 'weak' && (await see(dev)).status === 'ok', r); }
  r = await code(dev, idDev, 'First-Boss-1357'); ok('the dev CAN NOT take the code of the manager', r.error === 'taken', r);
  r = await code(dev, idM, 'Second-Boss-9753'); ok('the dev changes the code of the manager, and the answer does not have it', r.ok && !/9753/.test(digits(r)) && !('code' in r), r);
  ok('the old phone of the manager stops', (await see(boss)).error === 'out', 0);
  r = await login('', 'first-boss-1357', newToken()); ok('and the old code too', r.error === 'wrong', r);
  boss = newToken(); r = await login('', 'second boss 9753', boss); ok('the new one enters', r.role === 'manager', r);
  r = await code(dev, idDev, 'My-Own-Code-8642'); ok('the dev changes the own code and stays connected', r.ok && !/8642/.test(digits(r)) && (await see(dev)).status === 'ok', r);
  r = await login('', devCode, newToken()); ok('the old code of the dev is dead', r.error === 'wrong', r); r = await login('', 'myowncode8642', newToken()); ok('the new one is known, on one phone', r.error === 'busy', r);
  if (window.db) { let x = ''; for (const { t } of (await db.query("select tablename t from pg_tables where schemaname = 'yomit'")).rows) x += (await db.query(`select coalesce(string_agg(x::text, ' '), '') t from yomit.${t} x`)).rows[0].t; ok('chosen codes of the dev and the manager are nowhere in the database', !/8642|9753|1357/.test(x.replace(/[0-9a-f-]{36}|\$2a\$10\$\S+|[0-9a-f]{64}|\d\d:\d\d:\d\d\.\d+/g, '')), 0); }
  for (const t of [dev, boss]) ok('nor in any answer', !/8642|9753/.test(str(await see(t)).replace(/[0-9a-f-]{36}/g, '') + str(await users(t)).replace(/[0-9a-f-]{36}/g, '')), 0);

  /* releasing a phone */
  for (const [who, t, err] of [['a leader', l, 'manager'], ['a worker', w2, 'manager'], ['a stranger', newToken(), 'manager']]) for (const x of [idDev, idM, idL, idW]) { r = await release(t, x); ok(`${who} CAN NOT release a phone`, r.error === err, r); }
  for (const x of [idDev, idM]) { r = await release(boss, x); ok('the manager CAN NOT release the dev or the manager', r.error === 'rank', r); }
  ok('and everyone is still connected', (await Promise.all([dev, boss, l, w2].map((t) => see(t)))).every((x) => x.status === 'ok'), 0);
  r = await release(boss, idL); ok('the manager releases a leader', r.ok && (await see(l)).error === 'out', r); const l2 = newToken(); r = await login('Leo', L.code, l2); ok('who enters elsewhere with the same code', r.status === 'ok' && r.role === 'leader', r);
  r = await release(dev, idM); ok('the dev releases the manager', r.ok && (await see(boss)).error === 'out', r); boss = newToken(); r = await login('', 'secondboss9753', boss); ok('who enters again', r.status === 'ok', r);
  const two = await Promise.all([1, 2].map(() => login('Wendy', 'wendy77', newToken()))); ok('two more phones for one code: both refused', two.every((x) => x.error === 'busy'), two);
  if (window.db) { let x; try { await db.query("insert into yomit.devices (person_id, token_hash, status) values ($1, 'x', 'ok')", [idDev]); x = 'made'; } catch { x = 'refused'; } ok('the database itself refuses a second phone', x === 'refused', x); }

  /* stopping */
  const status = (t) => rpc('status', { p_token: t }), was = str([(await see(dev)).shifts, (await wage(dev)).rows, (await users(dev)).count]);
  r = await status(w2); ok('while it runs, everyone is told so', r.stopped === false && r.open && r.in && r.may === 19 && Object.keys(r).length === 4, r);
  for (const [who, t] of [['the manager', boss], ['a leader', l2], ['a worker', w2], ['a stranger', newToken()], ['no token', null]]) { r = await rpc('power', { p_token: t, p_stop: true }); ok(`${who} CAN NOT stop the app`, r.error === 'dev' && !(await status(null)).stopped, r); }
  r = await rpc('power', { p_token: dev, p_stop: true }); ok('the dev stops it', r.ok && r.stopped, r);
  const shift = (await see(dev)).shifts[0]?.id || idW;
  for (const [who, t] of [['the manager', boss], ['a leader', l2], ['a worker', w2], ['a stranger', newToken()]]) {
    r = await status(t); ok(`stopped: ${who} is told at once`, r.stopped && !r.open, r);
    for (const [fn, args] of [['state', { p_week: D }], ['pay', { p_month: D }], ['team', { p_week: D }], ['pick', { p_shift: shift }], ['unpick', { p_shift: shift }], ['users', {}], ['person_add', { p_name: 'Q' }], ['person_code', { p_person: idW }], ['release', { p_person: idW }], ['week', { p_week: D, p_state: 'open' }], ['hours_save', { p_rows: [], p_tips: [], p_remove: [] }], ['backups', {}], ['power', { p_stop: false }]]) { r = await rpc(fn, { p_token: t, ...args }); ok(`stopped: ${who} CAN NOT use ${fn}`, r.error === 'stopped' && Object.keys(r).length === 1, r); }
    if (window.db) { r = await raw('select * from yomit.hours', t); ok(`RLS, stopped: ${who} gets no rows`, r === 0, r); }
  }
  r = await login('Wendy', 'wendy77', newToken(), '7.7.7.7'); ok('stopped: a worker can not enter', r.error === 'stopped', r); r = await login('', 'nonsense', newToken(), '7.7.7.7'); ok('stopped: a wrong code gets the same answer', r.error === 'stopped', r);
  r = await status(dev); ok('stopped: the dev stays inside', r.stopped && r.open && (await see(dev)).dev.stopped === true && (await users(dev)).ok, r);
  if (window.db) { /* the phone of the dev is lost while the app is stopped */
    const lost = dev; dev = newToken(); r = await login('', 'myowncode8642', dev); ok('stopped and lost: the code is stuck on the lost phone', r.error === 'busy', r);
    const said = (await db.query('select yomit.free_dev() t')).rows[0].t; r = await login('', 'myowncode8642', dev); ok('stopped and lost: free_dev lets the dev in from another phone, with the same code', r.status === 'ok' && (await see(lost)).error === 'stopped' && (await see(dev)).status === 'ok' && said.length > 20, [r, said]);
    ok('and the app is still stopped for the others', (await status(w2)).stopped, 0);
  }
  r = await rpc('logout', { p_token: l2 }); ok('stopped: leaving still works', r.ok, r);
  r = await rpc('power', { p_token: dev, p_stop: false }); ok('the dev brings it back', r.ok && !r.stopped && !(await status(w2)).stopped, r);
  ok('and everyone who was connected still is', (await see(w2)).status === 'ok' && (await see(boss)).status === 'ok', 0);
  ok('nothing was deleted by any of this', str([(await see(dev)).shifts, (await wage(dev)).rows, (await users(dev)).count]) === was, 0);
  if (window.db) { await rpc('power', { p_token: dev, p_stop: true }); await db.query('select yomit.app_on()'); ok('SQL: app_on brings it back too', !(await status(w2)).stopped, 0); }

  /* removing */
  /* Version 14: whose app is open right now */
  const online = (t) => rpc('online', { p_token: t }), names = async () => (await online(dev)).list.map((x) => x.role).sort().join();
  for (const [who, t] of [['the manager', boss], ['a worker', w2], ['a stranger', newToken()], ['no token', null], ['quotes', "' or 1=1 --"]]) { r = await online(t); ok(`${who} CAN NOT see who is online`, r.error === 'dev' && !r.list, r); }
  if (window.db) {
    await db.query('update yomit.devices set here = null'); ok('online: nobody asked yet', (await online(dev)).list.length === 0, 0);
    await status(newToken()); await status(null); ok('online: a stranger is not counted', (await names()) === '', await names());
    await status(dev); await status(w2); r = await online(dev); ok('online: the dev and the worker', (await names()) === 'dev,worker' && r.list.find((x) => x.mine).role === 'dev', r);
    ok('online: only names, ranks and devices', r.list.every((x) => Object.keys(x).sort().join() === 'label,mine,name,role'), r);
    const at = str((await db.query('select here from yomit.devices where here is not null order by 1')).rows); await status(w2); ok('online: not written again at once', at === str((await db.query('select here from yomit.devices where here is not null order by 1')).rows), 0);
    await db.query("update yomit.devices set here = now() - interval '26 seconds' where here is not null"); ok('online: whoever closed the app is gone from the list, and still connected', (await names()) === '' && (await see(w2)).status === 'ok', 0);
    await status(w2); await rpc('power', { p_token: dev, p_stop: true }); await db.query('update yomit.devices set here = null'); await status(w2); await status(dev); ok('online: while the app is stopped only the dev counts', (await names()) === 'dev', await names()); await rpc('power', { p_token: dev, p_stop: false });
  }
  /* Version 18 of the server: a worker without a code, two with the same name, and the shifts that were typed from a list */
  {
    const add = (t, name, o = {}) => rpc('person_add', { p_token: t, p_name: name, ...o }), listed = async (t = boss) => (await rpc('users', { p_token: t })).people, w17 = newToken(), x17 = newToken(), a17 = newToken(), l17 = newToken(), give = (t, rows, tips = [], remove = []) => rpc('hours_save', { p_token: t, p_rows: rows, p_tips: tips, p_remove: remove });
    const Q1 = await add(boss, 'Plain'), Q2 = await add(boss, 'Head'); ok('codes: an older app still gets a code at once', /^\d{9}$/.test(Q1.code), Q1); await login('Plain', Q1.code, a17, '17.0.0.9'); await login('Head', Q2.code, l17, '17.0.0.9');
    const G17 = await rpc('group_save', { p_token: boss, p_id: null, p_name: 'G17', p_leader: Q2.id, p_members: [Q1.id], p_shifts: true, p_hours: true, p_wages: true }); ok('codes: a leader and a worker for the tries', G17.ok && (await see(l17)).me.role === 'leader' && (await see(a17)).me.role === 'worker', G17);
    const P1 = await add(boss, 'Twin', { p_code: false }); ok('codes: the manager adds a worker, and there is no code yet', P1.ok && P1.id && P1.num > 0 && !('code' in P1), P1);
    const row1 = async (id) => (await listed()).find((p) => p.id === id); r = await row1(P1.id); ok('codes: the list says that there is none', r.coded === false && r.code === null && r.tag === null, r);
    for (const c of ['', '0', 'Twin', String(P1.num), P1.id]) { r = await login('Twin', c, newToken(), '17.0.0.1'); ok(`codes: nobody enters without a code (${c.slice(0, 4)})`, r.error === 'wrong', r); }
    r = await add(boss, ' twin ', { p_code: false }); ok('twins: the same name is refused', r.error === 'name', r);
    r = await add(boss, 'Twin', { p_code: false, p_same: true }); ok('twins: and also when it is said on purpose', r.error === 'name', r);
    /* Two with one name are possible only from before version 19. */
    const P2 = await add(boss, 'Twin B', { p_code: false }); await db.query("update yomit.people set name = 'Twin' where id = $1", [P2.id]); ok('twins: a second one with a family name', P2.ok && P2.id !== P1.id && P2.num !== P1.num, P2);
    r = [await row1(P1.id), await row1(P2.id)]; ok('twins: both are shown with their number', r[0].tag === P1.num && r[1].tag === P2.num, r); ok('twins: and only they', (await listed()).filter((p) => p.tag).length === 2, 0);
    for (const [who, t] of [['a worker', a17], ['a leader', l17], ['a stranger', newToken()], ['no token', null]]) {
      for (const o of [{}, { p_code: false }, { p_same: true }]) { r = await add(t, 'Me', o); ok(`codes: ${who} CAN NOT add a user`, r.error === 'manager', r); }
      r = await rpc('person_code', { p_token: t, p_person: P1.id }); ok(`codes: ${who} CAN NOT make a code`, r.error === 'manager' && !r.code, r);
      r = await rpc('prepared', { p_token: t }); ok(`prepared: ${who} CAN NOT read it`, r.error === 'manager' && !r.list && !r.rows, r);
    }
    /* The shifts were written before there was a code. */
    const h17 = (k, person, rate) => ({ source: `p17/${k}`, shift: 'p17', person, name: 'Twin', place: 'Cafe', day: H, min: 330, rate });
    await give(boss, [h17('a', P1.id, 4141), h17('b', P2.id, 4343)], [{ shift: 'p17', day: H, place: 'Cafe', amount: 9191 }]);
    const C1 = await rpc('person_code', { p_token: boss, p_person: P1.id }), C2 = await rpc('person_code', { p_token: boss, p_person: P2.id }); ok('codes: the manager makes one for each', /^\d{9}$/.test(C1.code) && /^\d{9}$/.test(C2.code) && C1.code !== C2.code && (await row1(P1.id)).coded, C1);
    await login('Twin', C1.code, w17, '17.0.0.2'); await login('Twin', C2.code, x17, '17.0.0.2');
    r = await wage(w17); ok('twins: the first sees the earlier shift, and ONLY of the first', r.rows.length === 1 && r.rows[0].rate === 4141 && !/4343|9191/.test(digits(r)) && !JSON.stringify(r).includes(P2.id) && !r.tips.length, r);
    r = await wage(x17); ok('twins: the second sees ONLY of the second', r.rows.length === 1 && r.rows[0].rate === 4343 && !/4141|9191/.test(digits(r)) && !JSON.stringify(r).includes(P1.id), r);
    const C3 = await rpc('person_code', { p_token: boss, p_person: P1.id }); ok('codes: changing it makes a new one', C3.code && C3.code !== C1.code, C3);
    ok('codes: the old one stops, and so does the phone that used it', (await login('Twin', C1.code, newToken(), '17.0.0.3')).error === 'wrong' && (await wage(w17)).error === 'out', 0);
    const again = newToken(); r = await login('Twin', C3.code, again, '17.0.0.3'); ok('codes: the new one opens the same worker with the same shifts', r.status === 'ok' && (await wage(again)).rows[0]?.rate === 4141, r); ok('codes: the other twin was not touched', (await wage(x17)).rows.length === 1, 0);
    r = await rpc('person_name', { p_token: boss, p_person: P1.id, p_name: 'Plain' }); ok('twins: renaming to a name that is taken is refused', r.error === 'name', r);
    /* one shift that was written wrong, and one worker who was written twice */
    {
      const day = (n) => new Date(Date.parse(D) + n * 864e5).toISOString().slice(0, 10), fix = (t, o) => rpc('hour_fix', { p_token: t, ...o }), join = (t, from, to, o = {}) => rpc('person_merge', { p_token: t, p_from: from, p_to: to, ...o }), fixes = async () => rpc('fixes', { p_token: boss });
      const month = async () => { const x = await rpc('pay', { p_token: boss, p_month: D }); return { rows: x.rows.filter((y) => /^j19/.test(y.shift)), tips: x.tips.filter((y) => /^j19/.test(y.shift)) }; }, sums = (l) => JSON.stringify([l.length, l.reduce((n, y) => n + y.min, 0), l.reduce((n, y) => n + y.min * y.rate, 0), l.reduce((n, y) => n + (y.tip || 0), 0)]);
      const X = await add(boss, 'Join One', { p_code: false }), Y = await add(boss, 'Join Two', { p_code: false }), Z = await add(boss, 'Join Three');
      const dayOf = { j19a: H, ...Object.fromEntries(["j19b", "j19c", "j19d"].map((x, i) => [x, `${D.slice(0, 8)}${String((+D.slice(8) + 9 + i * 4) % 28 + 1).padStart(2, "0")}`])) }, j = (s, k, p, name, min) => ({ source: `${s}/${k}`, shift: s, person: p, name, place: 'Cafe', day: dayOf[s], min, rate: 4500 }), old1 = [j('j19a', 'x', X.id, 'Join One', 300), j('j19a', 'z', Z.id, 'Join Three', 300), j('j19b', 'y', Y.id, 'Join Two', 360), j('j19c', 'n', null, '', 240)], tip1 = [{ shift: 'j19a', day: H, place: 'Cafe', amount: 8000 }];
      await give(boss, old1, tip1); let m = await month(); const at = (k) => m.rows.find((y) => y.shift === k[0] && (k[1] ? y.name === k[1] : true)); const hx = at(['j19a', 'Join One']).id, hn = at(['j19c']).id, hy = at(['j19b']).id, hz = at(['j19a', 'Join Three']).id;
      await rpc('tip_split', { p_token: boss, p_shift: 'j19a', p_parts: { [hx]: 5000, [hz]: 3000 } });
      for (const [who, t] of [['a worker', a17], ['a leader', l17], ['a stranger', newToken()], ['no token', null]]) {
        for (const o of [{ p_hour: hx, p_min: 600 }, { p_hour: hx, p_person: Q1.id }, { p_hour: hx, p_day: day(1) }]) { r = await fix(t, o); ok(`fix: ${who} CAN NOT correct a shift`, r.error === 'manager', r); }
        r = await join(t, X.id, Y.id); ok(`join: ${who} CAN NOT`, r.error === 'manager', r); r = await rpc('person_name', { p_token: t, p_person: X.id, p_name: 'Hack' }); ok(`name: ${who} CAN NOT change it`, r.error === 'manager', r); r = await rpc('fixes', { p_token: t }); ok(`fixes: ${who} CAN NOT read them`, r.error === 'manager' && !r.rows, r);
      }
      m = await month(); const before = sums(m.rows); ok('fix: and nothing changed', m.rows.find((y) => y.id === hx).min === 300 && m.rows.find((y) => y.id === hx).tip === 5000, m);
      r = await rpc('person_name', { p_token: boss, p_person: X.id, p_name: 'Joined' }); m = await month(); ok('name: it changes in every shift, and nothing else does', r.ok && m.rows.find((y) => y.id === hx).name === 'Joined' && sums(m.rows) === before, m);
      for (const o of [{ p_min: 0 }, { p_min: 1441 }, { p_day: '2019-01-01' }]) { r = await fix(boss, { p_hour: hx, ...o }); ok('fix: numbers that can not be are refused', r.error === 'bad', r); }
      r = await fix(boss, { p_hour: hx, p_person: Z.id }); ok('fix: not twice in one shift', r.error === 'inside', r);
      r = await fix(boss, { p_hour: hn, p_person: Y.id }); m = await month(); ok('fix: a shift without a name gets its worker', r.ok && m.rows.find((y) => y.id === hn).person === Y.id && m.rows.find((y) => y.id === hn).name === 'Join Two' && sums(m.rows) === before, m);
      const D2 = day(1).slice(0, 7) === D.slice(0, 7) ? day(1) : day(-1); r = await fix(boss, { p_hour: hx, p_min: 330, p_day: D2 }); m = await month(); const n1 = m.rows.filter((y) => y.shift === 'j19a');
      ok('fix: the hours of one, the date of the whole shift and of its tip, and the shares stay', r.ok && n1.every((y) => y.day === D2) && m.tips[0].day === D2 && n1.find((y) => y.id === hx).min === 330 && n1.find((y) => y.id === hz).min === 300 && n1.find((y) => y.id === hx).tip === 5000, m);
      await give(boss, old1, [{ ...tip1[0], amount: 8100 }]); m = await month(); ok('fix: an old phone does not bring the mistake back', m.rows.find((y) => y.id === hx).min === 330 && m.rows.every((y) => y.shift !== 'j19a' || y.day === D2) && m.rows.find((y) => y.id === hn).person === Y.id && m.tips[0].day === D2 && m.tips[0].amount === 8100, m);
      await give(boss, [], tip1); await rpc('tip_split', { p_token: boss, p_shift: 'j19a', p_parts: { [hx]: 5000, [hz]: 3000 } });
      await give(boss, [{ ...j('j19b', 'y', Y.id, 'Join Two', 390) }]); m = await month(); ok('fix: a real change from the phone still arrives', m.rows.find((y) => y.id === hy).min === 390, m); r = await fixes(); ok('fixes: the phone hears what was corrected, joined and renamed', r.rows.length >= 3 && r.names[X.id].includes('Join One') && !('code' in r), r);
      m = await month(); const s2 = sums(m.rows);
      ok('join: not with oneself, not the manager into a worker, not somebody who is gone', (await join(boss, X.id, X.id)).error === 'bad' && (await join(boss, idDev, X.id)).error === 'rank' && (await join(boss, X.id, idDev)).error === 'rank' && (await join(boss, X.id, crypto.randomUUID())).error === 'gone', 0);
      r = await join(boss, X.id, Z.id); ok('join: two in one shift are asked about first', r.error === 'both' && (await month()).rows.some((y) => y.person === X.id), r);
      r = await join(boss, Y.id, X.id); m = await month(); ok('join: all the shifts move, and no sum changes', r.ok && r.n === 2 && sums(m.rows) === s2 && m.rows.filter((y) => y.person === X.id && y.name === 'Joined').length === 3 && !m.rows.some((y) => y.person === Y.id), m);
      ok('join: the second one is not in the list any more', !(await listed()).some((p) => p.id === Y.id), 0); r = await give(boss, [j('j19d', 'y', Y.id, 'Join Two', 60)]); m = await month(); ok('join: a new shift from an old phone goes to the one who stayed', r.ok && m.rows.find((y) => y.shift === 'j19d').person === X.id && m.rows.find((y) => y.shift === 'j19d').name === 'Joined', m);
      const zt = newToken(); await login('Join Three', Z.code, zt, '17.0.0.4'); r = await join(boss, X.id, Z.id, { p_sure: true }); const mine = await wage(zt); ok('join: whoever has a code keeps it, and sees all of it', r.ok && (await see(zt)).status === 'ok' && (await rpc('pay', { p_token: zt, p_month: D })).rows.filter((y) => /^j19/.test(y.shift)).length === 5 && !mine.tips.length, r);
      r = await fixes(); ok('join: twice in a row still ends at the last one', r.merged[Y.id] === Z.id && r.merged[X.id] === Z.id, r); await rpc('person_remove', { p_token: boss, p_person: Z.id }); await give(boss, [], [{ ...tip1[0], amount: 0 }], ['j19a/x', 'j19a/z', 'j19b/y', 'j19c/n', 'j19d/y']);
    }
    if (window.db) {
      await db.query('insert into yomit.prepared (id, data) values ($1, $2)', ['p17', JSON.stringify({ shifts: [{ id: 'p17' }], workers: [], secret: 'only-boss' })]);
      r = await rpc('prepared', { p_token: boss }); ok('prepared: the manager gets it, with what is on the server', r.list[0].secret === 'only-boss' && r.list[0].id === 'p17' && r.rows.length === 2 && r.tips[0].amount === 9191, r); r = await rpc('prepared', { p_token: dev }); ok('prepared: the dev too', r.list?.length === 1, r);
      for (const [who, t] of [['a worker', x17], ['a stranger', newToken()]]) { r = await rpc('prepared', { p_token: t }); ok(`prepared: ${who} still CAN NOT`, r.error === 'manager' && !JSON.stringify(r).includes('only-boss'), r); }
      let shut = false; try { await asAnon('select * from yomit.prepared', [], '1.1.1.1', boss); } catch { shut = true; } ok('RLS: the table prepared is closed to the internet', shut, 0);
      await db.query("delete from yomit.prepared where id = 'p17'");
    }
    await rpc('group_remove', { p_token: boss, p_id: G17.id }); for (const P of [P1, P2, Q1, Q2]) await rpc('person_remove', { p_token: boss, p_person: P.id }); await give(boss, [], [{ shift: 'p17', day: H, place: '', amount: 0 }], ['p17/a', 'p17/b']);
  }
  /* Version 16: the version of everyone, and who tried to enter from another phone */
  {
    const watch = (t) => rpc('watch', { p_token: t }), of = async (id) => (await watch(dev)).people.find((x) => x.id === id), seen = (t, id, until) => rpc('watch_seen', { p_token: t, p_person: id, p_until: until });
    const bad = [['the manager', boss], ['a worker', w2], ['a stranger', newToken()], ['no token', null], ['quotes', "' or 1=1 --"]];
    for (const [who, t] of bad) {
      r = await watch(t); ok(`watch: ${who} CAN NOT see it`, r.error === 'dev' && Object.keys(r).length === 1, r); r = await seen(t, idW, '2099-01-01'); ok(`watch: ${who} CAN NOT mark as seen`, r.error === 'dev', r);
      r = await status(t); ok(`watch: ${who} is not told that there was a try`, !('knocks' in r), r);
    }
    r = await of(idW); ok('watch: the tries from before are waiting', r.knocks.length >= 1 && r.knocks.every((k) => k.fresh) && r.on, r);
    await seen(dev, idW, r.until); r = await of(idW); const kept1 = r.knocks.length; ok('watch: seen, and still in the list', kept1 >= 1 && r.knocks.every((k) => !k.fresh), r);
    const hot = (await status(dev)).knocks, tryIt = (label, code = 'wendy77') => rpc('login', { p_name: 'Wendy', p_code: code, p_token: newToken(), p_label: label });
    r = await tryIt('סמסונג, בדפדפן'); ok('watch: another phone is refused', r.error === 'busy', r);
    r = await of(idW); ok('watch: and the dev is told who, when and what', r.knocks.length === kept1 + 1 && r.knocks[0].fresh && r.knocks[0].device === 'סמסונג' && r.knocks[0].n === 1 && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(r.knocks[0].at) && (await status(dev)).knocks === hot + 1, r);
    const until = r.until; await tryIt('סמסונג'); r = await of(idW); ok('watch: the same kind again is counted on one line', r.knocks.length === kept1 + 1 && r.knocks[0].n === 2, r);
    await seen(dev, idW, until); ok('watch: a try that came after the screen was loaded stays red', (await of(idW)).knocks[0].fresh, 0);
    await tryIt('אייפון'); await tryIt('wendy77 my code is wendy77'); r = await of(idW); ok('watch: a code that is written as the kind of phone is not kept', r.knocks.length === kept1 + 3 && r.knocks[0].device === 'מכשיר לא מזוהה' && !JSON.stringify(await watch(dev)).toLowerCase().includes('wendy'), r);
    if (window.db) { const all = JSON.stringify([(await db.query('select * from yomit.knocks')).rows, (await db.query('select * from yomit.log')).rows]); ok('watch: no code in the lists of the server', ![W.code, L.code, devCode, managerCode, 'wendy77', 'myowncode8642'].some((c) => all.includes(`"${c}"`) || all.includes(c.replace(/-/g, ''))), 0); }
    r = await tryIt('מחשב', 'wendy78'); ok('watch: a wrong code does not blame anyone', r.error === 'wrong' && (await of(idW)).knocks.length === kept1 + 3, r);
    r = await rpc('login', { p_name: '', p_code: managerCode, p_token: newToken(), p_label: 'מחשב' }); if (r.error === 'busy') ok('watch: the manager too', (await of(idM)).knocks[0].device === 'מחשב', r);
    await rpc('power', { p_token: dev, p_stop: true }); r = await tryIt('מחשב'); const x = await of(idW); await rpc('power', { p_token: dev, p_stop: false }); ok('watch: also while the app is stopped, with the same answer as always', r.error === 'stopped' && x.knocks[0].device === 'מחשב', [r, x]);
    await rpc('state', { p_token: w2, p_week: D, p_app: 15 }); ok('watch: the version of each', (await of(idW)).app === 15, 0); await rpc('state', { p_token: w2, p_week: D, p_app: 18 }); ok('watch: and after an update', (await of(idW)).app === 18, 0);
    r = await watch(dev); ok('watch: only these things', r.people.every((p) => Object.keys(p).sort().join() === 'app,id,knocks,on,seen,until' && p.knocks.every((k) => Object.keys(k).sort().join() === 'at,device,fresh,n')), r.people[0]);
    ok('watch: nonsense is refused', (await seen(dev, null, until)).error === 'bad' && (await seen(dev, idW, null)).error === 'bad', 0);
    const n1 = (await of(idW)).knocks.length; await seen(dev, idW, (await of(idW)).until); r = await of(idW); ok('watch: after it was seen nothing is red, and nothing is gone', r.knocks.length === n1 && r.knocks.every((k) => !k.fresh), r);
    ok('watch: the list for the manager has none of this', !/knock|"app"|"seen"/.test(JSON.stringify([await users(boss), await see(boss)])), 0);
    if (window.db) for (const t of [boss, w2, dev]) for (const q of ['select * from yomit.knocks', 'update yomit.knocks set seen_dev = now()', 'delete from yomit.knocks', 'select * from yomit.log', "select yomit.knock(null, 'x')"]) { r = await raw(q, t); ok(`RLS: CAN NOT: ${q}`, typeof r === 'string' && r.startsWith('refused'), r); }
  }
  /* Version 17 of the server: the test user of the dev. It sees what a rank sees, nobody sees it, and it changes nothing */
  {
    const trial = (t, o = {}) => rpc('trial', { p_token: t, ...o }), sure = (x) => JSON.stringify(x), watch = (t) => rpc('watch', { p_token: t }), team = (t) => rpc('team', { p_token: t, p_week: D });
    for (const [who, t] of [['the manager', boss], ['a worker', w2], ['a stranger', newToken()], ['no token', null], ['quotes', "' or 1=1 --"]]) for (const o of [{}, { p_do: 'code', p_role: 'manager' }, { p_do: 'off' }]) { r = await trial(t, o); ok(`trial: ${who} CAN NOT use it (${o.p_do || 'look'})`, r.error === 'dev' && Object.keys(r).length === 1, r); }
    ok('trial: nonsense is refused', (await trial(dev, { p_do: 'x' })).error === 'bad' && (await trial(dev, { p_do: 'code', p_role: 'dev' })).error === 'bad' && (await trial(dev, { p_do: 'code' })).error === 'bad' && (await trial(dev, { p_do: 'code', p_role: 'leader' })).error === 'group', 0);
    r = await rpc('group_save', { p_token: boss, p_id: g.id, p_name: 'Kitchen', p_leader: idL, p_members: [idW], p_shifts: true, p_hours: true, p_wages: false });
    await rpc('hours_save', { p_token: boss, p_rows: [{ source: 'tr/w', shift: 'tr', person: idW, name: 'Wendy', place: '', day: H, min: 123, rate: 8123 }], p_tips: [{ shift: 'tr', day: H, place: '', amount: 9191 }], p_remove: [] });
    const l3 = newToken(); await rpc('release', { p_token: dev, p_person: idL }); r = await login('Leo', (await users(dev)).people.find((p) => p.id === idL).code, l3, '7.7.7.7'); ok('test message: a leader is connected for this', r.status === 'ok' && r.role === 'leader', r);
    const mark1 = crypto.randomUUID(); await rpc('report_add', { p_token: boss, p_id: mark1, p_text: 'for the test user' }); await rpc('report_add', { p_token: dev, p_id: crypto.randomUUID(), p_text: 'new for the manager' });
    /* Everything that anyone can see, and everything that is kept, before and after. */
    const eyes = async () => { const strip = (x) => ({ ...x, now: 0, dev: x.dev && { ...x.dev, phones: x.dev.phones.map((p) => p.name).sort() } }); return sure([await users(dev), await users(boss), strip(await see(dev)), strip(await see(boss)), strip(await see(w2)), (await watch(dev)).people.map((p) => p.id).sort(), (await online(dev)).list.map((p) => p.name).sort(), await wage(boss), await wage(dev)]); };
    const kept = async () => { if (!window.db) return ''; let x = ''; for (const { t } of (await db.query("select tablename t from pg_tables where schemaname = 'yomit' and tablename not in ('trial', 'log', 'tries', 'devices', 'backups', 'alive', 'trial_reports', 'pushes') order by 1")).rows) x += (await db.query(`select coalesce(string_agg(x::text, ' ' order by x::text), '') t from yomit.${t} x`)).rows[0].t; return x; };
    for (const t of [dev, boss, w2, l3]) await status(t);
    const eyes0 = await eyes(), kept0 = await kept(), logs = async () => (window.db ? (await db.query("select count(*)::int n from yomit.log where action <> 'trial'")).rows[0].n : 0), logs0 = await logs();
    const C = await trial(dev, { p_do: 'code', p_role: 'worker' }); ok('trial: the dev makes a long code', C.ok && C.on && /^[2-9a-z]{12}$/.test(C.code), C);
    ok('trial: it is shown once', !('code' in await trial(dev)), 0);
    const x1 = newToken(); r = await login('', C.code, x1); ok('trial: the code enters, on the regular screen', r.status === 'ok' && r.role === 'worker' && r.trial === true, r);
    ok('trial: THE DEV IS STILL CONNECTED, both together', (await see(dev)).me.role === 'dev' && (await see(x1)).me.role === 'worker' && (await status(dev)).in && (await status(x1)).in, 0);
    r = await login('anything', C.code, newToken()); ok('trial: its code too is for one phone', r.error === 'busy' && (await see(x1)).status === 'ok', r);
    r = await login('', C.code, dev); ok('trial: the phone of the dev can not turn into it by mistake', r.error === 'busy' || r.error === 'again', r); ok('trial: and stays the dev', (await see(dev)).me.role === 'dev', 0);
    const nobody = '00000000-0000-0000-0000-000000000000', sh = (await see(boss)).shifts[0]?.id || nobody;
    const deeds = { pick: { p_shift: sh }, unpick: { p_shift: sh }, assign: { p_shift: sh, p_person: idW, p_on: false }, move: { p_from: sh, p_to: nobody, p_person: idW }, shift_save: { p_id: null, p_day: D, p_starts: '08:00', p_ends: '09:00', p_title: 'x', p_need: 1 }, shift_remove: { p_id: sh }, week: { p_week: D, p_state: 'draft' }, week_copy: { p_from: D, p_to: D },
      person_add: { p_name: 'X' }, person_name: { p_person: idW, p_name: 'X' }, person_code: { p_person: idW }, person_merge: { p_from: idW, p_to: idW }, hour_fix: { p_hour: idW, p_min: 5 }, fixes: {}, person_remove: { p_person: idW }, release: { p_person: idW }, group_save: { p_id: g.id, p_name: 'X', p_leader: null, p_members: [], p_shifts: true, p_hours: true, p_wages: true }, group_remove: { p_id: g.id }, place_save: { p_id: null, p_name: 'X', p_note: '', p_gone: false }, restore: { p_backup: 1 },
      hours_save: { p_rows: [{ source: 'tr/w', shift: 'tr', person: idW, name: 'W', place: '', day: H, min: 1, rate: 1 }], p_tips: [], p_remove: ['tr/w'] }, tip_split: { p_shift: 'tr', p_parts: {} }, report_state: { p_id: mark1, p_state: 'done' }, reports_seen: {}, back: { p_version: 16 },
      manager_set: { p_person: idW, p_code: 'abcdef123456' }, allow: { p_who: 'all', p_version: 999 }, power: { p_stop: true }, watch: {}, watch_seen: { p_person: idW, p_until: '2099-01-01' }, online: {}, prepared: {}, trial: { p_do: 'role', p_role: 'manager' } };
    /* What the test user writes reaches the dev only: not the manager, a leader or a worker, not as a number and not in a backup list. */
    const others = async () => { const o = []; for (const t of [boss, w2, l3]) o.push(await rpc('reports', { p_token: t }), (await status(t)).news ?? null, (await rpc('backups', { p_token: t }))); o.push((await users(boss)), (await see(boss)).shifts); return sure(o); }, tests = []; ok('test message: the three others are really connected', (await see(boss)).me.role === 'manager' && (await see(w2)).me.role === 'worker' && (await see(l3)).me.role === 'leader', 0);
    const tells = async (as) => {
      const before = await others(), n = (await status(dev)).news, id = crypto.randomUUID(), text = `SECRETTEST ${as}`; r = await rpc('report_add', { p_token: x1, p_id: id, p_text: text, p_app: 23 }); ok(`test message as ${as}: it is taken`, r.ok, r); tests.push(id);
      await rpc('report_add', { p_token: x1, p_id: id, p_text: 'twice' }); ok(`test message as ${as}: NOBODY ELSE sees or counts anything`, await others() === before && !(await others()).includes('SECRETTEST'), 0);
      ok(`test message as ${as}: the dev hears of one more`, (await status(dev)).news === n + 1, n); r = await rpc('reports', { p_token: dev }); const m = r.list.filter((x) => x.id === id); ok(`test message as ${as}: the dev sees it once, marked as a test`, m.length === 1 && m[0].trial === true && m[0].fresh && m[0].text === text && m[0].app === 23 && !m[0].mine && r.list.filter((x) => x.trial).length === tests.length, m);
      r = await rpc('reports', { p_token: x1 }); ok(`test message as ${as}: the test user sees its own`, r.list.find((x) => x.id === id)?.mine === true && (as === 'a manager' || r.list.every((x) => x.trial)), r);
      for (const [who, t] of [['the manager', boss], ['a worker', w2], ['a leader', l3], ['the test user', x1]]) { r = await rpc('report_state', { p_token: t, p_id: id, p_state: 'done' }); ok(`test message as ${as}: ${who} CAN NOT change it`, !!r.error && !r.ok, r); }
      if (as === 'a manager') await rpc('reports_seen', { p_token: boss }); ok(`test message as ${as}: when the manager reads, it stays new for the dev`, (await rpc('reports', { p_token: dev })).list.find((x) => x.id === id).fresh, 0);
      if (window.db) for (const t of [boss, w2, l3, x1]) for (const q of ['select * from yomit.trial_reports', 'delete from yomit.trial_reports', "select yomit.tester('x')"]) { r = await raw(q, t); ok(`RLS, test messages: CAN NOT ${q}`, typeof r === 'string', r); }
    };
    const tryAll = async (as) => {      for (const [fn, args] of Object.entries(deeds)) { r = await rpc(fn, { p_token: x1, ...args }); ok(`trial as ${as} CAN NOT use ${fn}`, r.error === 'trial' && Object.keys(r).length === 1, r); }
      if (window.db) {
        for (const q of ['update yomit.hours set minutes = 1', 'update yomit.wages set rate = 1', 'update yomit.tips set amount = 1']) { r = await raw(q, x1); ok(`RLS, trial as ${as}: nothing changes with ${q}`, r === 0 || typeof r === 'string', r); }
        for (const q of [`insert into yomit.hours (source, shift, person_id, day, minutes) values ('q/q', 'q', '${idW}', '${D}', 60)`, `insert into yomit.tips values ('q', '${D}', '', 5)`, 'delete from yomit.hours', 'select * from yomit.trial', "update yomit.trial set role = 'manager'", "update yomit.people set role = 'dev'"]) { r = await raw(q, x1); ok(`RLS, trial as ${as} CAN NOT: ${q.slice(0, 50)}`, typeof r === 'string', r); }
      }
      ok(`trial as ${as}: everything that is kept is the same`, await kept() === kept0, 0); ok(`trial as ${as}: nobody sees it anywhere`, await eyes() === eyes0, 0); ok(`trial as ${as}: nor in the log`, await logs() === logs0, [logs0, await logs()]);
    };
    r = await see(x1); ok('trial as a worker: the schedule, without the lists of the manager', !r.people && !r.groups && !r.dev && r.me.trial && sure(r.shifts.map((s) => s.id)) === sure((await see(w2)).shifts.map((s) => s.id)), r);
    r = await wage(x1, '2026-11-01'); ok('trial as a worker: only made-up hours', r.role === 'worker' && r.rows.length === 5 && r.rows.every((x) => x.mine && x.person === null && x.rate === 4500 && x.min === 300 && new Date(x.day).getUTCDay() === 0) && !r.tips.length, r);
    r = await wage(x1); ok('trial as a worker: no wage of a real person', !/8123|9191|Wendy/.test(digits(r)), r); r = await team(x1); ok('trial as a worker: no group', !r.groups.length && !r.shifts.length, r);
    for (const fn of ['users', 'places', 'backups']) { r = await rpc(fn, { p_token: x1 }); ok(`trial as a worker CAN NOT see ${fn}`, r.error === 'trial', r); } r = await rpc('reports', { p_token: x1 }); ok('trial as a worker: no messages of others', !r.all && !r.can && !r.list.length, r);
    if (window.db) for (const q of ['hours', 'wages', 'tips', 'codes']) { r = await raw(`select * from yomit.${q}`, x1); ok(`RLS, trial as a worker: no rows of ${q}`, r === 0, r); }
    await tryAll('a worker'); await tells('a worker');
    r = await trial(dev, { p_do: 'role', p_role: 'leader', p_group: g.id }); ok('trial: the dev changes the rank, and the phone stays connected', r.ok && !r.code && (await see(x1)).me.role === 'leader', r);
    r = await team(x1); ok('trial as a leader: the chosen group and only it', r.groups.length === 1 && r.groups[0].name === 'Kitchen' && r.groups[0].members.map((m) => m.name).join() === 'Wendy', r);
    r = await wage(x1); const wen = r.rows.filter((x) => !x.mine); ok('trial as a leader: hours without wages, as the manager allowed', wen.length === 1 && wen[0].person === idW && wen[0].min === 123 && wen[0].rate === null && wen[0].tip === null && !r.tips.length && !/8123|9191/.test(digits(r)), r);
    await tryAll('a leader'); await tells('a leader');
    r = await trial(dev, { p_do: 'role', p_role: 'manager' }); ok('trial: and to a manager', r.ok && (await see(x1)).me.role === 'manager', r);
    const own = (x) => sure(x.list ? { ...x, list: x.list.filter((y) => !y.trial) } : x).replace(/"mine": ?(true|false)/g, '').replace(/"chat": ?(null|\{[^}]*\})/g, ''); ok('trial as a manager: the same users as the real manager', own(await users(x1)) === own(await users(boss)), 0);
    r = await users(x1); ok('trial as a manager: still one manager, the real one, and no code or phone above', r.count.manager === 1 && r.people.find((p) => p.role === 'manager').id === idM && r.people.filter((p) => ['dev', 'manager'].includes(p.role)).every((p) => p.code === null) && r.people.find((p) => p.role === 'dev').phone === null, r);
    ok('trial as a manager: the same hours and tips', own(await wage(x1)) === own(await wage(boss)), 0); ok('trial as a manager: the same schedule', own((await see(x1)).shifts) === own((await see(boss)).shifts) && !(await see(x1)).dev, 0);
    for (const fn of ['places', 'backups', 'reports']) ok(`trial as a manager: the same ${fn}`, own(await rpc(fn, { p_token: x1 })) === own(await rpc(fn, { p_token: boss })), 0);
    r = await status(x1); ok('trial as a manager: hears of new messages, and not of tries to enter', r.news >= 1 && !('knocks' in r), r);
    await tryAll('a manager'); await tells('a manager');
    await rpc('power', { p_token: dev, p_stop: true, p_back: 16 }); r = await rpc('report_add', { p_token: x1, p_id: crypto.randomUUID(), p_text: 'SECRETTEST closed' }); ok('test message: it is taken while the app is closed too, like of everyone', r.ok && !sure(await rpc('reports', { p_token: boss })).includes('SECRETTEST'), r); r = await status(x1); ok('trial: stopped like everyone', (await see(x1)).error === 'stopped' && r.stopped && !r.open && (await login('', C.code, newToken())).error === 'stopped' && (await rpc('back', { p_token: x1, p_version: 16 })).error === 'stopped', r); await rpc('power', { p_token: dev, p_stop: false }); ok('trial: and back after it', (await see(x1)).status === 'ok', 0);
    if (window.db) { let all = ''; for (const { t } of (await db.query("select tablename t from pg_tables where schemaname = 'yomit'")).rows) all += (await db.query(`select coalesce(string_agg(x::text, ' '), '') t from yomit.${t} x`)).rows[0].t; ok('trial: its code and its token are nowhere in the database', !all.includes(C.code) && !all.includes(x1), 0); }
    await rpc('logout', { p_token: x1 }); ok('trial: leaving does not throw the dev out', (await see(x1)).error === 'out' && (await see(dev)).status === 'ok', 0);
    const x2 = newToken(); await login('', C.code, x2); await trial(dev, { p_do: 'release' }); ok('trial: the dev releases its phone', (await see(x2)).error === 'out' && (await see(dev)).status === 'ok', 0);
    const x3 = newToken(); r = await login('', C.code, x3); ok('trial: and the same code enters again', r.status === 'ok', r);
    await rpc('logout', { p_token: dev }); ok('trial: the dev leaves, and the test user stays', (await see(x3)).status === 'ok', 0); r = await login('', 'myowncode8642', dev = newToken()); ok('trial: and the dev comes back while it is connected', r.role === 'dev' && (await see(x3)).status === 'ok', r);
    r = await rpc('report_state', { p_token: dev, p_id: tests[0], p_state: 'done' }); ok('test message: the dev marks it as handled, and it is still there', r.ok && (await rpc('reports', { p_token: dev })).list.find((x) => x.id === tests[0]).state === 'done', r);
    ok('test message: its number can not be used by anyone else to learn of it', !(await rpc('report_state', { p_token: boss, p_id: tests[1], p_state: 'done' })).ok, 0);
    r = await rpc('report_add', { p_token: x3, p_id: mark1, p_text: 'over' }); ok('test message: it can not write over a real one', r.error === 'bad' && (await rpc('reports', { p_token: dev })).list.find((x) => x.id === mark1).text === 'for the test user', r);
    for (let i = 0; i < 12; i++) r = await rpc('report_add', { p_token: x3, p_id: crypto.randomUUID(), p_text: 'many' }); ok('test message: no more than 10 in an hour', r.error === 'much', r);
    if (window.db) { const d = (await db.query('select yomit.snapshot() s')).rows[0].s; ok('test message: kept in the backup of the server', (typeof d === 'string' ? JSON.parse(d) : d).trial_reports.length === 10, 0); }
    await trial(dev, { p_do: 'off' }); r = await login('', C.code, newToken(), '6.6.6.6'); ok('trial: after cancelling, the phone and the code stop', (await see(x3)).error === 'out' && r.error === 'wrong', r);
    /* messages that were handled never push out one that still waits */
    if (window.db) {
      await db.query("insert into yomit.reports (id, person_id, at, body, state, seen_dev, seen_manager) select gen_random_uuid(), $1, now() + interval '1 minute', 'done ' || n, 'done', true, true from generate_series(1, 320) n", [idM]);
      r = await rpc('reports', { p_token: dev }); ok('messages: 320 that were handled do not hide the one that waits', r.list.some((x) => x.id === mark1 && x.state === 'new') && r.list.filter((x) => x.state === 'done' && !x.trial).length === 300, r.list.length);
      const news = (await status(dev)).news; await rpc('report_state', { p_token: dev, p_id: mark1, p_state: 'done' }); ok('messages: a handled one is not new any more, and is still there', (await status(dev)).news === news - 1 && (await db.query('select state from yomit.reports where id = $1', [mark1])).rows[0].state === 'done', news);
      await db.query("delete from yomit.reports where body like 'done %'"); await rpc('reports_seen', { p_token: dev }); await rpc('reports_seen', { p_token: boss });
    }
    await rpc('reports_seen', { p_token: dev }); ok('test message: after the dev read them there is nothing new', (await status(dev)).news === 0, 0);
    await rpc('hours_save', { p_token: boss, p_rows: [], p_tips: [{ shift: 'tr', day: H, place: '', amount: 0 }], p_remove: ['tr/w'] });
  }
  /* Version 21: hours and wages of any dates, and which version each rank may use */
  {
    const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), next = Math.round((Date.parse(D) - Date.parse(day(0))) / 864e5), span = (t, a = D, b = D) => rpc('span', { p_token: t, p_from: a, p_to: b }), state = (t, app) => rpc('state', { p_token: t, p_week: D, ...(app ? { p_app: app } : {}) }), allow = (t, who, v) => rpc('allow', { p_token: t, p_who: who, p_version: v });
    const l4 = newToken(); await rpc('release', { p_token: dev, p_person: idL }); r = await login('Leo', (await users(dev)).people.find((p) => p.id === idL).code, l4, '7.7.7.8'); ok('span: a leader is connected for this', r.role === 'leader', r);
    await rpc('group_save', { p_token: boss, p_id: g.id, p_name: 'Kitchen', p_leader: idL, p_members: [idW], p_shifts: true, p_hours: true, p_wages: true });
    const row = (k, person, name, min, rate) => ({ source: `sp/${k}`, shift: 'sp', person, name, place: '', day: D, min, rate });
    await rpc('hours_save', { p_token: boss, p_rows: [row('w', idW, 'Wendy', 301, 7001), row('l', idL, 'Leo', 302, 7002), row('n', null, 'Nobody', 303, 7003)], p_tips: [{ shift: 'sp', day: D, place: '', amount: 7777 }], p_remove: [] });
    r = await span(boss); ok('span: the manager gets everyone and the tip of the day', ['sp/w', 'sp/l', 'sp/n'].length === r.rows.filter((x) => x.shift === 'sp').length && r.tips.some((t) => t.amount === 7777) && r.role === 'manager', r);
    ok('span: the dev gets the same', JSON.stringify((await span(dev)).rows.map((x) => x.id)) === JSON.stringify(r.rows.map((x) => x.id)), 0);
    r = await span(w2); ok('span: a worker gets ONLY their own row', r.rows.length > 0 && r.rows.every((x) => x.mine && x.person === idW) && r.rows.some((x) => x.min === 301 && x.rate === 7001) && !r.tips.length && !/7002|7003|7777|Leo"|Nobody/.test(digits({ ...r, viewers: 0 })), r);
    r = await span(l4); ok('span: a leader gets ONLY their own row, also when the group is open to them', r.rows.length > 0 && r.rows.every((x) => x.mine) && !r.tips.length && !/7001|7003|7777|Wendy|Nobody/.test(digits(r)), r);
    r = await wage(l4); ok('span: and the screen of the group still works as before', r.rows.some((x) => x.min === 301), r);
    for (const [who, t] of [['a stranger', newToken()], ['no token', null], ['quotes', "' or 1=1 --"]]) { r = await span(t); ok(`span: ${who} gets nothing`, r.error === 'out' && Object.keys(r).length === 1, r); }
    ok('span: strange dates are refused', (await span(boss, D, day(next - 1))).error === 'bad' && (await span(boss, '2020-01-01', '2026-12-31')).error === 'bad' && (await span(boss, null, D)).error === 'bad', 0);
    r = await span(boss, day(next + 1), day(next + 2)); ok('span: only the dates that were asked', !r.rows.some((x) => x.shift === 'sp') && !r.tips.some((x) => x.shift === 'sp'), r);
    const [wr, lr, nr] = ['w', 'l', 'n'].map((k) => `sp/${k}`); void [wr, lr, nr];
    const ids = Object.fromEntries((await span(boss)).rows.filter((x) => x.shift === 'sp').map((x) => [x.min, x.id])); await rpc('tip_split', { p_token: boss, p_shift: 'sp', p_parts: { [ids[301]]: 1111, [ids[302]]: 2222, [ids[303]]: 4444 } });
    r = await span(w2); ok('span: a worker sees only their own part of the tip', r.rows.some((x) => x.tip === 1111) && !/2222|4444|7777/.test(digits(r)), r);

    const had = (await state(dev)).dev.allow; ok('versions: the dev sees what is open to whom', had.all >= 1 && had.manager >= had.all && (await state(dev)).may === 999, had);
    for (const [who, t] of [['the manager', boss], ['a worker', w2], ['a leader', l4], ['a stranger', newToken()], ['no token', null]]) for (const to of ['manager', 'all']) { r = await allow(t, to, 500); ok(`versions: ${who} CAN NOT open one (${to})`, r.error === 'dev' && Object.keys(r).length === 1, r); }
    ok('versions: and nothing changed', JSON.stringify((await state(dev)).dev.allow) === JSON.stringify(had), 0);
    ok('versions: nonsense is refused', (await allow(dev, 'worker', 20)).error === 'bad' && (await allow(dev, 'all', 0)).error === 'bad' && (await allow(dev, 'all', null)).error === 'bad' && (await allow(dev, null, 20)).error === 'bad', 0);
    await allow(dev, 'all', 19); for (const t of [boss, w2, l4]) await state(t, 19);
    const all4 = async (t) => [await state(t), await span(t), await wage(t), await rpc('reports', { p_token: t }), await rpc('users', { p_token: t }), await rpc('team', { p_token: t, p_week: D }), await rpc('places', { p_token: t }), await rpc('pick', { p_token: t, p_shift: idW }), await rpc('report_add', { p_token: t, p_id: crypto.randomUUID(), p_text: 'x' }), await rpc('fixes', { p_token: t })];
    for (const [who, t] of [['the manager', boss], ['a leader', l4], ['a worker', w2]]) {
      r = await state(t, 24); ok(`versions: 24 is not open to ${who}`, r.error === 'early' && Object.keys(r).length === 1, r);
      r = await all4(t); ok(`versions: with 24 ${who} gets NOTHING from any question`, r.every((x) => x.error === 'early' && Object.keys(x).length === 1), r); r = await status(t); ok(`versions: and hears which one is open (${who})`, r.may === 19 && !r.in && !('news' in r), r);
      if (window.db) for (const q of ['hours', 'wages', 'tips', 'codes']) { r = await raw(`select * from yomit.${q}`, t); ok(`RLS, a version that is not open: no rows of ${q} for ${who}`, r === 0 || typeof r === 'string', r); }
      r = await state(t, 19); ok(`versions: back in 19 everything works again for ${who}, without a code`, r.status === 'ok' && (await span(t)).ok, r);
    }
    ok('versions: the dev uses 24 meanwhile', (await state(dev, 24)).status === 'ok', 0);
    r = await allow(dev, 'manager', 24); ok('versions: the dev opens 24 to the manager only', r.ok && r.manager === 24 && r.all === 19, r);
    ok('versions: now the manager enters 24', (await state(boss, 24)).status === 'ok' && (await status(boss)).may === 24 && (await span(boss)).ok, 0);
    ok('versions: and the others still do not', (await state(w2, 24)).error === 'early' && (await state(l4, 24)).error === 'early' && (await status(w2)).may === 19, 0); for (const t of [w2, l4]) await state(t, 19);
    r = (await state(dev)).dev.phones; ok('versions: the dev sees who is on which', r.some((x) => x.role === 'manager' && x.app === 24) && r.some((x) => x.role === 'worker' && x.app === 19), r);
    await allow(dev, 'manager', 19); ok('versions: the dev takes it back from the manager', (await state(boss)).error === 'early' && (await state(boss, 19)).status === 'ok', 0);
    r = await allow(dev, 'all', 24); ok('versions: opened to everyone', r.all === 24 && r.manager === 24 && (await state(w2, 24)).status === 'ok' && (await state(l4, 24)).status === 'ok' && (await state(boss, 24)).status === 'ok', r);
    r = await login('Leo', (await users(dev)).people.find((p) => p.id === idL).code, newToken(), '7.7.7.9'); ok('versions: a code is still for one phone', r.error === 'busy', r);
    await rpc('hours_save', { p_token: boss, p_rows: [], p_tips: [{ shift: 'sp', day: D, place: '', amount: 0 }], p_remove: ['sp/w', 'sp/l', 'sp/n'] }); await allow(dev, 'all', 900);
  }
  /* Version 15: places, messages about problems, and an older version while the app is stopped */
  {
    const id1 = crypto.randomUUID(), id2 = crypto.randomUUID(), bad = [['a worker', w2], ['a stranger', newToken()], ['no token', null]], place = (t, id, name, note = '', gone = false) => rpc('place_save', { p_token: t, p_id: id, p_name: name, p_note: note, p_gone: gone });
    r = await place(boss, null, ' Hall  One ', 'Main st'); ok('places: the manager adds one', r.ok && r.id, r); const hall = r.id;
    r = await place(dev, null, 'hall one'); ok('places: the same name twice is refused', r.error === 'place', r);
    r = await rpc('places', { p_token: dev }); ok('places: the dev sees the one of the manager', r.list.some((x) => x.id === hall && x.name === 'Hall One' && x.note === 'Main st'), r);
    for (const [who, t] of bad) { r = await rpc('places', { p_token: t }); ok(`places: ${who} CAN NOT see them`, r.error === 'manager' && !r.list, r); r = await place(t, hall, 'X'); ok(`places: ${who} CAN NOT change one`, r.error === 'manager', r); r = await place(t, null, 'X'); ok(`places: ${who} CAN NOT add one`, r.error === 'manager', r); }
    r = await place(boss, hall, 'Hall One', '', true); const gone = (await rpc('places', { p_token: boss })).list.find((x) => x.id === hall); ok('places: removing only marks it', r.ok && gone?.gone === true, gone);
    ok('places: nonsense is refused', (await place(boss, null, '  ')).error === 'bad' && (await place(boss, crypto.randomUUID(), 'Y')).error === 'gone', 0);

    const write = (t, id, text, app = 17) => rpc('report_add', { p_token: t, p_id: id, p_text: text, p_app: app }), list = (t) => rpc('reports', { p_token: t }), mark = (t, id, s) => rpc('report_state', { p_token: t, p_id: id, p_state: s });
    const n0 = (await status(dev)).news; r = await write(w2, id1, '<b>it broke</b>'); ok('messages: a worker writes', r.ok, r); r = await write(w2, id1, 'again'); ok('messages: the same one twice is kept once', r.ok && (await list(w2)).list.length === 1, r);
    r = await write(boss, id1, 'mine'); ok('messages: nobody writes over the message of another', r.error === 'bad' && (await list(dev)).list.find((x) => x.id === id1).text === '<b>it broke</b>', r);
    r = await write(boss, id2, 'from the manager'); ok('messages: the manager writes too', r.ok, r);
    r = await list(w2); ok('messages: a worker sees ONLY their own', r.list.length === 1 && r.list[0].id === id1 && r.list[0].mine && r.list[0].state === 'new' && r.list[0].name === null && !r.all && !r.can, r);
    r = await list(boss); ok('messages: the manager sees all, with a name, a time and a version', r.all && !r.can && r.list.length >= 2 && r.list.find((x) => x.id === id1).name && r.list.find((x) => x.id === id1).app === 17 && /T\d\d:\d\d$/.test(r.list[0].at), r);
    r = await list(dev); ok('messages: the dev sees all and may change', r.all && r.can && r.list.length >= 2, r);
    ok('messages: the dev and the manager hear that there are new ones, and nobody else does', (await status(dev)).news === n0 + 2 && (await status(boss)).news >= 1 && (await status(w2)).news === undefined && (await status(newToken())).news === undefined, 0);
    for (const [who, t] of [['the manager', boss], ...bad]) { r = await mark(t, id1, 'done'); ok(`messages: ${who} CAN NOT change the state`, r.error === 'dev', r); }
    ok('messages: and it did not change', (await list(w2)).list[0].state === 'new', 0);
    r = await mark(dev, id1, 'doing'); ok('messages: the dev changes it, and the writer sees it', r.ok && (await list(w2)).list[0].state === 'doing', r);
    ok('messages: another state is refused', (await mark(dev, id1, 'x')).error === 'bad' && (await mark(dev, id1, null)).error === 'bad' && (await mark(dev, crypto.randomUUID(), 'done')).error === 'gone', 0);
    for (const [who, t] of bad.slice(1)) { r = await list(t); ok(`messages: ${who} CAN NOT read`, r.error === 'out' && !r.list, r); r = await write(t, crypto.randomUUID(), 'x'); ok(`messages: ${who} CAN NOT write`, r.error === 'out', r); }
    r = await rpc('reports_seen', { p_token: w2 }); ok('messages: a worker CAN NOT mark them as read', r.error === 'manager', r);
    await rpc('reports_seen', { p_token: boss }); ok('messages: read by the manager, still new for the dev', (await status(boss)).news === 0 && (await status(dev)).news === n0 + 2, 0); await rpc('reports_seen', { p_token: dev }); ok('messages: read by the dev', (await status(dev)).news === 0, 0);
    ok('messages: empty is refused', (await write(w2, crypto.randomUUID(), ' \n ')).error === 'bad' && (await write(w2, null, 'x')).error === 'bad', 0);
    for (let i = 0; i < 9; i++) await write(w2, crypto.randomUUID(), `m${i}`); r = await write(w2, crypto.randomUUID(), 'too many'); ok('messages: no more than 10 in an hour', r.error === 'much', r);

    const power = (t, stop, back) => rpc('power', { p_token: t, p_stop: stop, ...(back === undefined ? {} : { p_back: back }) }), move = (t, v) => rpc('back', { p_token: t, p_version: v });
    r = await move(w2, 16); ok('back: nothing to go back to while the app is open', r.error === 'noback', r);
    for (const [who, t] of [['the manager', boss], ...bad]) { r = await power(t, true, 16); ok(`back: ${who} CAN NOT stop the app with a version`, r.error === 'dev' && !(await status(null)).stopped, r); }
    r = await power(dev, true, 0); ok('back: a version that can not be is refused', r.error === 'bad', r);
    r = await power(dev, true, 16); ok('back: the dev stops and chooses 16', r.ok && r.back === 16, r);
    r = await status(w2); ok('back: a worker hears which version', r.stopped && !r.open && r.back === 16, r); r = await status(newToken()); ok('back: a stranger does not', r.back === undefined, r);
    ok('back: before agreeing everything is closed', (await see(w2)).error === 'stopped' && (await see(boss)).error === 'stopped' && (await rpc('places', { p_token: boss })).error === 'stopped', 0);
    ok('back: messages still work while it is closed', (await write(boss, crypto.randomUUID(), 'closed?')).ok && (await list(w2)).list.length === 10, 0);
    ok('back: only the version that was chosen', (await move(w2, 15)).error === 'noback' && (await move(w2, null)).error === 'noback' && (await see(w2)).error === 'stopped', 0); r = await move(newToken(), 16); ok('back: a stranger CAN NOT', r.error === 'stopped', r);
    r = await move(w2, 16); ok('back: a worker agrees, and is inside', r.ok && (await see(w2)).status === 'ok' && (await status(w2)).open && (await status(w2)).in, r);
    ok('back: with the same rights as always', (await rpc('users', { p_token: w2 })).error === 'stopped' && (await rpc('places', { p_token: w2 })).error === 'stopped' && !(await see(w2)).people && (await power(w2, false)).error !== undefined && (await status(w2)).stopped, 0);
    ok('back: the others are still outside', (await see(boss)).error === 'stopped', 0); await move(boss, 16); ok('back: the manager too, and works as a manager', (await rpc('users', { p_token: boss })).ok && (await rpc('places', { p_token: boss })).ok, 0);
    await power(dev, true, 15); ok('back: when the dev chooses another version, everyone has to agree again', (await see(w2)).error === 'stopped' && (await see(boss)).error === 'stopped', 0);
    await power(dev, true); ok('back: the older app stops without a version', (await status(w2)).back === null && (await see(w2)).error === 'stopped', 0);
    await power(dev, true, 16); await power(dev, false); await power(dev, true, 16); ok('back: a new stop needs a new yes', (await see(w2)).error === 'stopped', 0); await power(dev, false); ok('back: and then all is open again', (await see(w2)).status === 'ok' && (await see(boss)).status === 'ok' && !(await status(w2)).stopped && (await status(w2)).back === undefined, 0);
    if (window.db) for (const t of ['places', 'reports', 'power', 'devices']) { let shut = false; await db.exec('begin; set local role anon'); try { await db.query(`select * from yomit.${t}`); } catch { shut = true; } await db.exec('rollback'); ok(`RLS: the table ${t} is closed to the internet`, shut, 0); }
  }
  /* Version 25: the talk about a message, notices to the phone, and errors */
  {
    const uuid = () => crypto.randomUUID(), chat = (t, id) => rpc('chat', { p_token: t, p_report: id }), say = (t, rep, text, id = uuid()) => rpc('chat_add', { p_token: t, p_id: id, p_report: rep, p_text: text }), list = async (t) => (await rpc('reports', { p_token: t })).list || [], sure = (x) => JSON.stringify(x);
    const N = await rpc('person_add', { p_token: boss, p_name: 'Nir' }), nir = newToken(); await login('Nir', N.code, nir, '5.5.5.5'); const idN = (await see(boss)).people.find((p) => p.name === 'Nir').id;
    const T1 = await rpc('trial', { p_token: dev, p_do: 'code', p_role: 'manager' }), tm = newToken(); await login('', T1.code, tm, '5.5.5.6');
    if (window.db) await db.query("update yomit.trial_reports set at = at - interval '2 hours'"); const rn = uuid(), rb = uuid(), rd = uuid(), rt = uuid(); for (const [t, id, text] of [[nir, rn, 'nir writes'], [boss, rb, 'boss writes'], [dev, rd, 'dev writes'], [tm, rt, 'test writes']]) { r = await rpc('report_add', { p_token: t, p_id: id, p_text: text }); ok(`chat: ${text}`, r.ok, r); }
    const strangers = [['another worker', w2], ['a stranger', newToken()], ['no token', null], ['quotes', "' or 1=1 --"]];
    r = await say(dev, rn, 'SECRETTALK one'); ok('chat: the dev writes to the one who reported', r.ok, r);
    ok('chat: the one who reported hears of it, and nobody else', (await status(nir)).chats === 1 && !('chats' in await status(boss)) && !('chats' in await status(w2)) && !('chats' in await status(tm)) && !('chats' in await status(newToken())), 0);
    r = await chat(nir, rn); ok('chat: and reads it', r.ok && r.list.length === 1 && r.list[0].text === 'SECRETTALK one' && !r.list[0].mine, r); ok('chat: then it is not new', !('chats' in await status(nir)), 0);
    r = await say(nir, rn, 'SECRETTALK two'); ok('chat: and answers', r.ok && (await status(dev)).chats === 1, r); r = await chat(dev, rn); ok('chat: the dev sees both, in order', r.list.map((x) => x.mine).join() === 'true,false' && r.list[0].seen, r);
    for (const [who, t] of [['THE MANAGER', boss], ['the test manager', tm], ...strangers]) {
      r = await chat(t, rn); ok(`chat: ${who} CAN NOT read the talk of another`, !!r.error && !r.list, r); r = await say(t, rn, 'hello'); ok(`chat: ${who} CAN NOT write in it`, !!r.error && !r.ok, r);
      const all = sure([await rpc('reports', { p_token: t }), await status(t), await see(t), await rpc('backups', { p_token: t }), await rpc('users', { p_token: t }), await rpc('crashes', { p_token: t })]); ok(`chat: ${who} finds nothing of it anywhere`, !all.includes('SECRETTALK'), all);
    }
    ok('chat: the manager still sees the message and its state, without a sign of the talk', (await list(boss)).some((x) => x.id === rn && x.text === 'nir writes' && x.state === 'new' && x.chat === null), 0);
    ok('chat: after all that, two lines', (await chat(dev, rn)).list.length === 2, 0);
    r = await say(boss, rb, 'mine'); ok('chat: the manager talks about the message of the manager', r.ok && (await chat(boss, rb)).list.length === 1 && (await list(boss)).find((x) => x.id === rb).chat.n === 1, r); r = await chat(nir, rb); ok('chat: and a worker does not see that one', r.error === 'private', r);
    ok('chat: nobody has a talk with themselves', (await chat(dev, rd)).error === 'private' && (await chat(boss, rd)).error === 'private', 0);
    r = await say(tm, rt, 'SECRETTEST talk'); ok('chat: the test user talks with the dev', r.ok && (await chat(dev, rt)).list.length === 1, r); await say(dev, rt, 'back'); ok('chat: and only it hears', (await status(tm)).chats === 1 && !('chats' in await status(boss)) && (await chat(boss, rt)).error === 'private' && (await chat(nir, rt)).error === 'private', 0); await chat(tm, rt);
    const same = uuid(); await say(nir, rn, 'once', same); r = await say(nir, rn, 'twice', same); ok('chat: sent twice is kept once', r.ok && (await chat(dev, rn)).list.filter((x) => /once|twice/.test(x.text)).map((x) => x.text).join() === 'once', r);
    r = await say(boss, rb, 'over', same); ok('chat: nobody writes over a line of another', r.error === 'bad', r); ok('chat: empty is refused', (await say(nir, rn, ' \n')).error === 'bad' && (await say(nir, rn, 'x', null)).error === 'bad' && (await say(nir, null, 'x')).error === 'private', 0);
    for (let i = 0; i < 32; i++) r = await say(nir, rn, `n${i}`); ok('chat: no more than 30 in an hour', r.error === 'much', r);
    await rpc('power', { p_token: dev, p_stop: true }); ok('chat: works also while the app is stopped', (await chat(nir, rn)).ok && (await say(boss, rb, 'closed')).ok, 0); await rpc('power', { p_token: dev, p_stop: false });

    /* errors */
    const crash = (t, text) => rpc('crash', { p_token: t, p_text: text, p_app: 25 }); r = await crash(nir, 'x is not a function'); await crash(nir, 'x is not a function'); ok('errors: a phone tells of an error', r.ok, r);
    r = await rpc('crashes', { p_token: dev }); ok('errors: the dev sees it, once, with a count', r.list.filter((x) => x.name === 'Nir').length === 1 && r.list.find((x) => x.name === 'Nir').n === 2, r);
    for (const [who, t] of [['the manager', boss], ['the test manager', tm], ...strangers]) { r = await rpc('crashes', { p_token: t }); ok(`errors: ${who} CAN NOT see them`, !!r.error && !r.list, r); }
    for (const [who, t] of strangers.slice(1)) { r = await crash(t, 'x'); ok(`errors: ${who} CAN NOT write one`, r.error === 'out', r); } ok('errors: empty is refused', (await crash(nir, ' ')).error === 'bad', 0);
    for (let i = 0; i < 25; i++) r = await crash(nir, `e${i}`); ok('errors: a flood is stopped', r.error === 'much', r);

    /* notices */
    const push = (t, o = {}) => rpc('push', { p_token: t, ...o }), sub = (k, host = 'fcm.googleapis.com/fcm/send') => ({ endpoint: `https://${host}/${k}`, p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) });
    for (const [who, t] of [['a worker', nir], ['the test manager', tm], ...strangers.slice(1)]) for (const o of [{}, { p_do: 'on', p_sub: sub('x') }, { p_do: 'test' }]) { r = await push(t, o); ok(`notices: ${who} CAN NOT use them (${o.p_do || 'look'})`, !!r.error && !r.ok, r); }
    for (const e of ['http://fcm.googleapis.com/x', 'https://evil.example/x', 'https://fcm.googleapis.com.evil.example/x', 'https://evil.example/?https://fcm.googleapis.com/x', 'https://127.0.0.1/x']) { r = await push(boss, { p_do: 'on', p_sub: { ...sub('x'), endpoint: e } }); ok(`notices: the address ${e} is refused`, r.error === 'bad', r); }
    ok('notices: nonsense is refused', (await push(boss, { p_do: 'on' })).error === 'bad' && (await push(boss, { p_do: 'x' })).error === 'bad' && (await push(boss, { p_do: 'test' })).error === 'gone', 0);
    r = await push(boss, { p_do: 'on', p_sub: sub('manager') }); ok('notices: the manager switches them on', r.ok && r.on, r); r = await push(dev, { p_do: 'on', p_sub: sub('dev', 'web.push.apple.com') }); ok('notices: and the dev, on an iPhone', r.ok && r.on, r);
    if (window.db) {
      const json = (x) => (typeof x === 'string' ? JSON.parse(x) : x), take = async () => json((await db.query('select yomit.push_take() j')).rows[0].j), waiting = async () => (await db.query('select to_role, title, body from yomit.pushes where taken_at is null order by id')).rows, clear = () => db.query('update yomit.pushes set taken_at = now() where taken_at is null');
      const told = async (what) => { await clear(); await what(); return waiting(); }, only = (l, role, n = 1) => l.length === n && l.every((x) => x.to_role === role);
      await db.query(`select yomit.push_key_make('pub', '{"d": "PRIVATEKEY"}')`); await clear();
      const day = (n) => new Date(Date.parse(D) + n * 864e5).toISOString().slice(0, 10), D9 = day(28), save = (t, o = {}) => rpc('shift_save', { p_token: t, p_id: null, p_day: D9, p_starts: '08:00', p_ends: '14:00', p_title: 'Cafe', p_need: 3, ...o });
      let l = await told(() => save(boss)); ok('notices: what the manager does is not told to the manager', !l.length, l);
      await rpc('week', { p_token: boss, p_week: D9, p_state: 'open' }); const S = (await see(boss, D9)).shifts[0].id;
      l = await told(() => rpc('pick', { p_token: nir, p_shift: S })); ok('notices: a worker chooses, and ONLY the manager hears who and what', only(l, 'manager') && l[0].title === 'Nir' && /08:00-14:00, Cafe/.test(l[0].body), l);
      l = await told(() => rpc('unpick', { p_token: nir, p_shift: S })); ok('notices: a worker cancels', only(l, 'manager') && l[0].body.startsWith('ביטול'), l);
      l = await told(() => rpc('unpick', { p_token: nir, p_shift: S })); ok('notices: something that was refused is not told', !l.length, l);
      l = await told(() => rpc('assign', { p_token: dev, p_shift: S, p_person: idN, p_on: true })); ok('notices: the dev puts someone in', only(l, 'manager') && l[0].body.includes('Nir'), l);
      l = await told(() => save(dev, { p_id: S, p_starts: '09:00' })); ok('notices: the dev changes a shift, with what it was', only(l, 'manager') && /09:00-14:00.*08:00-14:00/.test(l[0].body), l);
      l = await told(() => save(dev, { p_starts: '18:00', p_ends: '20:00' })); ok('notices: the dev adds a shift', only(l, 'manager') && l[0].body.startsWith('משמרת חדשה'), l); const S2 = (await see(boss, D9)).shifts.find((s) => s.starts === '18:00').id;
      l = await told(() => rpc('move', { p_token: dev, p_from: S, p_to: S2, p_person: idN })); ok('notices: the dev moves someone: into one and out of the other', only(l, 'manager', 2), l);
      l = await told(() => rpc('week_copy', { p_token: dev, p_from: D9, p_to: day(35) })); ok('notices: the dev copies a week', only(l, 'manager'), l);
      l = await told(() => rpc('shift_remove', { p_token: dev, p_id: S2 })); ok('notices: the dev removes a shift', only(l, 'manager') && l[0].body.startsWith('מחיקת'), l);
      const hours = (t, min, rate = 8321, amount = 9753) => rpc('hours_save', { p_token: t, p_rows: [{ source: 'pu/n', shift: 'pu', person: idN, name: 'Nir', place: '', day: H, min, rate }], p_tips: [{ shift: 'pu', day: H, place: '', amount }], p_remove: [] });
      l = await told(() => hours(dev, 300)); ok('notices: the dev writes hours: who, when and how many, and NO money', only(l, 'manager') && /Nir 5:00/.test(l[0].body) && !/8321|83\.21|9753|97\.53|₪/.test(sure(l)), l);
      l = await told(() => hours(dev, 300)); ok('notices: the same hours again are not told', !l.length, l); l = await told(() => hours(boss, 330)); ok('notices: hours of the manager are not told', !l.length, l);
      const hour = (await wage(boss, D)).rows.find((x) => x.shift === 'pu').id; l = await told(() => rpc('hour_fix', { p_token: dev, p_hour: hour, p_min: 360 })); ok('notices: the dev corrects hours', only(l, 'manager') && /6:00.*5:30/.test(l[0].body) && !/₪|8321/.test(sure(l)), l);
      l = await told(() => rpc('hours_save', { p_token: dev, p_rows: [], p_tips: [{ shift: 'pu', day: H, place: '', amount: 0 }], p_remove: ['pu/n'] })); ok('notices: the dev removes hours', only(l, 'manager') && /נמחקה/.test(l[0].body), l);
      l = await told(async () => { for (const [t, f, a] of [[nir, 'hours_save', { p_rows: [], p_tips: [], p_remove: [] }], [tm, 'pick', { p_shift: S }], [nir, 'shift_remove', { p_id: S }]]) await rpc(f, { p_token: t, ...a }); }); ok('notices: what was refused, and the test user, are not told', !l.length, l);
      const probe = await rpc('person_add', { p_token: dev, p_name: 'בדיקה א' }), pt = newToken(); await login('בדיקה א', probe.code, pt, '5.5.5.7'); l = await told(() => rpc('pick', { p_token: pt, p_shift: S })); ok('notices: the made-up workers of the security check are not told', !l.length, l); await rpc('person_remove', { p_token: dev, p_person: (await see(boss)).people.find((p) => p.name === 'בדיקה א').id });
      await db.query("update yomit.reports set at = at - interval '2 hours'"); await db.query("update yomit.trial_reports set at = at - interval '2 hours'"); await db.query("update yomit.chats set at = at - interval '2 hours'"); await db.query("update yomit.crashes set at = at - interval '2 hours', last = last - interval '2 hours'");
      l = await told(() => rpc('report_add', { p_token: boss, p_id: uuid(), p_text: 'broken too' })); ok('notices: also when the manager writes it', only(l, 'dev'), l); l = await told(() => rpc('report_add', { p_token: w2, p_id: uuid(), p_text: 'broken' })); ok('notices: and when a worker does', only(l, 'dev') && l[0].title.includes('Wendy') === (l[0].title !== ''), l);
      l = await told(() => rpc('report_add', { p_token: dev, p_id: uuid(), p_text: 'own' })); ok('notices: the dev is not told about the own one', !l.length, l); l = await told(() => rpc('report_add', { p_token: tm, p_id: uuid(), p_text: 'test' })); ok('notices: from the test user only to the dev, marked', (only(l, 'dev') && l[0].title.startsWith('בדיקה')), l);
      l = await told(() => say(nir, rn, 'answer')); ok('notices: an answer in the talk goes only to the dev', only(l, 'dev'), l); l = await told(() => say(dev, rb, 'to the manager')); ok('notices: the manager gets no notice about problems, not even of an answer', !l.length, l);
      l = await told(() => crash(nir, 'new error')); ok('notices: an error goes only to the dev', only(l, 'dev'), l); l = await told(() => crash(nir, 'new error')); ok('notices: the same error is told once', !l.length, l);
      /* sending */
      await clear(); await rpc('pick', { p_token: nir, p_shift: S }); await rpc('unpick', { p_token: nir, p_shift: S }); await crash(nir, 'another'); let q = await take();
      ok('sending: each notice only to the phone it is for', q.jobs.length >= 1 && q.jobs.every((j) => j.to.length === 1 && j.to[0].endpoint.endsWith(/שגיאה/.test(j.title) ? '/dev' : '/manager')), q.jobs); ok('sending: nothing is sent twice', !(await take()).jobs.length, 0);
      await push(boss, { p_do: 'test' }); q = await take(); ok('sending: a try goes only to the phone that asked', q.jobs.length === 1 && q.jobs[0].to.length === 1 && q.jobs[0].to[0].endpoint.endsWith('/manager'), q.jobs); for (let i = 0; i < 6; i++) r = await push(boss, { p_do: 'test' }); ok('sending: not too many tries', r.error === 'much', r); await clear();
      await push(dev, { p_do: 'on', p_sub: sub('manager') }); q = (await db.query('select count(*)::int n from yomit.push_subs')).rows[0].n; ok('sending: one address belongs to one phone', q === 1, q); await push(dev, { p_do: 'on', p_sub: sub('dev') }); await push(boss, { p_do: 'on', p_sub: sub('manager') });
      const S0 = async (good) => { await db.query("update yomit.site set at = now() - interval '5 minutes'"); await db.query('select yomit.site_seen($1)', [good]); };
      l = await told(() => S0(false)); ok('site: one failure is not told', !l.length, l); l = await told(() => S0(false)); ok('site: two in a row are told, only to the dev', only(l, 'dev'), l); l = await told(() => S0(false)); ok('site: and not again and again', !l.length, l); l = await told(() => S0(true)); ok('site: and when it is back', only(l, 'dev'), l); l = await told(() => S0(true)); ok('site: a good answer is not told', !l.length, l);
      await push(boss, { p_do: 'off' }); await clear(); await rpc('assign', { p_token: dev, p_shift: S, p_person: idN, p_on: true }); q = await take(); ok('sending: after switching off nothing is sent', q.jobs.every((j) => !j.to.length), q.jobs); await push(boss, { p_do: 'on', p_sub: sub('manager') });
      /* the keys and the lists */
      const answers = sure([await push(boss), await push(dev), await see(dev), await status(dev), await rpc('backups', { p_token: dev })]); ok('notices: the private key is in no answer', answers.includes('pub') && !answers.includes('PRIVATEKEY'), 0);
      ok('notices: nor in the backup', !sure((await db.query('select yomit.snapshot() s')).rows).includes('PRIVATEKEY'), 0); { const d = json((await db.query('select yomit.snapshot() s')).rows[0].s); ok('the talks and the errors are in the backup', d.chats.length > 5 && d.crashes.length > 3, 0); }
      for (const t of [boss, dev, nir, tm, '']) for (const x of ['select * from yomit.chats', 'delete from yomit.chats', 'select * from yomit.crashes', 'select * from yomit.push_key', 'select * from yomit.push_subs', 'select * from yomit.pushes', "insert into yomit.pushes (to_role, title, body) values ('dev', 'x', 'x')", 'select yomit.push_take()', "select yomit.tell('dev', 'x', 'x')", 'select yomit.site_seen(false)', `select yomit.chat_side('x', '${rn}')`, "select yomit.push_call('{}')"]) { r = await raw(x, t); ok(`RLS, version 25: CAN NOT ${x}`, typeof r === 'string' && r.startsWith('refused'), r); }
      const n0 = (await db.query('select count(*)::int n from yomit.log')).rows[0].n; for (const t of [boss, nir, tm, '']) await raw("select yomit.told_hours('{x}')", t); ok('RLS, version 25: the small helper writes nothing for whoever is not the dev', (await db.query('select count(*)::int n from yomit.log')).rows[0].n === n0, 0);
      /* a notice that fails never stops the work */
      await db.query('alter table yomit.pushes rename to pushes_x'); r = await rpc('unpick', { p_token: nir, p_shift: S }); const r2 = await rpc('report_add', { p_token: nir, p_id: uuid(), p_text: 'still' }); await db.query('alter table yomit.pushes_x rename to pushes'); ok('notices: when they are broken, everything else is saved', r.ok && r2.ok, [r, r2]);
      /* joining two workers takes the talk along */
      const M = await rpc('person_add', { p_token: boss, p_name: 'Niro' }), nt = newToken(); await login('Niro', M.code, nt, '5.5.5.8'); r = await rpc('person_merge', { p_token: boss, p_from: idN, p_to: (await see(boss)).people.find((p) => p.name === 'Niro').id }); ok('chat: when two workers become one, the talk moves too', r.ok && (await chat(nt, rn)).list?.length > 2 && !!(await chat(nir, rn)).error, r);
    }
    /* ---------- a shift that the worker writes, and one shift on a date (version 23) ---------- */
    {
      const day0 = (n) => { const x = new Date(Date.now() + n * 864e5); return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(x); }, id = () => crypto.randomUUID();
      const mk = async (name, ip) => { const p = await rpc('person_add', { p_token: boss, p_name: name }), t = newToken(); await login(name, p.code, t, ip); return { t, id: p.id }; };
      const U = await mk('Uma', '6.6.6.1'), V = await mk('Vic', '6.6.6.2'), Z = await mk('Zoe', '6.6.6.3'), LD = await mk('Lou', '6.6.6.4');
      await rpc('group_save', { p_token: boss, p_id: null, p_name: 'Adders', p_leader: LD.id, p_members: [U.id], p_shifts: true, p_hours: true, p_wages: false });
      const place = (await rpc('place_save', { p_token: boss, p_id: null, p_name: 'Bakery', p_note: 'secret note', p_gone: false })).id, gonePlace = (await rpc('place_save', { p_token: boss, p_id: null, p_name: 'Closed', p_note: '', p_gone: false })).id;
      await rpc('place_save', { p_token: boss, p_id: gonePlace, p_name: 'Closed', p_note: '', p_gone: true });
      const add = (t, o = {}) => rpc('shift_add', { p_token: t, p_id: id(), p_day: day0(0), p_place: place, p_min: 300, ...o }), sp = (t, a = day0(-40), b = day0(0)) => rpc('span', { p_token: t, p_from: a, p_to: b });
      const gives = (t, k, person, d, o = {}) => rpc('hours_save', { p_token: t, p_rows: [{ source: `${k}/a`, shift: k, person, name: 'x', place: '', day: d, min: 200, rate: 5100, ...o }], p_tips: [], p_remove: [] });
      await db.query('update yomit.devices set app = 26'); /* every phone here has the version that knows the word */
      const total = async () => (await db.query("select count(*)::int n, sum(minutes)::int m, md5(string_agg(source || minutes || day || coalesce(person_id::text, '') || (gone_at is null), ',' order by source)) h from yomit.hours where added_at is null")).rows[0], was = window.db ? await total() : null;
      await gives(boss, 'ad0', U.id, day0(-30));
      let mark = (await rpc('status', { p_token: boss })).mark;

      /* adding */
      r = await add(U.t, { p_starts: '08:00', p_ends: '13:30', p_min: null }); ok('add: a worker adds a shift of today', r.ok, r);
      let mine = (await sp(U.t)).rows.filter((x) => x.added); ok('add: with the hours from and to, and the length counted by the server', mine.length === 1 && mine[0].min === 330 && mine[0].starts === '08:00' && mine[0].ends === '13:30' && mine[0].late === false && mine[0].place === 'Bakery', mine);
      ok('add: the wage is the last one that the manager wrote', mine[0].rate === 5100, mine);
      for (const [who, t] of [['the manager', boss], ['the dev', dev]]) { r = (await sp(t)).rows.find((x) => x.person === U.id && x.added); ok(`add: ${who} sees it at once, with the name`, r?.name === 'Uma' && r.min === 330, r); r = await rpc('added', { p_token: t }); ok(`add: and in the list of what was added`, r.rows.some((x) => x.name === 'Uma' && x.min === 330), r); }
      r = (await rpc('status', { p_token: boss })).mark; ok('add: the app of the manager hears that something changed', r && r !== mark, [mark, r]); ok('add: a worker does not hear it', !('mark' in await rpc('status', { p_token: V.t })), 0);
      r = await add(U.t, { p_day: day0(-5), p_min: 245 }); mine = (await sp(U.t)).rows.find((x) => x.day === day0(-5)); ok('late: a shift that was forgotten, by the number of hours', r.ok && mine.late === true && mine.min === 245 && !('starts' in mine), [r, mine]);
      ok('late: the manager sees the sign', (await rpc('added', { p_token: boss })).rows.find((x) => x.day === day0(-5)).late === true, 0);
      r = await add(U.t, { p_day: day0(-6), p_starts: '22:00', p_ends: '04:00', p_min: 9 }); mine = (await sp(U.t)).rows.find((x) => x.day === day0(-6)); ok('add: over midnight', r.ok && mine.min === 360, [r, mine]);
      r = await add(LD.t, { p_day: day0(-2) }); ok('add: a leader too, and only for themselves', r.ok && (await sp(LD.t)).rows.length === 1, r);
      r = (await sp(LD.t)).rows[0]; ok('add: without any wage yet it is 0, and not a guess', r.rate === 0, r);

      /* the same date twice */
      r = await add(U.t); ok('twice: the same worker, the same date: refused', r.error === 'twice', r); r = await add(U.t, { p_day: day0(-5), p_starts: '20:00', p_ends: '21:00' }); ok('twice: also at other hours', r.error === 'twice', r);
      r = await add(U.t, { p_day: day0(-30) }); ok('twice: also when the manager wrote the first one', r.error === 'twice', r);
      r = await gives(boss, 'ad1', U.id, day0(-5)); ok('twice: the manager is stopped too, and hears who and when', r.error === 'twice' && r.list[0].name === 'Uma' && r.list[0].day === day0(-5), r); r = await gives(dev, 'ad1', U.id, day0(-5)); ok('twice: and the dev', r.error === 'twice', r);
      ok('twice: nothing of it was saved', !(await sp(boss)).rows.some((x) => x.shift === 'ad1'), 0);
      r = await rpc('hours_save', { p_token: boss, p_rows: [['a', V.id], ['b', V.id]].map(([k, p]) => ({ source: `ad2/${k}`, shift: 'ad2', person: p, name: 'Vic', place: '', day: day0(-9), min: 60, rate: 1000 })), p_tips: [], p_remove: [] }); ok('twice: one person two times in one shift', r.error === 'twice', r);
      r = await gives(boss, 'ad3', V.id, day0(-5)); ok('twice: another worker on that date is fine', r.ok, r); r = await gives(boss, 'ad3', V.id, day0(-5), { min: 210 }); ok('twice: the same shift can be sent again and changed', r.ok, r);
      const vh = (await sp(boss)).rows.find((x) => x.shift === 'ad3').id; await gives(boss, 'ad4', V.id, day0(-7));
      r = await rpc('hour_fix', { p_token: boss, p_hour: vh, p_day: day0(-7) }); ok('twice: a correction to a date that is taken', r.error === 'twice', r); r = await rpc('hour_fix', { p_token: boss, p_hour: vh, p_person: U.id }); ok('twice: a correction to a worker who has one', r.error === 'twice', r);
      r = await gives(boss, 'ad3', V.id, day0(-7)); ok('twice: moving a shift by sending it', r.error === 'twice' && (await sp(boss)).rows.find((x) => x.shift === 'ad3').day === day0(-5), r);
      r = await rpc('state', { p_token: boss, p_week: day0(0), p_app: 24 }); r = await gives(boss, 'ad1', U.id, day0(-5)); ok('twice: an app of before says it in a word that it knows', r.error === 'overlap', r); await db.query('update yomit.devices set app = 26');
      const two = await Promise.all([add(Z.t, { p_day: day0(-3) }), add(Z.t, { p_day: day0(-3) }), gives(boss, 'ad5', Z.id, day0(-3))]); ok('twice: three at the same moment, and only one gets in', two.filter((x) => x.ok).length === 1 && (await sp(boss)).rows.filter((x) => x.person === Z.id).length === 1, two);

      /* the schedule */
      const B0 = day0(20), brd = (o) => rpc('shift_save', { p_token: boss, p_id: null, p_day: B0, p_starts: '08:00', p_ends: '10:00', p_title: 'one', p_need: 4, ...o }); await brd({}); await brd({ p_starts: '18:00', p_ends: '20:00', p_title: 'two' }); await brd({ p_day: day0(21), p_title: 'three' });
      for (const d of [B0, day0(21)]) await rpc('week', { p_token: boss, p_week: d, p_state: 'open' });
      const at = async (n) => [...(await see(boss, B0)).shifts, ...(await see(boss, day0(21))).shifts].find((x) => x.title === n), [s1, s2, s3] = [(await at('one')).id, (await at('two')).id, (await at('three')).id];
      r = await pick(U.t, s1); ok('schedule: choosing', r.ok, r); r = await pick(U.t, s2); ok('schedule: a second one on the same date is refused', r.error === 'twice', r); r = await rpc('assign', { p_token: boss, p_shift: s2, p_person: U.id, p_on: true }); ok('schedule: also when the manager does it', r.error === 'twice', r);
      r = await rpc('move', { p_token: boss, p_from: s1, p_to: s2, p_person: U.id }); ok('schedule: moving inside the same date is fine', r.ok && (await at('two')).who.length === 1 && !(await at('one')).who.length, r);
      r = await pick(U.t, s3); ok('schedule: another date is fine', r.ok, r); r = await rpc('shift_save', { p_token: boss, p_id: s3, p_day: B0, p_starts: '12:00', p_ends: '13:00', p_title: 'three', p_need: 4 }); ok('schedule: a shift can not be moved onto a date that its worker already has', r.error === 'twice', r);
      await gives(boss, 'ad6', V.id, B0); r = await pick(V.t, s1); ok('schedule: hours that are written are a shift too', r.error === 'twice', r); r = await gives(boss, 'ad7', U.id, B0); ok('schedule: writing the hours of a shift that was chosen is NOT twice', r.ok, r);

      /* strange input */
      for (const [n, o] of [['no date', { p_day: null }], ['no id', { p_id: null }], ['no hours', { p_min: null }], ['0 minutes', { p_min: 0 }], ['less than 0', { p_min: -300 }], ['more than a day', { p_min: 1441 }], ['a huge number', { p_min: 2147483647 }], ['only from', { p_starts: '08:00', p_min: null }], ['only to', { p_ends: '08:00' }], ['from = to', { p_starts: '08:00', p_ends: '08:00' }], ['a date that has not come', { p_day: day0(1) }], ['a year ago', { p_day: day0(-365) }], ['91 days ago', { p_day: day0(-91) }], ['the year 9999', { p_day: '9999-12-31' }], ['infinity', { p_day: 'infinity' }], ['before Christ', { p_day: '0044-03-15 BC' }], ['a place that is not there', { p_place: id() }], ['a place that was closed', { p_place: gonePlace }]]) {
        r = await add(V.t, { p_day: day0(-20), ...o }); ok(`add, strange input: ${n}`, ['bad', 'day', 'gone'].includes(r.error), r);
      }
      for (const [n, o] of [['a date that does not exist', { p_day: '2026-02-31' }], ['text for a date', { p_day: "x'; drop table yomit.hours; --" }], ['text for hours', { p_min: 'many' }], ['a time that does not exist', { p_starts: '25:99', p_ends: '26:00' }], ['very long text', { p_place: 'x'.repeat(100000) }]]) { let e = null; try { r = await add(V.t, { p_day: day0(-20), ...o }); } catch (x) { e = x; } ok(`add, strange input: ${n} is refused, and nothing breaks`, e || r.error, r); }
      ok('add, strange input: nothing was written', !(await sp(V.t)).rows.some((x) => x.added), 0);
      { const k = id(); await add(V.t, { p_id: k, p_day: day0(-21) }); r = await add(V.t, { p_id: k, p_day: day0(-21) }); ok('add: a lost answer does not write twice', r.ok && (await sp(V.t)).rows.filter((x) => x.added).length === 1, r); r = await add(U.t, { p_id: k, p_day: day0(-22) }); ok('add: the id of someone else does nothing', r.error === 'bad' && !(await sp(U.t)).rows.some((x) => x.day === day0(-22)), r); }

      /* one against another */
      const uh = (await sp(boss)).rows.find((x) => x.person === U.id && x.day === day0(-5)).id; let seenBy = digits(await sp(V.t)); ok('A worker CAN NOT see what another one added', !seenBy.includes('Uma') && (await sp(V.t)).rows.every((x) => x.mine), seenBy);
      r = await wage(V.t, day0(-5)); ok('nor in the list of the month', r.rows.every((x) => x.mine), r); r = await sp(LD.t); ok('the leader has only the own ones there', r.rows.every((x) => x.mine), r); r = (await wage(LD.t, day0(-5))).rows.filter((x) => !x.mine); ok('and of the group what the manager allowed, without wages', r.every((x) => x.person === U.id && x.rate === null), r);
      ok('no internal names for a worker', !('source' in (await sp(U.t)).rows[0]), 0);
      const st = [['another worker', V.t], ['the leader', LD.t], ['the test user', tm], ['a stranger', newToken()], ['no token', null], ['quotes', "' or 1=1 --"]];
      for (const [who, t] of st) { r = await rpc('shift_cancel', { p_token: t, p_hour: uh }); ok(`${who} CAN NOT cancel the shift of a worker`, !!r.error && !r.ok, r); r = await rpc('added', { p_token: t }); ok(`${who} CAN NOT see the list of what was added`, !!r.error && !r.rows, r); r = await gives(t, 'adx', V.id, day0(-50)); ok(`${who} CAN NOT write hours the way of the manager`, !!r.error && !r.ok, r); r = await rpc('hour_fix', { p_token: t, p_hour: uh, p_min: 1, p_rate: 99900 }); ok(`${who} CAN NOT correct or raise`, r.error === 'manager' || r.error === 'trial', r); }
      for (const [who, t] of st.slice(2)) { r = await add(t, { p_day: day0(-51) }); ok(`${who} CAN NOT add a shift`, ['out', 'trial'].includes(r.error), r); }
      for (const [who, t] of st.slice(3)) { r = await rpc('add_places', { p_token: t }); ok(`${who} CAN NOT see the places`, r.error === 'out', r); } r = await rpc('add_places', { p_token: V.t }); ok('a worker gets names of places, and not the notes', r.list.some((x) => x.name === 'Bakery') && !/secret|Closed/.test(JSON.stringify(r)), r);
      for (const extra of [{ p_person: U.id }, { p_rate: 99900 }, { p_name: 'Uma' }]) { let e = null; try { r = await add(V.t, { p_day: day0(-52), ...extra }); } catch (x) { e = x; } ok(`there is no way to say ${Object.keys(extra)[0]} when adding`, e || r.error, r); }
      if (window.db) {
        const raw2 = async (text, t) => { try { const x = await asAnon(text, [], '1.1.1.1', t); return x.rows.length || x.affectedRows || 0; } catch { return 'refused'; } };
        for (const [who, t] of [['a worker', V.t], ['the leader', LD.t], ['the test user', tm], ['nobody', '']]) {
          for (const [n, q] of [['add for another', `insert into yomit.hours (source, shift, person_id, day, minutes, added_at) values ('hack/a', 'hack', '${U.id}', '${day0(-1)}', 60, now())`], ['add for themselves with a wage', `insert into yomit.hours (source, shift, person_id, day, minutes) values ('hack/b', 'hack', '${V.id}', '${day0(-1)}', 60)`], ['a wage', `insert into yomit.wages (hour_id, rate) values ('${uh}', 99900)`]]) { r = await raw2(q, t); ok(`RLS: ${who} CAN NOT ${n}`, r === 'refused', r); }
          for (const [n, q] of [['change', `update yomit.hours set minutes = 1 where id = '${uh}'`], ['raise', `update yomit.wages set rate = 99900 where hour_id = '${uh}'`]]) { r = await raw2(q, t); ok(`RLS: ${who} CAN NOT ${n} the shift of another`, r === 0 || r === 'refused', r); }
          r = await raw2(`delete from yomit.hours where id = '${uh}'`, t); ok(`RLS: ${who} CAN NOT delete`, r === 'refused', r); if (t !== LD.t && t !== tm) { r = await raw2(`select 1 from yomit.hours where id = '${uh}'`, t); ok(`RLS: ${who} CAN NOT read it`, r === 0, r); }
        }
        r = (await db.query("select count(*)::int n from yomit.hours where source like 'hack%'")).rows[0].n; ok('RLS: and nothing got in', r === 0, r);
      }

      /* taking back */
      r = await rpc('shift_cancel', { p_token: U.t, p_hour: uh }); ok('cancel: the worker takes back their own, in the first day', r.ok && !(await sp(U.t)).rows.some((x) => x.day === day0(-5)), r); r = await add(U.t, { p_day: day0(-5), p_min: 100 }); ok('cancel: and then the date is free', r.ok, r);
      r = await rpc('shift_cancel', { p_token: U.t, p_hour: (await sp(U.t)).rows.find((x) => !x.added).id }); ok('cancel: NOT what the manager wrote', r.error === 'gone', r); r = await rpc('shift_cancel', { p_token: boss, p_hour: vh }); ok('cancel: also the manager only what was added', r.error === 'gone', r);
      if (window.db) {
        await db.query("update yomit.hours set added_at = now() - interval '2 days' where person_id = $1 and added_at is not null", [U.id]); const old = (await sp(U.t)).rows.find((x) => x.day === day0(-5)); r = await rpc('shift_cancel', { p_token: U.t, p_hour: old.id }); ok('cancel: after a day only the manager can', r.error === 'closed' && old.undo === false, r);
        const sh = (await db.query('select shift from yomit.hours where id = $1', [old.id])).rows[0].shift; await rpc('hours_save', { p_token: boss, p_rows: [], p_tips: [{ shift: sh, day: day0(-5), place: '', amount: 100 }], p_remove: [] }); r = await rpc('shift_cancel', { p_token: boss, p_hour: old.id }); ok('cancel: not while there is a tip on it', r.error === 'tipped', r); await rpc('hours_save', { p_token: boss, p_rows: [], p_tips: [{ shift: sh, day: day0(-5), place: '', amount: 0 }], p_remove: [] });
        r = await rpc('shift_cancel', { p_token: boss, p_hour: old.id }); ok('cancel: the manager', r.ok, r); r = (await db.query('select gone_at is not null g from yomit.hours where id = $1', [old.id])).rows[0].g; ok('cancel: the row is still there, marked', r === true, r);
        r = await rpc('added', { p_token: boss }); ok('cancel: and the phone of the manager hears of it', r.rows.find((x) => x.id === old.id).gone === true, 0);
      }
      const lh = (await sp(LD.t)).rows[0].id; r = await rpc('hour_fix', { p_token: boss, p_hour: lh, p_rate: 4700 }); ok('the manager writes the wage that was missing', r.ok && (await sp(LD.t)).rows[0].rate === 4700, r); r = await rpc('hour_fix', { p_token: boss, p_hour: lh, p_rate: 9900 }); ok('and this way only once', (await sp(LD.t)).rows[0].rate === 4700, r);
      for (const x of [0, -5, 1e6]) { r = await rpc('hour_fix', { p_token: boss, p_hour: lh, p_rate: x }); ok(`a wage of ${x} is refused`, r.error === 'bad', r); }
      { const a0 = (await sp(U.t)).rows.find((x) => x.starts); r = await rpc('hour_fix', { p_token: boss, p_hour: a0.id, p_min: 100 }); const a1 = (await sp(U.t)).rows.find((x) => x.id === a0.id); ok('when the manager corrects the length, the old hours from and to are not shown', r.ok && a1.min === 100 && !('starts' in a1), a1); }
      let n = 0; for (let i = 60; i < 86; i++) { r = await add(Z.t, { p_day: day0(-i) }); if (r.ok) n++; } ok('a flood of shifts is stopped', r.error === 'toofast' && n < 21, [n, r]);
      if (window.db) {
        const l = (await db.query("select to_role, title, body from yomit.pushes where body like 'משמרת נוספה%' or body like 'ביטול משמרת שנוספה%'")).rows; ok('notices: what a worker adds is told only to the manager, and without money', l.length > 5 && l.every((x) => x.to_role === 'manager' && !/₪|5100|51\.00/.test(x.body)) && l.some((x) => x.title === 'Uma' && x.body.startsWith('משמרת נוספה מאוחר')), l.slice(0, 3));
        await db.query("delete from yomit.wages where hour_id in (select id from yomit.hours where source like 'ad_/%')"); await db.query("delete from yomit.hours where source like 'ad_/%'"); const now2 = await total(); ok('after everything, no hours that were there before have changed', JSON.stringify(now2) === JSON.stringify(was), [was, now2]);
        r = (await db.query('select yomit.snapshot() s')).rows[0].s; ok('what workers add is in the backup', (typeof r === 'string' ? JSON.parse(r) : r).hours.some((x) => x.added_at && x.late), 0);
      }
      await rpc('power', { p_token: dev, p_stop: true }); r = await add(V.t, { p_day: day0(-53) }); ok('while the app is stopped nobody adds', r.error === 'stopped', r); await rpc('power', { p_token: dev, p_stop: false });
      for (const x of (await see(boss)).groups.filter((g) => g.name === 'Adders')) await rpc('group_remove', { p_token: boss, p_id: x.id }); for (const x of [U, V, Z, LD]) await rpc('person_remove', { p_token: boss, p_person: x.id });
    }
    await rpc('logout', { p_token: tm }); await rpc('trial', { p_token: dev, p_do: 'off' });
  }
  r = await rpc('person_remove', { p_token: dev, p_person: idDev }); ok('the dev CAN NOT be removed, not even by the dev', r.error === 'rank', r);
  r = await rpc('person_remove', { p_token: boss, p_person: idM }); ok('the manager CAN NOT remove the manager', r.error === 'rank', r);
  r = await rpc('person_remove', { p_token: dev, p_person: idL }); ok('the dev removes a leader', r.ok && (await users(dev)).count.leader === 0 && (await login('Leo', L.code, newToken())).error === 'wrong', r);
  const rows = (await wage(dev)).rows.length; r = await rpc('person_remove', { p_token: dev, p_person: idM }); ok('the dev removes the manager, and all the hours stay', r.ok && (await users(dev)).count.manager === 0 && (await see(boss)).error === 'out' && (await wage(dev)).rows.length === rows, r);
  if (window.db) ok('SQL: the code of a removed worker is gone', !(await db.query('select 1 from yomit.codes where person_id = $1', [idL])).rows.length, 0);
}