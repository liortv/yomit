-- יומית: השרת של סידור העבודה (Supabase, SQL Editor).
-- מדביקים הכול ולוחצים Run. בסוף מופיע קוד המנהל, פעם אחת בלבד.
-- אפשר להריץ שוב: שום דבר לא נמחק וקוד המנהל לא משתנה.
--
-- How it is protected:
-- 1. The tables are in a schema that the internet can't reach. The only way in is the functions public.yomit_*.
-- 2. The schedule has names only. Its functions check who is asking and what that person may do.
-- 3. Hours, wages and tips are in tables of their own, with Row Level Security: the database itself gives a worker
--    only the rows of that worker, and lets only the manager write. The functions that touch them have no special
--    rights (security invoker), so even a mistake in a function can't show one worker the wage of another.
-- There are no codes or passwords in this file. The manager's code is made when it runs, and only its mark is kept.

create schema if not exists yomit;

-- ---------- small helpers ----------
create or replace function yomit.plain(t text) returns text language sql immutable set search_path = '' as
$$ select lower(regexp_replace(btrim(coalesce(t, '')), '\s+', ' ', 'g')) $$;

create or replace function yomit.tidy(t text, n int) returns text language sql immutable set search_path = '' as
$$ select left(btrim(regexp_replace(regexp_replace(coalesce(t, ''), '[\u0001-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>]', ' ', 'g'), '\s+', ' ', 'g')), n) $$;

create or replace function yomit.mark(t text) returns text language sql immutable set search_path = '' as
$$ select encode(sha256(convert_to(coalesce(t, ''), 'UTF8')), 'hex') $$;

create or replace function yomit.now_here() returns timestamp language sql stable set search_path = '' as
$$ select now() at time zone 'Asia/Jerusalem' $$;

create or replace function yomit.week_of(d date) returns date language sql immutable set search_path = '' as
$$ select d - extract(dow from d)::int $$;

create or replace function yomit.random_text(n int, abc text) returns text language plpgsql volatile set search_path = '' as $$
declare v text := ''; b int; size int := length(abc);
begin
  while length(v) < n loop
    b := get_byte(sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid())), 0);
    if b < 256 - 256 % size then v := v || substr(abc, b % size + 1, 1); end if;
  end loop;
  return v;
end $$;

create or replace function yomit.new_code(p_role text) returns text language sql volatile set search_path = '' as
$$ select case when p_role = 'manager' then yomit.random_text(12, '23456789abcdefghjklmnpqrstuvwxyz') else yomit.random_text(9, '0123456789') end $$;

-- ---------- tables ----------
create table if not exists yomit.people (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  role text not null default 'worker' check (role in ('worker', 'manager')),
  code_hash text unique,
  active boolean not null default true,
  created timestamptz not null default now()
);
create unique index if not exists people_name on yomit.people (yomit.plain(name)) where active;

create table if not exists yomit.devices (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references yomit.people (id),
  token_hash text not null unique,
  label text not null default '',
  single boolean not null default true,
  status text not null check (status in ('ok', 'waiting', 'off')),
  created timestamptz not null default now(),
  seen timestamptz not null default now()
);
-- A worker can never have two connected phones, whatever the functions do.
create unique index if not exists devices_one on yomit.devices (person_id) where status = 'ok' and single;

create table if not exists yomit.weeks (
  start date primary key check (extract(dow from start) = 0),
  state text not null default 'draft' check (state in ('draft', 'open', 'locked'))
);
create table if not exists yomit.shifts (
  id uuid primary key default gen_random_uuid(),
  week date not null references yomit.weeks (start),
  day date not null,
  starts time not null,
  ends time not null,
  title text not null default '' check (char_length(title) <= 40),
  need int not null check (need between 1 and 30),
  gone boolean not null default false,
  check (day between week and week + 6), check (starts <> ends)
);
create index if not exists shifts_week on yomit.shifts (week);
create table if not exists yomit.picks (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid not null references yomit.shifts (id),
  person_id uuid not null references yomit.people (id),
  by_person uuid,
  at timestamptz not null default now(),
  gone_at timestamptz
);
create unique index if not exists picks_once on yomit.picks (shift_id, person_id) where gone_at is null;

create table if not exists yomit.backups (
  id bigint generated always as identity primary key,
  day date not null,
  kind text not null check (kind in ('daily', 'before')),
  at timestamptz not null default now(),
  data jsonb not null
);
create unique index if not exists backups_day on yomit.backups (day) where kind = 'daily';
-- Hours, wages and tips. Money is in whole agorot. "source" and "shift" are the names of the row and of the shift on the
-- manager's phone, so sending the same thing twice never doubles it. "tip" is the part that this person got.
create table if not exists yomit.hours (
  id uuid primary key default gen_random_uuid(),
  source text not null unique check (source ~ '^[\w-]{1,40}/[\w-]{1,40}$'),
  shift text not null check (shift ~ '^[\w-]{1,40}$'),
  person_id uuid references yomit.people (id),
  name text not null default '' check (char_length(name) <= 60),
  place text not null default '' check (char_length(place) <= 60),
  day date not null check (day between '2020-01-01' and '2099-12-31'),
  minutes int not null check (minutes between 0 and 1440),
  rate int not null check (rate between 0 and 999900),
  tip int check (tip between 0 and 99999900),
  gone_at timestamptz,
  at timestamptz not null default now()
);
create index if not exists hours_day on yomit.hours (day);
create index if not exists hours_shift on yomit.hours (shift);
-- The whole tip of a shift, before it is shared out. Only the manager sees it.
create table if not exists yomit.tips (
  shift text primary key check (shift ~ '^[\w-]{1,40}$'),
  day date not null check (day between '2020-01-01' and '2099-12-31'),
  place text not null default '' check (char_length(place) <= 60),
  amount int not null check (amount between 0 and 99999900)
);
create table if not exists yomit.alive (id int primary key check (id = 1), at timestamptz not null default now());
create table if not exists yomit.tries (at timestamptz not null default now(), ip text not null);
create table if not exists yomit.log (at timestamptz not null default now(), person_id uuid, action text not null, detail jsonb);

-- ---------- the daily backup ----------
create or replace function yomit.snapshot() returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'weeks', coalesce((select jsonb_agg(to_jsonb(w)) from yomit.weeks w), '[]'),
    'shifts', coalesce((select jsonb_agg(to_jsonb(s)) from yomit.shifts s), '[]'),
    'picks', coalesce((select jsonb_agg(to_jsonb(p)) from yomit.picks p where p.gone_at is null), '[]'),
    'hours', coalesce((select jsonb_agg(to_jsonb(x)) from yomit.hours x where x.gone_at is null), '[]'),
    'tips', coalesce((select jsonb_agg(to_jsonb(x)) from yomit.tips x), '[]'),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'role', p.role, 'active', p.active)) from yomit.people p), '[]'))
$$;

-- Every date keeps the last state of that day. The newest 30 dates are kept, even if the app was not used for months.
create or replace function yomit.backup() returns void language plpgsql volatile set search_path = '' as $$
begin
  insert into yomit.backups as b (day, kind, data) values (yomit.now_here()::date, 'daily', yomit.snapshot())
    on conflict (day) where kind = 'daily' do update set data = excluded.data, at = now();
  delete from yomit.backups where kind = 'daily' and id not in (select id from yomit.backups where kind = 'daily' order by day desc limit 30);
  delete from yomit.backups where kind = 'before' and id not in (select id from yomit.backups where kind = 'before' order by id desc limit 20);
  delete from yomit.tries where at < now() - interval '1 day';
end $$;

-- ---------- who is asking ----------
create or replace function yomit.who(p_token text, p_role text default null) returns yomit.people language plpgsql stable set search_path = '' as $$
declare v yomit.people;
begin
  select p.* into v from yomit.devices d join yomit.people p on p.id = d.person_id
    where d.token_hash = yomit.mark(p_token) and d.status = 'ok' and p.active and (p_role is null or p.role = p_role);
  return v;
end $$;

create or replace function yomit.err(t text) returns jsonb language sql immutable set search_path = '' as $$ select jsonb_build_object('error', t) $$;
create or replace function yomit.note(p uuid, a text, d jsonb) returns void language sql volatile set search_path = '' as $$ insert into yomit.log (person_id, action, detail) values (p, a, d) $$;

create or replace function yomit.ip() returns text language plpgsql stable set search_path = '' as $$
declare v jsonb;
begin
  v := nullif(current_setting('request.headers', true), '')::jsonb;
  return left(coalesce(v ->> 'cf-connecting-ip', split_part(v ->> 'x-forwarded-for', ',', 1), '?'), 60);
exception when others then return '?';
end $$;

-- ---------- entering ----------
-- The phone makes its own long random token and sends it here, so a lost answer can simply be asked for again.
create or replace function public.yomit_login(p_name text, p_code text, p_token text, p_label text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people; d yomit.devices; v_ip text := yomit.ip(); v_code text; v_status text;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{64}$' then return yomit.err('again'); end if;
  if (select count(*) from yomit.tries where ip = v_ip and at > now() - interval '15 minutes') >= 10
    or (select count(*) from yomit.tries where at > now() - interval '1 hour') >= 300 then return yomit.err('slow'); end if;
  v_code := lower(regexp_replace(left(coalesce(p_code, ''), 60), '[^0-9A-Za-z]', '', 'g'));
  select * into v from yomit.people where code_hash = yomit.mark(v_code) and active for update;
  if v.id is null or (v.role = 'worker' and yomit.plain(v.name) <> yomit.plain(left(p_name, 80))) then
    insert into yomit.tries (ip) values (v_ip);
    return yomit.err('wrong');
  end if;
  select * into d from yomit.devices where token_hash = yomit.mark(p_token);
  if d.id is not null then
    if d.person_id <> v.id or d.status = 'off' then return yomit.err('again'); end if;
    return jsonb_build_object('status', d.status, 'name', v.name, 'role', v.role);
  end if;
  v_status := case when v.role = 'worker' and exists (select from yomit.devices where person_id = v.id and status = 'ok') then 'waiting' else 'ok' end;
  update yomit.devices set status = 'off' where person_id = v.id and status = 'waiting'
    and id not in (select id from yomit.devices where person_id = v.id and status = 'waiting' order by created desc limit 2);
  insert into yomit.devices (person_id, token_hash, label, single, status) values (v.id, yomit.mark(p_token), yomit.tidy(p_label, 40), v.role = 'worker', v_status);
  perform yomit.note(v.id, 'login', jsonb_build_object('status', v_status));
  return jsonb_build_object('status', v_status, 'name', v.name, 'role', v.role);
end $$;

-- ---------- what everyone sees ----------
create or replace function public.yomit_state(p_token text, p_week date default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people; d yomit.devices; v_week date; v_state text; boss boolean; v_out jsonb;
begin
  select * into d from yomit.devices where token_hash = yomit.mark(p_token);
  if d.id is null or d.status = 'off' then return yomit.err('out'); end if;
  select * into v from yomit.people where id = d.person_id and active;
  if v.id is null then return yomit.err('out'); end if;
  if d.status = 'waiting' then return jsonb_build_object('status', 'waiting', 'name', v.name); end if;
  if d.seen < now() - interval '1 hour' then update yomit.devices set seen = now() where id = d.id; end if;
  -- The timer of the server makes the backup. This is a second way, in case the timer stops.
  if not exists (select from yomit.backups where kind = 'daily' and at > now() - interval '1 hour') then perform yomit.backup(); end if;
  boss := v.role = 'manager';
  v_week := yomit.week_of(coalesce(p_week, yomit.now_here()::date));
  select state into v_state from yomit.weeks where start = v_week;
  v_out := jsonb_build_object('status', 'ok', 'me', jsonb_build_object('name', v.name, 'role', v.role),
    'now', to_char(yomit.now_here(), 'YYYY-MM-DD"T"HH24:MI'), 'week', v_week,
    'state', case when v_state = 'draft' and not boss then 'none' else coalesce(v_state, 'none') end,
    'open', coalesce((select jsonb_agg(w.start order by w.start) from yomit.weeks w where w.state = 'open' and w.start >= yomit.week_of(yomit.now_here()::date)), '[]'),
    'shifts', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'day', s.day, 'starts', to_char(s.starts, 'HH24:MI'), 'ends', to_char(s.ends, 'HH24:MI'), 'title', s.title, 'need', s.need,
        'past', s.day + s.starts <= yomit.now_here(),
        'who', coalesce((select jsonb_agg(jsonb_build_object('name', p.name, 'mine', p.id = v.id) || case when boss then jsonb_build_object('id', p.id) else '{}'::jsonb end order by k.at, k.id)
          from yomit.picks k join yomit.people p on p.id = k.person_id where k.shift_id = s.id and k.gone_at is null), '[]')) order by s.day, s.starts, s.id)
      from yomit.shifts s where s.week = v_week and not s.gone and (boss or v_state <> 'draft')), '[]'));
  if boss then
    v_out := v_out || jsonb_build_object('people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'role', p.role, 'mine', p.id = v.id,
        'phone', (select x.label from yomit.devices x where x.person_id = p.id and x.status = 'ok' order by x.seen desc limit 1),
        'waiting', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'label', x.label, 'at', x.created) order by x.created) from yomit.devices x where x.person_id = p.id and x.status = 'waiting'), '[]'))
      order by p.role, p.name) from yomit.people p where p.active), '[]'));
  end if;
  return v_out;
end $$;

-- ---------- choosing shifts ----------
-- One place for the rules: first come first served, never more people than needed, no two shifts at the same time.
create or replace function yomit.take(p_shift uuid, p_person uuid, p_by uuid, p_boss boolean) returns jsonb language plpgsql volatile set search_path = '' as $$
declare s yomit.shifts; v_state text;
begin
  -- Two shifts of one person are checked one after the other, and so are two people on one shift.
  perform 1 from yomit.people where id = p_person and active for update;
  if not found then return yomit.err('gone'); end if;
  select * into s from yomit.shifts where id = p_shift and not gone for update;
  if s.id is null then return yomit.err('gone'); end if;
  select state into v_state from yomit.weeks where start = s.week;
  if not p_boss and v_state = 'draft' then return yomit.err('gone'); end if;
  if not p_boss and v_state <> 'open' then return yomit.err('closed'); end if;
  if not p_boss and s.day + s.starts <= yomit.now_here() then return yomit.err('past'); end if;
  if exists (select from yomit.picks where shift_id = s.id and person_id = p_person and gone_at is null) then return jsonb_build_object('ok', true); end if;
  if (select count(*) from yomit.picks where shift_id = s.id and gone_at is null) >= s.need then return yomit.err('full'); end if;
  if exists (select from yomit.picks k join yomit.shifts o on o.id = k.shift_id where k.person_id = p_person and k.gone_at is null and not o.gone and o.day between s.day - 1 and s.day + 1
      and (o.day + o.starts, o.day + o.ends + case when o.ends <= o.starts then interval '1 day' else interval '0' end)
        overlaps (s.day + s.starts, s.day + s.ends + case when s.ends <= s.starts then interval '1 day' else interval '0' end)) then return yomit.err('overlap'); end if;
  insert into yomit.picks (shift_id, person_id, by_person) values (s.id, p_person, p_by);
  perform yomit.note(p_by, 'pick', jsonb_build_object('shift', s.id, 'person', p_person));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.yomit_pick(p_token text, p_shift uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token);
begin
  if v.id is null then return yomit.err('out'); end if;
  return yomit.take(p_shift, v.id, v.id, false);
end $$;

-- There is no way to say whose choice to cancel: it is always the one of the phone that is asking.
create or replace function public.yomit_unpick(p_token text, p_shift uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token); s yomit.shifts;
begin
  if v.id is null then return yomit.err('out'); end if;
  select * into s from yomit.shifts where id = p_shift and not gone for update;
  if s.id is null then return yomit.err('gone'); end if;
  if not exists (select from yomit.picks where shift_id = s.id and person_id = v.id and gone_at is null) then return yomit.err('notmine'); end if;
  if (select state from yomit.weeks where start = s.week) <> 'open' then return yomit.err('closed'); end if;
  if s.day + s.starts <= yomit.now_here() then return yomit.err('past'); end if;
  update yomit.picks set gone_at = now() where shift_id = s.id and person_id = v.id and gone_at is null;
  perform yomit.note(v.id, 'unpick', jsonb_build_object('shift', s.id, 'person', v.id));
  return jsonb_build_object('ok', true);
end $$;

-- ---------- only the manager ----------
create or replace function public.yomit_assign(p_token text, p_shift uuid, p_person uuid, p_on boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager');
begin
  if v.id is null then return yomit.err('manager'); end if;
  if p_on then return yomit.take(p_shift, p_person, v.id, true); end if;
  update yomit.picks set gone_at = now() where shift_id = p_shift and person_id = p_person and gone_at is null;
  perform yomit.note(v.id, 'unpick', jsonb_build_object('shift', p_shift, 'person', p_person));
  return jsonb_build_object('ok', true);
end $$;

-- From one shift to another, all or nothing: if the new one is full, the person stays where they were.
create or replace function public.yomit_move(p_token text, p_from uuid, p_to uuid, p_person uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager'); r jsonb;
begin
  if v.id is null then return yomit.err('manager'); end if;
  if p_from = p_to then return yomit.err('bad'); end if;
  begin
    perform 1 from yomit.people where id = p_person and active for update;
    update yomit.picks set gone_at = now() where shift_id = p_from and person_id = p_person and gone_at is null;
    if not found then r := yomit.err('gone'); else r := yomit.take(p_to, p_person, v.id, true); end if;
    if r ? 'error' then raise exception 'back'; end if;
  exception when raise_exception then null; -- the update above is undone here, and r still says why
  end;
  return r;
end $$;

create or replace function public.yomit_shift_save(p_token text, p_id uuid, p_day date, p_starts time, p_ends time, p_title text, p_need int) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager'); v_week date := yomit.week_of(p_day); s yomit.shifts;
begin
  if v.id is null then return yomit.err('manager'); end if;
  if p_day is null or p_starts is null or p_ends is null or p_starts = p_ends or coalesce(p_need, 0) not between 1 and 30
    or p_day not between yomit.now_here()::date - 60 and yomit.now_here()::date + 370 then return yomit.err('bad'); end if;
  insert into yomit.weeks (start) values (v_week) on conflict do nothing;
  if p_id is null then
    if (select count(*) from yomit.shifts where week = v_week and not gone) >= 150 then return yomit.err('bad'); end if;
    insert into yomit.shifts (week, day, starts, ends, title, need) values (v_week, p_day, p_starts, p_ends, yomit.tidy(p_title, 40), p_need) returning * into s;
  else
    select * into s from yomit.shifts where id = p_id and not gone for update;
    if s.id is null then return yomit.err('gone'); end if;
    if (select count(*) from yomit.picks where shift_id = s.id and gone_at is null) > p_need then return yomit.err('many'); end if;
    update yomit.shifts set week = v_week, day = p_day, starts = p_starts, ends = p_ends, title = yomit.tidy(p_title, 40), need = p_need where id = s.id;
  end if;
  perform yomit.note(v.id, 'shift', jsonb_build_object('shift', s.id));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.yomit_shift_remove(p_token text, p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager');
begin
  if v.id is null then return yomit.err('manager'); end if;
  update yomit.shifts set gone = true where id = p_id;
  perform yomit.note(v.id, 'shift_remove', jsonb_build_object('shift', p_id));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.yomit_week(p_token text, p_week date, p_state text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager');
begin
  if v.id is null then return yomit.err('manager'); end if;
  if p_week is null or p_state is null or p_state not in ('draft', 'open', 'locked') then return yomit.err('bad'); end if;
  insert into yomit.weeks (start, state) values (yomit.week_of(p_week), p_state) on conflict (start) do update set state = excluded.state;
  perform yomit.note(v.id, 'week', jsonb_build_object('week', p_week, 'state', p_state));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.yomit_week_copy(p_token text, p_from date, p_to date) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager'); a date := yomit.week_of(p_from); b date := yomit.week_of(p_to); n int;
begin
  if v.id is null then return yomit.err('manager'); end if;
  if a is null or b is null then return yomit.err('bad'); end if;
  insert into yomit.weeks (start) values (b) on conflict do nothing;
  perform 1 from yomit.weeks where start = b for update;
  if exists (select from yomit.shifts where week = b and not gone) then return yomit.err('notempty'); end if;
  insert into yomit.shifts (week, day, starts, ends, title, need) select b, s.day + (b - a), s.starts, s.ends, s.title, s.need from yomit.shifts s where s.week = a and not s.gone;
  get diagnostics n = row_count;
  if n = 0 then return yomit.err('empty'); end if;
  return jsonb_build_object('ok', true, 'n', n);
end $$;

create or replace function public.yomit_person_add(p_token text, p_name text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager'); v_name text := yomit.tidy(p_name, 40); v_code text := yomit.new_code('worker');
begin
  if v.id is null then return yomit.err('manager'); end if;
  if v_name = '' then return yomit.err('bad'); end if;
  if (select count(*) from yomit.people where active) >= 200 then return yomit.err('bad'); end if;
  insert into yomit.people (name, code_hash) values (v_name, yomit.mark(v_code));
  perform yomit.note(v.id, 'person_add', jsonb_build_object('name', v_name));
  return jsonb_build_object('ok', true, 'name', v_name, 'code', v_code);
exception when unique_violation then return yomit.err('name');
end $$;

-- A new code. The old one, and every phone that used it, stop working in the same moment.
create or replace function public.yomit_person_code(p_token text, p_person uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager'); p yomit.people; v_code text;
begin
  if v.id is null then return yomit.err('manager'); end if;
  select * into p from yomit.people where id = p_person and active for update;
  if p.id is null or (p.role = 'manager' and p.id <> v.id) then return yomit.err('gone'); end if;
  v_code := yomit.new_code(p.role);
  update yomit.people set code_hash = yomit.mark(v_code) where id = p.id;
  update yomit.devices set status = 'off' where person_id = p.id and token_hash <> yomit.mark(p_token);
  perform yomit.note(v.id, 'code', jsonb_build_object('person', p.id));
  return jsonb_build_object('ok', true, 'name', p.name, 'role', p.role, 'code', v_code);
end $$;

create or replace function public.yomit_person_remove(p_token text, p_person uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager');
begin
  if v.id is null then return yomit.err('manager'); end if;
  update yomit.people set active = false, code_hash = null where id = p_person and role = 'worker' and active;
  if not found then return yomit.err('gone'); end if;
  update yomit.devices set status = 'off' where person_id = p_person;
  update yomit.picks k set gone_at = now() from yomit.shifts s where s.id = k.shift_id and k.person_id = p_person and k.gone_at is null and s.day + s.starts > yomit.now_here();
  perform yomit.note(v.id, 'person_remove', jsonb_build_object('person', p_person));
  return jsonb_build_object('ok', true);
end $$;

-- Saying yes moves the code to the new phone, and the old phone is disconnected.
create or replace function public.yomit_device(p_token text, p_device uuid, p_yes boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager'); d yomit.devices;
begin
  if v.id is null then return yomit.err('manager'); end if;
  select * into d from yomit.devices where id = p_device;
  if d.id is null then return yomit.err('gone'); end if;
  perform 1 from yomit.people where id = d.person_id for update;
  if p_yes then
    if not exists (select from yomit.devices where id = p_device and status = 'waiting') then return yomit.err('gone'); end if;
    update yomit.devices set status = 'off' where person_id = d.person_id and id <> d.id;
    update yomit.devices set status = 'ok' where id = d.id;
  else
    update yomit.devices set status = 'off' where id = d.id and status = 'waiting';
  end if;
  perform yomit.note(v.id, 'device', jsonb_build_object('person', d.person_id, 'yes', p_yes));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.yomit_backups(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager');
begin
  if v.id is null then return yomit.err('manager'); end if;
  return jsonb_build_object('ok', true, 'list', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'day', b.day, 'kind', b.kind,
      'time', to_char(b.at at time zone 'Asia/Jerusalem', 'HH24:MI'),
      'shifts', (select count(*) from jsonb_array_elements(b.data -> 'shifts') x where not (x ->> 'gone')::boolean), 'picks', jsonb_array_length(b.data -> 'picks')) order by b.day desc, b.at desc) from yomit.backups b), '[]'));
end $$;

-- What is there now is put aside first, so a restore can always be undone. People, codes, hours and wages don't change.
create or replace function public.yomit_restore(p_token text, p_backup bigint) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager'); b yomit.backups;
begin
  if v.id is null then return yomit.err('manager'); end if;
  select * into b from yomit.backups where id = p_backup;
  if b.id is null then return yomit.err('gone'); end if;
  lock table yomit.weeks, yomit.shifts, yomit.picks in exclusive mode;
  insert into yomit.backups (day, kind, data) values (yomit.now_here()::date, 'before', yomit.snapshot());
  delete from yomit.picks where true;
  delete from yomit.shifts where true;
  delete from yomit.weeks where true;
  insert into yomit.weeks select * from jsonb_populate_recordset(null::yomit.weeks, b.data -> 'weeks');
  insert into yomit.shifts select * from jsonb_populate_recordset(null::yomit.shifts, b.data -> 'shifts');
  insert into yomit.picks select k.* from jsonb_populate_recordset(null::yomit.picks, b.data -> 'picks') k
    join yomit.people p on p.id = k.person_id join yomit.shifts s on s.id = k.shift_id where p.active or s.day + s.starts <= yomit.now_here();
  perform yomit.note(v.id, 'restore', jsonb_build_object('backup', b.id));
  return jsonb_build_object('ok', true);
end $$;

-- ---------- hours, wages and tips ----------
-- These three answer only about the phone that is asking. The token is told to the database for one request, and is
-- checked again here: writing any other text in "yomit.token" gives nobody, and nobody sees nothing.
create or replace function yomit.me() returns uuid language sql stable security definer set search_path = '' as
$$ select (yomit.who(current_setting('yomit.token', true))).id $$;
create or replace function yomit.my_role() returns text language sql stable security definer set search_path = '' as
$$ select (yomit.who(current_setting('yomit.token', true))).role $$;
create or replace function yomit.is_boss() returns boolean language sql stable security definer set search_path = '' as
$$ select coalesce((yomit.who(current_setting('yomit.token', true))).role = 'manager', false) $$;

-- No "where person = me" on purpose: what comes back is decided by the policies below, and by nothing else.
create or replace function public.yomit_pay(p_token text, p_month date) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare v_role text; a date := date_trunc('month', coalesce(p_month, now() at time zone 'Asia/Jerusalem'))::date; b date;
begin
  perform set_config('yomit.token', coalesce(p_token, ''), true);
  v_role := yomit.my_role();
  if v_role is null then return yomit.err('out'); end if;
  b := (a + interval '1 month')::date;
  return jsonb_build_object('ok', true, 'role', v_role, 'month', a,
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'shift', x.shift, 'person', x.person_id, 'name', x.name, 'place', x.place, 'day', x.day, 'min', x.minutes, 'rate', x.rate, 'tip', x.tip) order by x.day, x.shift, x.source)
      from yomit.hours x where x.day >= a and x.day < b and x.gone_at is null), '[]'),
    'tips', coalesce((select jsonb_agg(jsonb_build_object('shift', t.shift, 'day', t.day, 'place', t.place, 'amount', t.amount) order by t.day, t.shift)
      from yomit.tips t where t.day >= a and t.day < b and t.amount > 0), '[]'));
end $$;

-- What a shift looked like. If it changed, the way its tip was shared out is no longer right and has to be done again.
create or replace function yomit.shape(p_shifts text[]) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_object_agg(s.shift, jsonb_build_array(
    (select t.amount from yomit.tips t where t.shift = s.shift),
    (select jsonb_agg(jsonb_build_array(x.source, x.minutes, x.person_id) order by x.source) from yomit.hours x where x.shift = s.shift and x.gone_at is null))), '{}')
  from (select distinct unnest(p_shifts) as shift) s
$$;

create or replace function public.yomit_hours_save(p_token text, p_rows jsonb, p_tips jsonb, p_remove jsonb) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare v_shifts text[]; v_was jsonb; v_now jsonb; n int;
begin
  perform set_config('yomit.token', coalesce(p_token, ''), true);
  if not yomit.is_boss() then return yomit.err('manager'); end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_typeof(p_tips) is distinct from 'array' or jsonb_typeof(p_remove) is distinct from 'array'
    or jsonb_array_length(p_rows) > 500 or jsonb_array_length(p_tips) > 500 or jsonb_array_length(p_remove) > 500 then return yomit.err('bad'); end if;
  select array_agg(distinct q.s) into v_shifts from (
    select x ->> 'shift' as s from jsonb_array_elements(p_rows) x union all select x ->> 'shift' from jsonb_array_elements(p_tips) x
    union all select split_part(x, '/', 1) from jsonb_array_elements_text(p_remove) x) q;
  v_was := yomit.shape(v_shifts);
  insert into yomit.hours as o (source, shift, person_id, name, place, day, minutes, rate)
    select x ->> 'source', x ->> 'shift', (x ->> 'person')::uuid, yomit.tidy(x ->> 'name', 60), yomit.tidy(x ->> 'place', 60), (x ->> 'day')::date, (x ->> 'min')::int, (x ->> 'rate')::int from jsonb_array_elements(p_rows) x
    on conflict (source) do update set shift = excluded.shift, person_id = excluded.person_id, name = excluded.name, place = excluded.place, day = excluded.day, minutes = excluded.minutes, rate = excluded.rate, gone_at = null, at = now();
  insert into yomit.tips (shift, day, place, amount)
    select x ->> 'shift', (x ->> 'day')::date, yomit.tidy(x ->> 'place', 60), (x ->> 'amount')::int from jsonb_array_elements(p_tips) x
    on conflict (shift) do update set day = excluded.day, place = excluded.place, amount = excluded.amount;
  update yomit.hours set gone_at = now() where source in (select jsonb_array_elements_text(p_remove)) and gone_at is null;
  v_now := yomit.shape(v_shifts);
  update yomit.hours set tip = null where tip is not null and shift in (select k.key from jsonb_each(v_now) k where k.value is distinct from v_was -> k.key);
  select count(*) into n from yomit.hours where gone_at is null;
  return jsonb_build_object('ok', true, 'n', n);
exception when foreign_key_violation then return yomit.err('gone');
  when check_violation or not_null_violation or invalid_text_representation or datetime_field_overflow or invalid_datetime_format or numeric_value_out_of_range or cardinality_violation or string_data_right_truncation then return yomit.err('bad');
end $$;

-- The manager says how much of the tip each one got. p_parts is {"id of the row": agorot}.
create or replace function public.yomit_tip_split(p_token text, p_shift text, p_parts jsonb) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare v_all int; v_sum bigint;
begin
  perform set_config('yomit.token', coalesce(p_token, ''), true);
  if not yomit.is_boss() then return yomit.err('manager'); end if;
  select amount into v_all from yomit.tips where shift = p_shift for update;
  if v_all is null then return yomit.err('gone'); end if;
  if jsonb_typeof(p_parts) is distinct from 'object' or exists (select from jsonb_each_text(p_parts) k where k.value !~ '^\d{1,8}$') then return yomit.err('bad'); end if;
  if exists (select from jsonb_each_text(p_parts) k where not exists (select from yomit.hours x where x.id::text = k.key and x.shift = p_shift and x.gone_at is null)) then return yomit.err('gone'); end if;
  select coalesce(sum(k.value::bigint), 0) into v_sum from jsonb_each_text(p_parts) k;
  if v_sum > v_all then return yomit.err('toomuch'); end if;
  update yomit.hours set tip = coalesce((p_parts ->> id::text)::int, 0) where shift = p_shift and gone_at is null;
  return jsonb_build_object('ok', true);
end $$;

-- A small sign of life, so the free project is not put to sleep. It shows nothing and changes one time stamp.
create or replace function public.yomit_ping() returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  insert into yomit.alive as a (id) values (1) on conflict (id) do update set at = now() where a.at < now() - interval '1 minute';
  return jsonb_build_object('ok', true);
end $$;

-- ---------- closing every other door ----------
do $$
declare r record;
begin
  for r in select tablename from pg_tables where schemaname = 'yomit' loop
    execute format('alter table yomit.%I enable row level security', r.tablename);
    execute format('revoke all on table yomit.%I from public, anon, authenticated', r.tablename);
  end loop;
  execute 'revoke all on schema yomit from public, anon, authenticated';
  execute 'revoke all on all functions in schema yomit from public, anon, authenticated';
  for r in select p.oid::regprocedure as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'yomit\_%' loop
    execute format('revoke all on function %s from public, authenticated', r.f);
    execute format('grant execute on function %s to anon', r.f);
  end loop;
end $$;

-- ---------- who may see and change hours, wages and tips (Row Level Security) ----------
grant usage on schema yomit to anon; -- the name only. Every table stays closed, except these two, and they have the policies.
grant execute on function yomit.me(), yomit.my_role(), yomit.is_boss(), yomit.err(text), yomit.tidy(text, int), yomit.shape(text[]) to anon;
grant select, insert, update on yomit.hours, yomit.tips to anon; -- there is no delete for anyone
drop policy if exists hours_see on yomit.hours;
create policy hours_see on yomit.hours for select to anon using ((person_id = (select yomit.me()) and gone_at is null) or (select yomit.is_boss()));
drop policy if exists hours_add on yomit.hours;
create policy hours_add on yomit.hours for insert to anon with check ((select yomit.is_boss()));
drop policy if exists hours_change on yomit.hours;
create policy hours_change on yomit.hours for update to anon using ((select yomit.is_boss())) with check ((select yomit.is_boss()));
drop policy if exists tips_see on yomit.tips;
create policy tips_see on yomit.tips for select to anon using ((select yomit.is_boss()));
drop policy if exists tips_add on yomit.tips;
create policy tips_add on yomit.tips for insert to anon with check ((select yomit.is_boss()));
drop policy if exists tips_change on yomit.tips;
create policy tips_change on yomit.tips for update to anon using ((select yomit.is_boss())) with check ((select yomit.is_boss()));

-- ---------- the timer of the backup ----------
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('yomit-backup', '7 * * * *', 'select yomit.backup()');
exception when others then raise notice 'no timer: %', sqlerrm;
end $$;

-- ---------- the code of the manager ----------
-- קוד המנהל אבד? מריצים רק את השורה הזאת:   select yomit.new_manager_code();
create or replace function yomit.new_manager_code() returns text language plpgsql volatile set search_path = '' as $$
declare v_code text := yomit.new_code('manager'); v_id uuid;
begin
  select id into v_id from yomit.people where role = 'manager' and active order by created limit 1;
  if v_id is null then insert into yomit.people (name, role) values ('מנהל', 'manager') returning id into v_id; end if;
  update yomit.people set code_hash = yomit.mark(v_code) where id = v_id;
  update yomit.devices set status = 'off' where person_id = v_id;
  return substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4) || '-' || substr(v_code, 9, 4);
end $$;
create or replace function yomit.finish() returns table ("קוד מנהל" text, "גיבוי אוטומטי" text) language plpgsql volatile set search_path = '' as $$
declare v_timer boolean := false;
begin
  if to_regclass('cron.job') is not null then execute 'select exists (select from cron.job where jobname = ''yomit-backup'')' into v_timer; end if;
  perform yomit.backup();
  return query select case when exists (select from yomit.people where role = 'manager' and active) then 'כבר הותקן קודם, הקוד לא השתנה' else yomit.new_manager_code() end,
    case when v_timer then 'פועל' else 'פועל רק כשפותחים את האפליקציה' end;
end $$;
revoke all on function yomit.new_manager_code(), yomit.finish() from public, anon, authenticated;
notify pgrst, 'reload schema';

select * from yomit.finish();
