-- יומית: השרת של סידור העבודה (Supabase, SQL Editor).
-- מדביקים הכול ולוחצים Run. בסוף מופיעים קוד המתכנת וקוד המנהל, פעם אחת בלבד.
-- אפשר להריץ שוב: שום דבר לא נמחק והקודים לא משתנים.
--
-- How it is protected:
-- 1. The tables are in a schema that the internet can't reach. The only way in is the functions public.yomit_*.
-- 2. The schedule has names only. Its functions check who is asking and what that person may do.
-- 3. Everything private (hours, wages, tips, groups) has Row Level Security: the database itself decides which rows each
--    person gets. The functions that read it have no special rights (security invoker), so even a mistake in a function
--    can't show one worker the wage of another.
-- 4. The ranks: dev (sees everything, and the only one who appoints a manager), manager (everything else),
--    leader (only the workers in the groups the manager gave, and only what the manager ticked), worker (only themselves).
--    Hours and wages are two tables, because a leader may be allowed to see one and not the other.
-- 5. The codes of the dev and of the manager are kept only locked (bcrypt). Nobody can read them, not even here.
--    The codes of leaders and workers are in a table of their own, and only the dev and the manager get rows from it.
-- 6. One person, one phone: a code that is connected does not enter anywhere else until it leaves or is released.
-- 7. The dev can stop the app. Then the server answers nobody else, whatever their phone shows.
-- 8. The dev has a test user, to see what each rank sees. It is not in the table of people, so it is in no list, count, schedule or wage.
--    Only the functions that show things know it (yomit.trial_of). Every function and policy that changes something does not, and refuses it.
--    One thing it may write: a message about a problem. That goes to a table of its own (yomit.trial_reports), which only the dev and the test user get.
-- There are no codes or passwords in this file. The codes are made when it runs.
--
-- ננעלת בחוץ? מוחקים הכול מהחלון, מדביקים רק שורה אחת ולוחצים Run. שום דבר לא נמחק, וזה עובד גם כשהאפליקציה עצורה:
--   select yomit.free_dev();       משחרר את המכשיר של המתכנת. הקוד נשאר אותו קוד.
--   select yomit.free_manager();   משחרר את המכשיר של המנהל.
--   select yomit.app_on();         מחזיר את האפליקציה לכולם.
--   select yomit.new_dev_code();   רק אם גם שכחת את הקוד: קוד מתכנת חדש.

create schema if not exists yomit;
create schema if not exists extensions;
do $$ begin if not exists (select from pg_extension where extname = 'pgcrypto') then create extension pgcrypto with schema extensions; end if; end $$;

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
$$ select case when p_role in ('dev', 'manager') then yomit.random_text(12, '23456789abcdefghjklmnpqrstuvwxyz') else yomit.random_text(9, '0123456789') end $$;

-- The lock of a code: slow and salted, so it can be checked but never read. It is put on the mark, so codes from before
-- version 13 could be locked without knowing them, and they stay the same codes.
create or replace function yomit.seal(p_mark text) returns text language sql volatile set search_path = '' as
$$ select extensions.crypt(p_mark, extensions.gen_salt('bf', 10)) $$;
create or replace function yomit.bare(t text) returns text language sql immutable set search_path = '' as
$$ select lower(regexp_replace(left(coalesce(t, ''), 60), '[^0-9A-Za-z]', '', 'g')) $$;
-- The dev and the manager enter with a code only, without a name, so a code that is chosen has to be hard to guess.
create or replace function yomit.strong(p_code text) returns boolean language sql immutable set search_path = '' as
$$ select length(p_code) >= 10 and p_code ~ '[a-z]' and p_code ~ '[0-9]' and (select count(distinct x) from regexp_split_to_table(p_code, '') x) >= 6 $$;

-- ---------- tables ----------
create table if not exists yomit.people (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  role text not null default 'worker',
  code_hash text unique,
  active boolean not null default true,
  created timestamptz not null default now()
);
-- Two workers may have the same name, if the manager says so. Everything is written on the id, which never changes, and "num" is a short
-- number that is shown next to a name only when there are two like it. (Before version 17 the same name was not possible.)
-- Since version 19 a second worker with a name that is taken has to get a family name, and two that are one person can be joined.
drop index if exists yomit.people_name;
create index if not exists people_plain on yomit.people (yomit.plain(name)) where active;
alter table yomit.people add column if not exists num int generated always as identity;
create unique index if not exists people_num on yomit.people (num);
-- Someone who was written twice and joined. The row stays, not active, and says who it really is.
alter table yomit.people add column if not exists merged_into uuid references yomit.people (id);
alter table yomit.people drop constraint if exists people_role_check;
alter table yomit.people add constraint people_role_check check (role in ('worker', 'leader', 'manager', 'dev'));
-- There is never more than one manager and one dev, whatever the functions do.
create unique index if not exists people_top on yomit.people (role) where active and role in ('manager', 'dev');

-- The locked code. The dev and the manager have only this one, and the database refuses to keep anything else about their codes.
alter table yomit.people add column if not exists code_lock text;
update yomit.people set code_lock = yomit.seal(code_hash), code_hash = null where role in ('dev', 'manager') and code_hash is not null;
alter table yomit.people drop constraint if exists people_secret;
alter table yomit.people add constraint people_secret check (role not in ('dev', 'manager') or code_hash is null);
-- Is there a code at all. A worker that was only added has none, and can't enter, until the manager presses "make a code".
alter table yomit.people add column if not exists coded boolean generated always as (code_hash is not null or code_lock is not null) stored;
-- The codes of leaders and workers, as they are, for the screen of all the users.
create table if not exists yomit.codes (
  person_id uuid primary key references yomit.people (id),
  code text not null check (code ~ '^[0-9a-z]{1,40}$')
);
create or replace function yomit.codes_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (select from yomit.people where id = new.person_id and (role in ('dev', 'manager') or not active)) then return null; end if;
  return new;
end $$;
create or replace trigger codes_guard before insert or update on yomit.codes for each row execute function yomit.codes_guard();
create or replace function yomit.people_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.role in ('dev', 'manager') or not new.active then delete from yomit.codes where person_id = new.id; end if;
  return new;
end $$;
create or replace trigger people_guard after update on yomit.people for each row execute function yomit.people_guard();
-- Is the app stopped for everyone.
create table if not exists yomit.power (id int primary key check (id = 1), stopped boolean not null default false, at timestamptz not null default now());
insert into yomit.power (id) values (1) on conflict do nothing;
alter table yomit.power add column if not exists back int check (back between 1 and 999); -- while it is stopped: the older version that people may use meanwhile
-- The newest version that each rank may use. The dev may use every version. A new version is open to nobody else until the dev says so.
alter table yomit.power add column if not exists app_all int check (app_all between 1 and 999);
alter table yomit.power add column if not exists app_manager int check (app_manager between 1 and 999);
update yomit.power set app_all = coalesce(app_all, 19), app_manager = coalesce(app_manager, app_all, 19) where app_all is null or app_manager is null;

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
alter table yomit.devices add column if not exists app int; -- the version of the app on that phone
alter table yomit.devices add column if not exists here timestamptz; -- when the app was last open on its screen
alter table yomit.devices add column if not exists back int; -- the older version this phone agreed to use while the app is stopped

-- The places of work, one list for the manager and the dev. Nothing is deleted: a place that was removed is only marked.
create table if not exists yomit.places (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  note text not null default '' check (char_length(note) <= 120),
  gone boolean not null default false,
  at timestamptz not null default now()
);
create unique index if not exists places_name on yomit.places (yomit.plain(name)) where not gone;
-- What people wrote about problems. Whoever wrote it sees their own, the manager and the dev see all, and only the dev changes the state.
create table if not exists yomit.reports (
  id uuid primary key,
  person_id uuid not null references yomit.people (id),
  at timestamptz not null default now(),
  app int,
  body text not null check (char_length(body) between 1 and 1000),
  state text not null default 'new' check (state in ('new', 'doing', 'done')),
  state_at timestamptz,
  seen_dev boolean not null default false,
  seen_manager boolean not null default false
);
create index if not exists reports_person on yomit.reports (person_id, at);
-- What the test user of the dev wrote. It is a table of its own, so nothing that answers the manager, a leader or a worker can count it or show it.
create table if not exists yomit.trial_reports (
  id uuid primary key,
  role text not null, -- the rank that the test user had when it wrote
  at timestamptz not null default now(),
  app int,
  body text not null check (char_length(body) between 1 and 1000),
  state text not null default 'new' check (state in ('new', 'doing', 'done')),
  state_at timestamptz,
  seen_dev boolean not null default false
);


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
-- A group has one leader, and the manager decides who is in it and what the leader sees. Wages can't be seen without hours.
create table if not exists yomit.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  leader_id uuid references yomit.people (id),
  see_shifts boolean not null default true,
  see_hours boolean not null default false,
  see_wages boolean not null default false,
  created timestamptz not null default now(),
  check (see_hours or not see_wages)
);
create table if not exists yomit.members (
  group_id uuid not null references yomit.groups (id) on delete cascade,
  person_id uuid not null references yomit.people (id),
  primary key (group_id, person_id)
);
-- "source" and "shift" are the names of the row and of the shift on the manager's phone, so sending the same thing twice
-- never doubles it.
create table if not exists yomit.hours (
  id uuid primary key default gen_random_uuid(),
  source text not null unique check (source ~ '^[\w-]{1,40}/[\w-]{1,40}$'),
  shift text not null check (shift ~ '^[\w-]{1,40}$'),
  person_id uuid references yomit.people (id),
  name text not null default '' check (char_length(name) <= 60),
  place text not null default '' check (char_length(place) <= 60),
  day date not null check (day between '2020-01-01' and '2099-12-31'),
  minutes int not null check (minutes between 0 and 1440),
  gone_at timestamptz,
  at timestamptz not null default now()
);
-- "was": what a corrected shift said before, every time (day, minutes, person). A phone that still remembers the mistake can't bring it back.
alter table yomit.hours add column if not exists was jsonb;
-- When the worker added it, for a shift that the manager did not write. "late": the date had already passed. The hours from and to are known only if they were written.
alter table yomit.hours add column if not exists added_at timestamptz;
alter table yomit.hours add column if not exists late boolean not null default false;
alter table yomit.hours add column if not exists starts time;
alter table yomit.hours add column if not exists ends time;
create index if not exists hours_person on yomit.hours (person_id, day) where gone_at is null;
create index if not exists hours_added on yomit.hours (added_at) where added_at is not null;
create index if not exists hours_day on yomit.hours (day);
-- Who a person really is, after two were joined.
create or replace function yomit.really(p_id uuid) returns uuid language sql stable security definer set search_path = '' as
$$ select coalesce((select p.merged_into from yomit.people p where p.id = p_id), p_id) $$;
create index if not exists hours_shift on yomit.hours (shift);
-- Money is in whole agorot. "tip" is the part of the tip that this person got.
create table if not exists yomit.wages (
  hour_id uuid primary key references yomit.hours (id),
  rate int not null check (rate between 0 and 999900),
  tip int check (tip between 0 and 99999900)
);
-- Before version 8 the wage was inside the table of the hours. It moves here, and nothing is lost.
do $$
begin
  if exists (select from information_schema.columns where table_schema = 'yomit' and table_name = 'hours' and column_name = 'rate') then
    insert into yomit.wages (hour_id, rate, tip) select id, rate, tip from yomit.hours on conflict do nothing;
    alter table yomit.hours drop column rate, drop column tip;
  end if;
end $$;
-- The whole tip of a shift, before it is shared out. Only the manager and the dev see it.
create table if not exists yomit.tips (
  shift text primary key check (shift ~ '^[\w-]{1,40}$'),
  day date not null check (day between '2020-01-01' and '2099-12-31'),
  place text not null default '' check (char_length(place) <= 60),
  amount int not null check (amount between 0 and 99999900)
);
-- Shifts that were typed for the manager from a list on paper: the hours are already in the tables above, and here is what the phone of the
-- manager needs to show the same (and what is still to be checked). No names or wages are in this file: they are only in the table.
create table if not exists yomit.prepared (id text primary key check (id ~ '^[\w-]{1,40}$'), at timestamptz not null default now(), data jsonb not null);
create table if not exists yomit.alive (id int primary key check (id = 1), at timestamptz not null default now());
create table if not exists yomit.tries (at timestamptz not null default now(), ip text not null);
create table if not exists yomit.log (at timestamptz not null default now(), person_id uuid, action text not null, detail jsonb);
-- What kind of phone it is, only from this list. The phone says it by itself, so whatever else it says is not kept.
create or replace function yomit.kind(p_label text) returns text language sql immutable set search_path = '' as
$$ select coalesce((select k from unnest(array['אייפון', 'סמסונג', 'אנדרואיד', 'מחשב']) k where starts_with(btrim(coalesce(p_label, '')), k)), 'מכשיר לא מזוהה') $$;
-- Someone had the right code of a person who is connected on another phone, and was refused. Only the dev hears about it.
-- Who, when and what kind of phone, and never a code. Nothing here is ever deleted: the dev only marks that it was seen.
do $$
begin
  if to_regclass('yomit.knocks') is null then
    create table yomit.knocks (
      id bigint generated always as identity primary key,
      person_id uuid not null references yomit.people (id),
      device text not null check (device in ('אייפון', 'סמסונג', 'אנדרואיד', 'מחשב', 'מכשיר לא מזוהה')),
      n int not null default 1 check (n > 0), -- tries of the same kind of phone within 10 minutes are one line
      at timestamptz not null default now(),
      last timestamptz not null default now(),
      seen_dev timestamptz
    );
    create index knocks_person on yomit.knocks (person_id, last desc);
    -- The ones from before version 16 of this file were only in the log.
    insert into yomit.knocks (person_id, device, at, last) select l.person_id, yomit.kind(l.detail ->> 'label'), l.at, l.at from yomit.log l join yomit.people p on p.id = l.person_id where l.action = 'login_busy' order by l.at;
  end if;
end $$;

-- The test user of the dev: one line, apart from the people. The code is only locked, like the one of the dev. No code: there is no test user.
create table if not exists yomit.trial (
  id int primary key check (id = 1),
  role text not null check (role in ('worker', 'leader', 'manager')),
  group_id uuid references yomit.groups (id) on delete set null, -- as a leader: which group is seen
  code_lock text,
  token_hash text unique, -- the one phone of the test user. It has nothing to do with the phone of the dev
  label text not null default '',
  app int,
  here timestamptz,
  at timestamptz not null default now()
);

-- The talk about one message, only between the dev and whoever wrote it. Nobody else gets a row, a number or a sign of it, not even the manager.
create table if not exists yomit.chats (
  id uuid primary key,
  report_id uuid references yomit.reports (id),
  trial_id uuid references yomit.trial_reports (id),
  by_dev boolean not null,
  body text not null check (char_length(body) between 1 and 1000),
  at timestamptz not null default now(),
  seen_at timestamptz, -- when the other side read it
  check ((report_id is null) <> (trial_id is null))
);
create index if not exists chats_report on yomit.chats (report_id, at);
create index if not exists chats_trial on yomit.chats (trial_id, at);
create index if not exists chats_new on yomit.chats (by_dev) where seen_at is null;
-- Errors that the app itself noticed on a phone. Only the dev sees them. The same error on the same day is one line.
create table if not exists yomit.crashes (
  id bigint generated always as identity primary key,
  person_id uuid references yomit.people (id), -- nobody: the test user
  app int,
  body text not null check (char_length(body) between 1 and 300),
  n int not null default 1,
  at timestamptz not null default now(),
  last timestamptz not null default now()
);
-- Notices to the phone (Web Push). About the app only to the dev, about the shifts only to the manager.
-- The private key is made by the function of the server (server/push.ts) the first time it runs. It is only here, and it is not in any backup.
create table if not exists yomit.push_key (id int primary key check (id = 1), public text not null, private jsonb not null, at timestamptz not null default now());
create table if not exists yomit.push_subs (
  device_id uuid primary key references yomit.devices (id),
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  at timestamptz not null default now()
);
create table if not exists yomit.pushes (
  id bigint generated always as identity primary key,
  to_role text check (to_role in ('dev', 'manager')),
  to_device uuid references yomit.devices (id), -- only for "send me a try"
  title text not null,
  body text not null,
  at timestamptz not null default now(),
  taken_at timestamptz,
  check ((to_role is null) <> (to_device is null))
);
create index if not exists pushes_wait on yomit.pushes (id) where taken_at is null;
-- Does the site open. It is asked every five minutes.
create table if not exists yomit.site (id int primary key check (id = 1), fails int not null default 0, down boolean not null default false, at timestamptz not null default now());
insert into yomit.site (id) values (1) on conflict do nothing;

-- Nobody can ever have two connected phones, whatever the functions do. Whoever had more than one before version 13 keeps the one
-- that was used last. There is no waiting for an approval any more.
with extra as (
  update yomit.devices d set status = 'off' where d.status = 'ok' and exists (select from yomit.devices o where o.person_id = d.person_id and o.status = 'ok' and (o.seen, o.id) > (d.seen, d.id)) returning d.person_id, d.label)
insert into yomit.log (person_id, action, detail) select person_id, 'one_device', jsonb_build_object('label', label) from extra;
update yomit.devices set status = 'off' where status = 'waiting';
drop index if exists yomit.devices_one;
create unique index devices_one on yomit.devices (person_id) where status = 'ok';

-- ---------- the daily backup ----------
create or replace function yomit.snapshot() returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'weeks', coalesce((select jsonb_agg(to_jsonb(w)) from yomit.weeks w), '[]'),
    'shifts', coalesce((select jsonb_agg(to_jsonb(s)) from yomit.shifts s), '[]'),
    'picks', coalesce((select jsonb_agg(to_jsonb(p)) from yomit.picks p where p.gone_at is null), '[]'),
    'hours', coalesce((select jsonb_agg(to_jsonb(x)) from yomit.hours x where x.gone_at is null), '[]'),
    'wages', coalesce((select jsonb_agg(to_jsonb(x)) from yomit.wages x join yomit.hours y on y.id = x.hour_id where y.gone_at is null), '[]'),
    'tips', coalesce((select jsonb_agg(to_jsonb(x)) from yomit.tips x), '[]'),
    'groups', coalesce((select jsonb_agg(to_jsonb(x)) from yomit.groups x), '[]'),
    'members', coalesce((select jsonb_agg(to_jsonb(x)) from yomit.members x), '[]'),
    'places', coalesce((select jsonb_agg(to_jsonb(x)) from yomit.places x), '[]'),
    'reports', coalesce((select jsonb_agg(to_jsonb(x)) from yomit.reports x), '[]'),
    'trial_reports', coalesce((select jsonb_agg(to_jsonb(x)) from yomit.trial_reports x), '[]'),
    'knocks', coalesce((select jsonb_agg(to_jsonb(x)) from yomit.knocks x), '[]'),
    'chats', coalesce((select jsonb_agg(to_jsonb(x)) from yomit.chats x), '[]'),
    'crashes', coalesce((select jsonb_agg(to_jsonb(x)) from yomit.crashes x), '[]'),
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
  delete from yomit.pushes where at < now() - interval '30 days'; -- only the notices, not what they are about
end $$;

-- ---------- who is asking ----------
create or replace function yomit.stopped() returns boolean language sql stable security definer set search_path = '' as $$ select coalesce((select stopped from yomit.power where id = 1), false) $$;
-- The dev chose an older version for the time that the app is stopped, and this phone agreed to use it.
create or replace function yomit.through(p_back int) returns boolean language sql stable security definer set search_path = '' as
$$ select p_back is not null and exists (select from yomit.power where id = 1 and stopped and back = p_back) $$;
-- Whose phone it is, also while the app is stopped. Only for writing about a problem and for moving to the older version.
create or replace function yomit.app_for(p_role text) returns int language sql stable security definer set search_path = '' as
$$ select case p_role when 'dev' then 999 when 'manager' then (select greatest(app_manager, app_all) from yomit.power where id = 1) else (select app_all from yomit.power where id = 1) end $$;
-- Is this a connected phone that runs a version which is not open to its rank yet. Such a phone gets nothing until it is back in the regular version.
create or replace function yomit.early(p_token text) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select from yomit.devices d join yomit.people p on p.id = d.person_id where d.token_hash = yomit.mark(p_token) and d.status = 'ok' and p.active and d.app > yomit.app_for(p.role)) $$;
create or replace function yomit.owner_of(p_token text) returns yomit.people language sql stable set search_path = '' as
$$ select p.* from yomit.devices d join yomit.people p on p.id = d.person_id where d.token_hash = yomit.mark(p_token) and d.status = 'ok' and p.active and coalesce(d.app, 0) <= yomit.app_for(p.role) $$;
-- Asking for 'manager' is also answered by the dev, who is above. Asking for any other rank is exact.
-- While the app is stopped only the dev is somebody, and a phone that moved to the older version the dev chose. Every function and every policy asks here, so this one line stops them all.
create or replace function yomit.who(p_token text, p_role text default null) returns yomit.people language plpgsql stable set search_path = '' as $$
declare v yomit.people;
begin
  select p.* into v from yomit.devices d join yomit.people p on p.id = d.person_id
    where d.token_hash = yomit.mark(p_token) and d.status = 'ok' and p.active and coalesce(d.app, 0) <= yomit.app_for(p.role) and (p.role = 'dev' or not yomit.stopped() or yomit.through(d.back)) and (p_role is null or p.role = p_role or (p_role = 'manager' and p.role = 'dev'));
  return v;
end $$;

create or replace function yomit.err(t text) returns jsonb language sql immutable set search_path = '' as $$ select jsonb_build_object('error', t) $$;
-- Is this the phone of the test user. Only for showing. yomit.who() never answers it, so whatever asks who() before a change refuses.
create or replace function yomit.trial_of(p_token text, p_role text default null) returns yomit.trial language sql stable set search_path = '' as
$$ select t.* from yomit.trial t where t.token_hash = yomit.mark(p_token) and t.code_lock is not null and not yomit.stopped() and (p_role is null or t.role = p_role) $$;
-- The same, also while the app is stopped. Only for messages about problems, which everyone may write then.
create or replace function yomit.tester(p_token text) returns yomit.trial language sql stable set search_path = '' as
$$ select t.* from yomit.trial t where t.token_hash = yomit.mark(p_token) and t.code_lock is not null $$;
-- The answer to whoever may not do this. While the app is stopped, that is the reason, and the test user is told that nothing was saved.
drop function if exists yomit.no(text); -- the one from before version 17
create or replace function yomit.no(t text, p_token text default null) returns jsonb language sql stable security definer set search_path = '' as
$$ select yomit.err(case when yomit.stopped() then 'stopped' when (yomit.trial_of(p_token)).id is not null then 'trial' when yomit.early(p_token) then 'early' else t end) $$;
-- One person, one shift on a date. An app from before version 26 does not know this word, so it is told the nearest one that it knows.
create or replace function yomit.twice(p_token text) returns jsonb language sql stable security definer set search_path = '' as
$$ select yomit.err(case when exists (select from yomit.devices where token_hash = yomit.mark(p_token) and status = 'ok' and app < 26) then 'overlap' else 'twice' end) $$;
create or replace function yomit.note(p uuid, a text, d jsonb) returns void language sql volatile set search_path = '' as $$ insert into yomit.log (person_id, action, detail) values (p, a, d) $$;

create or replace function yomit.ip() returns text language plpgsql stable set search_path = '' as $$
declare v jsonb;
begin
  v := nullif(current_setting('request.headers', true), '')::jsonb;
  return left(coalesce(v ->> 'cf-connecting-ip', split_part(v ->> 'x-forwarded-for', ',', 1), '?'), 60);
exception when others then return '?';
end $$;

-- ---------- entering ----------
create or replace function yomit.knock(p_person uuid, p_label text) returns void language plpgsql volatile set search_path = '' as $$
declare v_kind text := yomit.kind(p_label);
begin
  update yomit.knocks set n = n + 1, last = now() where id = (select k.id from yomit.knocks k where k.person_id = p_person and k.device = v_kind and k.seen_dev is null and k.last > now() - interval '10 minutes' order by k.id desc limit 1);
  if not found then insert into yomit.knocks (person_id, device) values (p_person, v_kind); end if;
end $$;
-- The phone makes its own long random token and sends it here, so a lost answer can simply be asked for again.
create or replace function public.yomit_login(p_name text, p_code text, p_token text, p_label text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people; d yomit.devices; tr yomit.trial; v_ip text := yomit.ip(); v_code text := yomit.bare(p_code); v_mark text := yomit.mark(v_code);
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{64}$' then return yomit.err('again'); end if;
  if (select count(*) from yomit.tries where ip = v_ip and at > now() - interval '15 minutes') >= 10
    or (select count(*) from yomit.tries where at > now() - interval '1 hour') >= 300 then return yomit.err('slow'); end if;
  select * into v from yomit.people where code_hash = v_mark and active for update;
  if v.id is null then select * into v from yomit.people where active and code_lock is not null and code_lock = extensions.crypt(v_mark, code_lock) for update; end if;
  if v.id is null then
    select * into tr from yomit.trial where code_lock is not null and code_lock = extensions.crypt(v_mark, code_lock) for update;
    if tr.id is not null then
      if yomit.stopped() then return yomit.err('stopped'); end if;
      if tr.token_hash is not null and tr.token_hash <> yomit.mark(p_token) then return yomit.err('busy'); end if;
      if exists (select from yomit.devices where token_hash = yomit.mark(p_token)) then return yomit.err('again'); end if;
      update yomit.trial set token_hash = yomit.mark(p_token), label = yomit.tidy(p_label, 40), here = now() where id = tr.id;
      return jsonb_build_object('status', 'ok', 'name', 'ניסיון', 'role', tr.role, 'trial', true);
    end if;
  end if;
  if v.id is null or (v.role in ('worker', 'leader') and yomit.plain(v.name) <> yomit.plain(left(p_name, 80))) then
    insert into yomit.tries (ip) values (v_ip);
    return yomit.no('wrong', p_token);
  end if;
  if v.role <> 'dev' and yomit.stopped() then
    if exists (select from yomit.devices where person_id = v.id and status = 'ok' and token_hash <> yomit.mark(p_token)) then perform yomit.knock(v.id, p_label); end if;
    return yomit.err('stopped');
  end if;
  if exists (select from yomit.trial where token_hash = yomit.mark(p_token)) then return yomit.err('again'); end if;
  select * into d from yomit.devices where token_hash = yomit.mark(p_token);
  if d.id is not null then
    if d.person_id <> v.id or d.status <> 'ok' then return yomit.err('again'); end if;
    return jsonb_build_object('status', 'ok', 'name', v.name, 'role', v.role);
  end if;
  -- One person, one phone. This is said only to someone who has the right code.
  if exists (select from yomit.devices where person_id = v.id and status = 'ok') then
    perform yomit.knock(v.id, p_label);
    return yomit.err('busy');
  end if;
  insert into yomit.devices (person_id, token_hash, label, status) values (v.id, yomit.mark(p_token), yomit.tidy(p_label, 40), 'ok');
  -- A code from before version 13 was kept only as a mark. It becomes known here, when its owner uses it.
  if v.code_hash = v_mark and v_code ~ '^[0-9]{9}$' and v.role in ('worker', 'leader') then insert into yomit.codes (person_id, code) values (v.id, v_code) on conflict (person_id) do update set code = excluded.code; end if;
  perform yomit.note(v.id, 'login', '{}');
  return jsonb_build_object('status', 'ok', 'name', v.name, 'role', v.role);
end $$;
-- Leaving. Only the phone that asks is switched off, so the same code can enter again without waiting for an approval.
create or replace function public.yomit_logout(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_person uuid;
begin
  update yomit.devices set status = 'off' where token_hash = yomit.mark(p_token) and status <> 'off' returning person_id into v_person;
  if v_person is not null then perform yomit.note(v_person, 'logout', '{}'); end if;
  update yomit.trial set token_hash = null, label = '' where token_hash = yomit.mark(p_token);
  return jsonb_build_object('ok', true);
end $$;

-- ---------- what everyone sees ----------
-- The number of a person, only if someone else has the same name now.
create or replace function yomit.twin(p_id uuid) returns int language sql stable security definer set search_path = '' as
$$ select p.num from yomit.people p where p.id = p_id and p.active and exists (select from yomit.people o where o.active and o.id <> p.id and yomit.plain(o.name) = yomit.plain(p.name)) $$;
create or replace function yomit.version() returns int language sql immutable set search_path = '' as $$ select 23 $$;
drop function if exists public.yomit_state(text, date); -- the one from before version 8
create or replace function public.yomit_state(p_token text, p_week date default null, p_app int default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people; d yomit.devices; tr yomit.trial := yomit.trial_of(p_token); v_week date; v_state text; boss boolean; v_out jsonb;
begin
  if tr.id is not null then
    -- The test user: the rank that the dev chose, and an id that nobody has.
    v.id := '00000000-0000-0000-0000-000000000000'; v.name := 'ניסיון'; v.role := tr.role;
    if tr.app is distinct from coalesce(p_app, tr.app) then update yomit.trial set app = p_app where id = tr.id; end if;
  else
    select * into d from yomit.devices where token_hash = yomit.mark(p_token);
    if d.id is null or d.status <> 'ok' then return yomit.no('out', p_token); end if;
    select * into v from yomit.people where id = d.person_id and active;
    if v.id is null then return yomit.no('out', p_token); end if;
    if v.role <> 'dev' and yomit.stopped() and not yomit.through(d.back) then return yomit.err('stopped'); end if;
    if d.seen < now() - interval '1 hour' or d.app is distinct from coalesce(p_app, d.app) then update yomit.devices set seen = now(), app = coalesce(p_app, app) where id = d.id; end if;
    if coalesce(p_app, d.app, 0) > yomit.app_for(v.role) then return yomit.err('early'); end if;
  end if;
  -- The timer of the server makes the backup. This is a second way, in case the timer stops.
  if not exists (select from yomit.backups where kind = 'daily' and at > now() - interval '1 hour') then perform yomit.backup(); end if;
  boss := v.role in ('manager', 'dev');
  v_week := yomit.week_of(coalesce(p_week, yomit.now_here()::date));
  select state into v_state from yomit.weeks where start = v_week;
  v_out := jsonb_build_object('status', 'ok', 'me', jsonb_build_object('name', v.name, 'role', v.role) || case when tr.id is not null then '{"trial": true}'::jsonb else '{}'::jsonb end,
    'now', to_char(yomit.now_here(), 'YYYY-MM-DD"T"HH24:MI'), 'week', v_week, 'may', yomit.app_for(v.role),
    'state', case when v_state = 'draft' and not boss then 'none' else coalesce(v_state, 'none') end,
    'open', coalesce((select jsonb_agg(w.start order by w.start) from yomit.weeks w where w.state = 'open' and w.start >= yomit.week_of(yomit.now_here()::date)), '[]'),
    'shifts', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'day', s.day, 'starts', to_char(s.starts, 'HH24:MI'), 'ends', to_char(s.ends, 'HH24:MI'), 'title', s.title, 'need', s.need,
        'past', s.day + s.starts <= yomit.now_here(),
        'who', coalesce((select jsonb_agg(jsonb_build_object('name', p.name, 'tag', yomit.twin(p.id), 'mine', p.id = v.id) || case when boss then jsonb_build_object('id', p.id) else '{}'::jsonb end order by k.at, k.id)
          from yomit.picks k join yomit.people p on p.id = k.person_id where k.shift_id = s.id and k.gone_at is null), '[]')) order by s.day, s.starts, s.id)
      from yomit.shifts s where s.week = v_week and not s.gone and (boss or v_state <> 'draft')), '[]'));
  if boss then
    v_out := v_out || jsonb_build_object('people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'num', p.num, 'tag', yomit.twin(p.id), 'role', p.role, 'mine', p.id = v.id,
        'phone', case when p.role <> 'dev' or v.role = 'dev' then (select x.label from yomit.devices x where x.person_id = p.id and x.status = 'ok' order by x.seen desc limit 1) end,
        'waiting', '[]'::jsonb) -- for phones that still have version 12
      -- A manager with the same name as a worker is last, because apps before version 20 connect hours to the first one with that name.
      order by (p.role in ('dev', 'manager') and yomit.twin(p.id) is not null), array_position(array['dev', 'manager', 'leader', 'worker'], p.role), p.name) from yomit.people p where p.active), '[]'),
      'groups', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'leader', g.leader_id, 'shifts', g.see_shifts, 'hours', g.see_hours, 'wages', g.see_wages,
        'members', coalesce((select jsonb_agg(m.person_id) from yomit.members m where m.group_id = g.id), '[]')) order by g.name, g.id) from yomit.groups g), '[]'));
  end if;
  if v.role = 'dev' then
    v_out := v_out || jsonb_build_object('dev', jsonb_build_object('server', yomit.version(), 'stopped', yomit.stopped(), 'back', (select w.back from yomit.power w where w.id = 1),
      'allow', jsonb_build_object('all', yomit.app_for('worker'), 'manager', yomit.app_for('manager')),
      'visit', (select to_char(a.at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD"T"HH24:MI') from yomit.alive a),
      'backup', (select to_char(max(b.at) at time zone 'Asia/Jerusalem', 'YYYY-MM-DD"T"HH24:MI') from yomit.backups b where b.kind = 'daily'),
      'phones', coalesce((select jsonb_agg(jsonb_build_object('name', p.name, 'role', p.role, 'label', x.label, 'app', x.app, 'seen', x.seen at time zone 'Asia/Jerusalem') order by x.seen desc) from yomit.devices x join yomit.people p on p.id = x.person_id where x.status = 'ok' and p.active), '[]')));
  end if;
  return v_out;
end $$;

-- Every open app asks this every two seconds: is the app stopped, and is this phone still connected.
-- While it is stopped, a connected phone also hears which older version it may use. The manager and the dev hear how many messages are new.
-- That is also how the server knows whose app is open right now. It is written once in 8 seconds at most, and only for a phone that is connected.
create or replace function public.yomit_status(p_token text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_stopped boolean := yomit.stopped(); v yomit.people := yomit.who(p_token); tr yomit.trial := yomit.trial_of(p_token); o yomit.people; v_out jsonb;
begin
  if tr.id is not null and (tr.here is null or tr.here < now() - interval '8 seconds') then update yomit.trial set here = now() where id = tr.id; end if;
  if v.id is not null then update yomit.devices set here = now() where token_hash = yomit.mark(p_token) and status = 'ok' and (here is null or here < now() - interval '8 seconds'); end if;
  v_out := jsonb_build_object('stopped', v_stopped, 'open', not v_stopped or v.id is not null, 'in', v.id is not null or tr.id is not null)
    || coalesce((select jsonb_build_object('may', yomit.app_for(p.role)) from yomit.devices d join yomit.people p on p.id = d.person_id where d.token_hash = yomit.mark(p_token) and d.status = 'ok' and p.active), '{}');
  if v_stopped then
    o := yomit.owner_of(p_token);
    if o.id is not null then v_out := v_out || jsonb_build_object('back', (select back from yomit.power where id = 1)); end if;
  end if;
  if v.role = 'dev' then v_out := v_out || jsonb_build_object('news', (select count(*) from yomit.reports where not seen_dev and state <> 'done') + (select count(*) from yomit.trial_reports where not seen_dev and state <> 'done'),
    'knocks', (select count(distinct k.person_id) from yomit.knocks k join yomit.people p on p.id = k.person_id where p.active and k.seen_dev is null));
  elsif v.role = 'manager' or tr.role = 'manager' then v_out := v_out || jsonb_build_object('news', (select count(*) from yomit.reports where not seen_manager and state <> 'done')); end if;
  if v.role in ('dev', 'manager') then v_out := v_out || jsonb_build_object('mark', (select greatest((select max(h.at) from yomit.hours h where h.added_at is not null), (select max(greatest(k.at, k.gone_at)) from yomit.picks k)))::text); end if;
  if yomit.chats_wait(p_token) > 0 then v_out := v_out || jsonb_build_object('chats', yomit.chats_wait(p_token)); end if;
  return v_out;
end $$;
-- The person read the warning and agreed to use the older version until the app is back.
create or replace function public.yomit_back(p_token text, p_version int) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.owner_of(p_token);
begin
  if v.id is null then return yomit.no('out', p_token); end if;
  if not coalesce(yomit.through(p_version), false) then return yomit.err('noback'); end if;
  update yomit.devices set back = p_version where token_hash = yomit.mark(p_token) and status = 'ok';
  perform yomit.note(v.id, 'back', jsonb_build_object('version', p_version));
  return jsonb_build_object('ok', true);
end $$;

-- ---------- messages about problems ----------
-- p_id is made by the phone, so a message whose answer got lost is not written twice.
-- What the test user writes is kept apart, and only the dev hears of it.
create or replace function public.yomit_report_add(p_token text, p_id uuid, p_text text, p_app int default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.owner_of(p_token); tr yomit.trial; v_text text := btrim(regexp_replace(left(coalesce(p_text, ''), 1000), '[\x01-\x09\x0b-\x1f\x7f]', ' ', 'g'), E' \n');
begin
  if v.id is null then tr := yomit.tester(p_token); end if;
  if v.id is null and tr.id is null then return yomit.no('out', p_token); end if;
  if p_id is null or v_text = '' then return yomit.err('bad'); end if;
  if v.id is null then
    perform 1 from yomit.trial where id = tr.id for update;
    if exists (select from yomit.trial_reports where id = p_id) then return jsonb_build_object('ok', true); end if;
    if exists (select from yomit.reports where id = p_id) then return yomit.err('bad'); end if;
    if (select count(*) from yomit.trial_reports where at > now() - interval '1 hour') >= 10 then return yomit.err('much'); end if;
    insert into yomit.trial_reports (id, role, app, body) values (p_id, tr.role, case when p_app between 1 and 999 then p_app end, v_text);
    perform yomit.tell('dev', 'בדיקה: דיווח חדש', v_text);
    return jsonb_build_object('ok', true);
  end if;
  perform 1 from yomit.people where id = v.id for update;
  if exists (select from yomit.reports where id = p_id) then return case when exists (select from yomit.reports where id = p_id and person_id = v.id) then jsonb_build_object('ok', true) else yomit.err('bad') end; end if;
  if (select count(*) from yomit.reports where person_id = v.id and at > now() - interval '1 hour') >= 10 then return yomit.err('much'); end if;
  insert into yomit.reports (id, person_id, app, body, seen_dev, seen_manager) values (p_id, v.id, case when p_app between 1 and 999 then p_app end, v_text, v.role = 'dev', v.role = 'manager');
  if v.role <> 'dev' then perform yomit.tell('dev', 'דיווח חדש מ' || v.name, v_text); end if;
  return jsonb_build_object('ok', true);
end $$;
create or replace function public.yomit_reports(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v yomit.people := yomit.owner_of(p_token); tr yomit.trial := yomit.tester(p_token); v_role text := coalesce(v.role, tr.role); boss boolean := v_role in ('dev', 'manager'); v_tests boolean := v.role = 'dev' or (v.id is null and tr.id is not null);
begin
  if v_role is null then return yomit.no('out', p_token); end if;
  return jsonb_build_object('ok', true, 'all', boss, 'can', v_role = 'dev', 'list', coalesce((select jsonb_agg(to_jsonb(q) - 'k' - 'nth' order by q.k desc, q.id) from (
    select r.id, r.at k, to_char(r.at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD"T"HH24:MI') at, r.app, r.body text, r.state, coalesce(r.person_id = v.id, false) mine, case when boss then p.name end name, case when boss then p.role end role,
      case v_role when 'dev' then not r.seen_dev when 'manager' then not r.seen_manager else false end fresh, false trial,
      case when (v.role = 'dev') <> (r.person_id = v.id) then (select jsonb_build_object('n', count(*), 'wait', count(*) filter (where c.seen_at is null and c.by_dev <> (v.role = 'dev'))) from yomit.chats c where c.report_id = r.id) end chat,
      row_number() over (partition by r.state = 'done' order by r.at desc) nth -- the ones that are done never push out one that still waits
    from yomit.reports r join yomit.people p on p.id = r.person_id where boss or r.person_id = v.id
    union all -- only the dev and the test user get here
    select r.id, r.at, to_char(r.at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD"T"HH24:MI'), r.app, r.body, r.state, v.id is null, case when boss then 'בדיקה' end, case when boss then r.role end, v.role is not null and not r.seen_dev, true,
      (select jsonb_build_object('n', count(*), 'wait', count(*) filter (where c.seen_at is null and c.by_dev = (v.id is null))) from yomit.chats c where c.trial_id = r.id),
      row_number() over (partition by r.state = 'done' order by r.at desc)
    from yomit.trial_reports r where v_tests) q where q.nth <= 300), '[]'));
end $$;
create or replace function public.yomit_reports_seen(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.owner_of(p_token);
begin
  if v.id is null or v.role not in ('dev', 'manager') then return yomit.no('manager', p_token); end if;
  if v.role = 'dev' then update yomit.reports set seen_dev = true where not seen_dev; update yomit.trial_reports set seen_dev = true where not seen_dev; else update yomit.reports set seen_manager = true where not seen_manager; end if;
  return jsonb_build_object('ok', true);
end $$;
-- Only the dev repairs, so only the dev says how far it is.
create or replace function public.yomit_report_state(p_token text, p_id uuid, p_state text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'dev');
begin
  if v.id is null then return yomit.no('dev', p_token); end if;
  if p_state is null or p_state not in ('new', 'doing', 'done') then return yomit.err('bad'); end if;
  update yomit.reports set state = p_state, state_at = now() where id = p_id;
  if not found then update yomit.trial_reports set state = p_state, state_at = now() where id = p_id; end if;
  if not found then return yomit.err('gone'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- the places of work ----------
create or replace function public.yomit_places(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager');
begin
  if v.id is null and (yomit.trial_of(p_token, 'manager')).id is null then return yomit.no('manager', p_token); end if;
  return jsonb_build_object('ok', true, 'list', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'note', x.note, 'gone', x.gone) order by x.name, x.id) from yomit.places x), '[]'));
end $$;
create or replace function public.yomit_place_save(p_token text, p_id uuid, p_name text, p_note text, p_gone boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager'); v_name text := yomit.tidy(p_name, 60); v_id uuid := p_id;
begin
  if v.id is null then return yomit.no('manager', p_token); end if;
  if v_name = '' or p_gone is null then return yomit.err('bad'); end if;
  if v_id is null then
    if (select count(*) from yomit.places) >= 500 then return yomit.err('much'); end if;
    insert into yomit.places (name, note, gone) values (v_name, yomit.tidy(p_note, 120), p_gone) returning id into v_id;
  else
    update yomit.places set name = v_name, note = yomit.tidy(p_note, 120), gone = p_gone, at = now() where id = v_id;
    if not found then return yomit.err('gone'); end if;
  end if;
  perform yomit.note(v.id, 'place', jsonb_build_object('id', v_id, 'gone', p_gone));
  return jsonb_build_object('ok', true, 'id', v_id);
exception when unique_violation then return yomit.err('place');
end $$;
-- Whose app is open right now. Only the dev may ask, and gets a name, a rank and a kind of device.
create or replace function public.yomit_online(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'dev');
begin
  if v.id is null then return yomit.no('dev', p_token); end if;
  return jsonb_build_object('ok', true, 'list', coalesce((select jsonb_agg(jsonb_build_object('name', p.name, 'role', p.role, 'label', d.label, 'mine', p.id = v.id) order by array_position(array['dev', 'manager', 'leader', 'worker'], p.role), p.name)
    from yomit.devices d join yomit.people p on p.id = d.person_id where d.status = 'ok' and p.active and d.here > now() - interval '25 seconds'), '[]'));
end $$;
-- For the dev only: which version everyone has, when it was last open, and who tried to enter from another phone.
create or replace function public.yomit_watch(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'dev');
begin
  if v.id is null then return yomit.no('dev', p_token); end if;
  return jsonb_build_object('ok', true, 'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'app', d.app, 'on', coalesce(d.status = 'ok', false),
      'seen', to_char(greatest(d.seen, d.here) at time zone 'Asia/Jerusalem', 'YYYY-MM-DD"T"HH24:MI'),
      'until', (select max(k.last) from yomit.knocks k where k.person_id = p.id),
      'knocks', coalesce((select jsonb_agg(jsonb_build_object('device', k.device, 'n', k.n, 'at', to_char(k.last at time zone 'Asia/Jerusalem', 'YYYY-MM-DD"T"HH24:MI'), 'fresh', k.seen_dev is null) order by k.last desc, k.id desc)
        from (select * from yomit.knocks x where x.person_id = p.id order by x.seen_dev is null desc, x.last desc, x.id desc limit 50) k), '[]')))
    from yomit.people p left join lateral (select * from yomit.devices x where x.person_id = p.id order by x.status = 'ok' desc, x.seen desc limit 1) d on true where p.active), '[]'));
end $$;
-- The dev saw them. Only what was already on the screen is marked, so a try that came meanwhile stays red.
create or replace function public.yomit_watch_seen(p_token text, p_person uuid, p_until timestamptz) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'dev');
begin
  if v.id is null then return yomit.no('dev', p_token); end if;
  if p_person is null or p_until is null then return yomit.err('bad'); end if;
  update yomit.knocks set seen_dev = now() where person_id = p_person and seen_dev is null and last <= p_until;
  return jsonb_build_object('ok', true);
end $$;
-- Stopping the app for everyone else, and bringing it back. p_back is the older version that people may use meanwhile, or nothing.
-- When it is back, everyone may use every version again, and nobody is marked any more.
drop function if exists public.yomit_power(text, boolean); -- the one from before version 15. The same question still works.
create or replace function public.yomit_power(p_token text, p_stop boolean, p_back int default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'dev'); v_back int := case when p_stop then p_back end;
begin
  if v.id is null then return yomit.no('dev', p_token); end if;
  if p_stop is null or v_back not between 1 and 999 then return yomit.err('bad'); end if;
  insert into yomit.power as w (id, stopped, back) values (1, p_stop, v_back) on conflict (id) do update set stopped = excluded.stopped, back = excluded.back, at = now();
  if not p_stop then update yomit.devices set back = null where back is not null; end if;
  perform yomit.note(v.id, case when p_stop then 'stop' else 'start' end, jsonb_build_object('back', v_back));
  return jsonb_build_object('ok', true, 'stopped', p_stop, 'back', v_back);
end $$;
-- Which rank may use which version. 'manager': only the manager, before the others. 'all': everyone. Taking the manager back is the number that everyone has.
-- The files of the regular version are changed separately. This number has to be raised before them.
create or replace function yomit.allow(p_who text, p_version int) returns text language plpgsql volatile set search_path = '' as $$
begin
  if p_version is null or p_version not between 1 and 999 or p_who is null or p_who not in ('manager', 'all') then return 'bad'; end if;
  if p_who = 'all' then update yomit.power set app_all = p_version, app_manager = p_version where id = 1;
  else update yomit.power set app_manager = greatest(p_version, app_all) where id = 1; end if;
  return 'ok';
end $$;
create or replace function public.yomit_allow(p_token text, p_who text, p_version int) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'dev');
begin
  if v.id is null then return yomit.no('dev', p_token); end if;
  if yomit.allow(p_who, p_version) <> 'ok' then return yomit.err('bad'); end if;
  perform yomit.note(v.id, 'allow', jsonb_build_object('who', p_who, 'version', p_version));
  return jsonb_build_object('ok', true, 'all', yomit.app_for('worker'), 'manager', yomit.app_for('manager'));
end $$;
-- The test user, only for the dev. p_do: 'code' makes a new code and shows it once, 'role' changes the rank and keeps the code and the
-- phone, 'release' frees the phone, 'off' cancels the code. Without p_do it only says how things are.
create or replace function public.yomit_trial(p_token text, p_do text default null, p_role text default null, p_group uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'dev'); t yomit.trial; v_code text;
begin
  if v.id is null then return yomit.no('dev', p_token); end if;
  if p_do is not null then
    if p_do not in ('code', 'role', 'release', 'off') then return yomit.err('bad'); end if;
    if p_do in ('code', 'role') then
      if p_role is null or p_role not in ('worker', 'leader', 'manager') then return yomit.err('bad'); end if;
      if p_role = 'leader' and not exists (select from yomit.groups where id = p_group) then return yomit.err('group'); end if;
      insert into yomit.trial as w (id, role, group_id) values (1, p_role, case when p_role = 'leader' then p_group end) on conflict (id) do update set role = excluded.role, group_id = excluded.group_id, at = now();
    end if;
    if p_do = 'code' then
      v_code := yomit.new_code('dev');
      update yomit.trial set code_lock = yomit.seal(yomit.mark(v_code)), token_hash = null, label = '' where id = 1;
    elsif p_do = 'release' then update yomit.trial set token_hash = null, label = '' where id = 1;
    elsif p_do = 'off' then update yomit.trial set code_lock = null, token_hash = null, label = '' where id = 1;
    end if;
    perform yomit.note(v.id, 'trial', jsonb_build_object('do', p_do, 'role', p_role));
  end if;
  select * into t from yomit.trial where id = 1;
  return jsonb_build_object('ok', true, 'on', t.code_lock is not null, 'role', t.role, 'group', t.group_id, 'app', t.app, 'phone', case when t.token_hash is not null then t.label end)
    || case when v_code is null then '{}'::jsonb else jsonb_build_object('code', v_code) end;
end $$;
-- ---------- choosing shifts ----------
-- One place for the rules: first come first served, never more people than needed, one shift on a date, and no two shifts at the same time.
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
  -- Hours that are already written on that date are a shift too. Someone who is being moved inside the same date is still in the same shift.
  if exists (select from yomit.picks k join yomit.shifts o on o.id = k.shift_id where k.person_id = p_person and k.gone_at is null and not o.gone and o.day = s.day)
    or (exists (select from yomit.hours h where h.person_id = p_person and h.day = s.day and h.gone_at is null)
      and not exists (select from yomit.picks k join yomit.shifts o on o.id = k.shift_id where k.person_id = p_person and k.gone_at = now() and o.day = s.day)) then return yomit.err('twice'); end if;
  if exists (select from yomit.picks k join yomit.shifts o on o.id = k.shift_id where k.person_id = p_person and k.gone_at is null and not o.gone and o.day between s.day - 1 and s.day + 1
      and (o.day + o.starts, o.day + o.ends + case when o.ends <= o.starts then interval '1 day' else interval '0' end)
        overlaps (s.day + s.starts, s.day + s.ends + case when s.ends <= s.starts then interval '1 day' else interval '0' end)) then return yomit.err('overlap'); end if;
  insert into yomit.picks (shift_id, person_id, by_person) values (s.id, p_person, p_by);
  perform yomit.note(p_by, 'pick', jsonb_build_object('shift', s.id, 'person', p_person));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.yomit_pick(p_token text, p_shift uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token); r jsonb;
begin
  if v.id is null then return yomit.no('out', p_token); end if;
  r := yomit.take(p_shift, v.id, v.id, false);
  return case when r ->> 'error' = 'twice' then yomit.twice(p_token) else r end;
end $$;

-- There is no way to say whose choice to cancel: it is always the one of the phone that is asking.
create or replace function public.yomit_unpick(p_token text, p_shift uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token); s yomit.shifts;
begin
  if v.id is null then return yomit.no('out', p_token); end if;
  select * into s from yomit.shifts where id = p_shift and not gone for update;
  if s.id is null then return yomit.err('gone'); end if;
  if not exists (select from yomit.picks where shift_id = s.id and person_id = v.id and gone_at is null) then return yomit.err('notmine'); end if;
  if (select state from yomit.weeks where start = s.week) <> 'open' then return yomit.err('closed'); end if;
  if s.day + s.starts <= yomit.now_here() then return yomit.err('past'); end if;
  update yomit.picks set gone_at = now() where shift_id = s.id and person_id = v.id and gone_at is null;
  perform yomit.note(v.id, 'unpick', jsonb_build_object('shift', s.id, 'person', v.id));
  return jsonb_build_object('ok', true);
end $$;

-- ---------- only the manager (and the dev) ----------
create or replace function public.yomit_assign(p_token text, p_shift uuid, p_person uuid, p_on boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager'); r jsonb;
begin
  if v.id is null then return yomit.no('manager', p_token); end if;
  if p_on then r := yomit.take(p_shift, p_person, v.id, true); return case when r ->> 'error' = 'twice' then yomit.twice(p_token) else r end; end if;
  update yomit.picks set gone_at = now() where shift_id = p_shift and person_id = p_person and gone_at is null;
  if found then perform yomit.note(v.id, 'unpick', jsonb_build_object('shift', p_shift, 'person', p_person)); end if;
  return jsonb_build_object('ok', true);
end $$;

-- From one shift to another, all or nothing: if the new one is full, the person stays where they were.
create or replace function public.yomit_move(p_token text, p_from uuid, p_to uuid, p_person uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager'); r jsonb;
begin
  if v.id is null then return yomit.no('manager', p_token); end if;
  if p_from = p_to then return yomit.err('bad'); end if;
  begin
    perform 1 from yomit.people where id = p_person and active for update;
    update yomit.picks set gone_at = now() where shift_id = p_from and person_id = p_person and gone_at is null;
    if not found then r := yomit.err('gone'); else r := yomit.take(p_to, p_person, v.id, true); end if;
    if r ? 'error' then raise exception 'back'; end if;
    perform yomit.note(v.id, 'unpick', jsonb_build_object('shift', p_from, 'person', p_person));
  exception when raise_exception then null; -- the update above is undone here, and r still says why
  end;
  return case when r ->> 'error' = 'twice' then yomit.twice(p_token) else r end;
end $$;

create or replace function public.yomit_shift_save(p_token text, p_id uuid, p_day date, p_starts time, p_ends time, p_title text, p_need int) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager'); v_week date := yomit.week_of(p_day); s yomit.shifts; v_was text;
begin
  if v.id is null then return yomit.no('manager', p_token); end if;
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
    if p_day <> s.day and exists (select from yomit.picks k join yomit.picks k2 on k2.person_id = k.person_id and k2.gone_at is null join yomit.shifts o on o.id = k2.shift_id and not o.gone and o.day = p_day and o.id <> s.id
      where k.shift_id = s.id and k.gone_at is null) then return yomit.twice(p_token); end if;
    v_was := yomit.shift_text(s.day, s.starts, s.ends, s.title);
    update yomit.shifts set week = v_week, day = p_day, starts = p_starts, ends = p_ends, title = yomit.tidy(p_title, 40), need = p_need where id = s.id;
  end if;
  perform yomit.note(v.id, 'shift', jsonb_build_object('shift', s.id, 'new', p_id is null, 'was', v_was));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.yomit_shift_remove(p_token text, p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager');
begin
  if v.id is null then return yomit.no('manager', p_token); end if;
  update yomit.shifts set gone = true where id = p_id and not gone;
  if found then perform yomit.note(v.id, 'shift_remove', jsonb_build_object('shift', p_id)); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.yomit_week(p_token text, p_week date, p_state text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager');
begin
  if v.id is null then return yomit.no('manager', p_token); end if;
  if p_week is null or p_state is null or p_state not in ('draft', 'open', 'locked') then return yomit.err('bad'); end if;
  insert into yomit.weeks (start, state) values (yomit.week_of(p_week), p_state) on conflict (start) do update set state = excluded.state;
  perform yomit.note(v.id, 'week', jsonb_build_object('week', p_week, 'state', p_state));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.yomit_week_copy(p_token text, p_from date, p_to date) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager'); a date := yomit.week_of(p_from); b date := yomit.week_of(p_to); n int;
begin
  if v.id is null then return yomit.no('manager', p_token); end if;
  if a is null or b is null then return yomit.err('bad'); end if;
  insert into yomit.weeks (start) values (b) on conflict do nothing;
  perform 1 from yomit.weeks where start = b for update;
  if exists (select from yomit.shifts where week = b and not gone) then return yomit.err('notempty'); end if;
  insert into yomit.shifts (week, day, starts, ends, title, need) select b, s.day + (b - a), s.starts, s.ends, s.title, s.need from yomit.shifts s where s.week = a and not s.gone;
  get diagnostics n = row_count;
  if n = 0 then return yomit.err('empty'); end if;
  perform yomit.note(v.id, 'week_copy', jsonb_build_object('from', a, 'to', b));
  return jsonb_build_object('ok', true, 'n', n);
end $$;

-- p_code false: only the worker, without a code. p_same is from version 18 and does nothing: a name that is taken is always refused, so nobody is written twice.
drop function if exists public.yomit_person_add(text, text);
create or replace function public.yomit_person_add(p_token text, p_name text, p_code boolean default true, p_same boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager'); v_name text := yomit.tidy(p_name, 40); v_code text; p yomit.people;
begin
  if v.id is null then return yomit.no('manager', p_token); end if;
  if v_name = '' then return yomit.err('bad'); end if;
  perform pg_advisory_xact_lock(8377); -- one at a time, so the same name can't slip in twice
  if (select count(*) from yomit.people where active) >= 200 then return yomit.err('bad'); end if;
  if exists (select from yomit.people where active and yomit.plain(name) = yomit.plain(v_name)) then return yomit.err('name'); end if;
  if coalesce(p_code, true) then v_code := yomit.new_code('worker'); end if;
  insert into yomit.people (name, code_hash) values (v_name, case when v_code is not null then yomit.mark(v_code) end) returning * into p;
  if v_code is not null then insert into yomit.codes (person_id, code) values (p.id, v_code); end if;
  perform yomit.note(v.id, 'person_add', jsonb_build_object('name', v_name));
  return jsonb_build_object('ok', true, 'id', p.id, 'num', p.num, 'name', v_name) || case when v_code is null then '{}'::jsonb else jsonb_build_object('code', v_code) end;
exception when unique_violation then return yomit.err('again');
end $$;
-- Is this code already the code of someone else.
create or replace function yomit.taken(p_code text, p_person uuid) returns boolean language sql stable set search_path = '' as $$
  select exists (select from yomit.people where active and id <> p_person and (code_hash = yomit.mark(p_code) or (code_lock is not null and code_lock = extensions.crypt(yomit.mark(p_code), code_lock))))
    or exists (select from yomit.trial where code_lock is not null and code_lock = extensions.crypt(yomit.mark(p_code), code_lock))
$$;
-- A new code. The old one, and every phone that used it, stop working in the same moment.
-- For leaders and workers the server makes it, or the dev chooses it. For the dev and the manager only the dev can do this, always
-- chooses it, and it never comes back from here.
drop function if exists public.yomit_person_code(text, uuid);
create or replace function public.yomit_person_code(p_token text, p_person uuid, p_code text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager'); p yomit.people; v_code text := yomit.bare(p_code); top boolean;
begin
  if v.id is null then return yomit.no('manager', p_token); end if;
  select * into p from yomit.people where id = p_person and active for update;
  if p.id is null then return yomit.err('gone'); end if;
  top := p.role in ('dev', 'manager');
  if v.role <> 'dev' and top then return yomit.err('rank'); end if;
  if v.role <> 'dev' and p_code is not null then return yomit.err('dev'); end if;
  if top then
    if not yomit.strong(v_code) then return yomit.err('weak'); end if;
  elsif p_code is null then v_code := yomit.new_code(p.role);
  elsif length(v_code) < 6 then return yomit.err('short');
  end if;
  if yomit.taken(v_code, p.id) then return yomit.err('taken'); end if;
  if top then
    update yomit.people set code_lock = yomit.seal(yomit.mark(v_code)), code_hash = null where id = p.id;
  else
    update yomit.people set code_hash = yomit.mark(v_code), code_lock = null where id = p.id;
    insert into yomit.codes (person_id, code) values (p.id, v_code) on conflict (person_id) do update set code = excluded.code;
  end if;
  update yomit.devices set status = 'off' where person_id = p.id and token_hash <> yomit.mark(p_token);
  perform yomit.note(v.id, 'code', jsonb_build_object('person', p.id));
  return jsonb_build_object('ok', true, 'name', p.name, 'role', p.role) || case when top then '{}'::jsonb else jsonb_build_object('code', v_code) end;
end $$;

-- A phone that was lost or replaced. The code stays the same and can enter from another phone at once.
create or replace function public.yomit_release(p_token text, p_person uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager'); p yomit.people;
begin
  if v.id is null then return yomit.no('manager', p_token); end if;
  select * into p from yomit.people where id = p_person and active for update;
  if p.id is null then return yomit.err('gone'); end if;
  if v.role <> 'dev' and p.role in ('dev', 'manager') then return yomit.err('rank'); end if;
  update yomit.devices set status = 'off' where person_id = p.id and status <> 'off';
  perform yomit.note(v.id, 'release', jsonb_build_object('person', p.id));
  return jsonb_build_object('ok', true);
end $$;

-- Nothing that this person did is deleted: the hours and the shifts that were stay, and only the future shifts become free.
create or replace function public.yomit_person_remove(p_token text, p_person uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager'); p yomit.people;
begin
  if v.id is null then return yomit.no('manager', p_token); end if;
  select * into p from yomit.people where id = p_person and active for update;
  if p.id is null then return yomit.err('gone'); end if;
  if p.role = 'dev' or (p.role = 'manager' and v.role <> 'dev') then return yomit.err('rank'); end if;
  update yomit.people set active = false, code_hash = null, code_lock = null where id = p.id;
  update yomit.groups set leader_id = null where leader_id = p_person;
  delete from yomit.members where person_id = p_person;
  update yomit.devices set status = 'off' where person_id = p_person;
  update yomit.picks k set gone_at = now() from yomit.shifts s where s.id = k.shift_id and k.person_id = p_person and k.gone_at is null and s.day + s.starts > yomit.now_here();
  perform yomit.note(v.id, 'person_remove', jsonb_build_object('person', p_person));
  return jsonb_build_object('ok', true);
end $$;
create or replace function public.yomit_person_name(p_token text, p_person uuid, p_name text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager'); p yomit.people; v_name text := yomit.tidy(p_name, 40);
begin
  if v.id is null then return yomit.no('manager', p_token); end if;
  select * into p from yomit.people where id = p_person and active for update;
  if p.id is null then return yomit.err('gone'); end if;
  if p.role = 'dev' and v.role <> 'dev' then return yomit.err('rank'); end if;
  if v_name = '' then return yomit.err('bad'); end if;
  perform pg_advisory_xact_lock(8377);
  if yomit.plain(v_name) <> yomit.plain(p.name) and exists (select from yomit.people o where o.active and o.id <> p.id and yomit.plain(o.name) = yomit.plain(v_name)) then return yomit.err('name'); end if;
  update yomit.people set name = v_name where id = p.id;
  update yomit.hours set name = v_name where person_id = p.id and name <> v_name;
  perform yomit.note(v.id, 'person_name', jsonb_build_object('person', p.id, 'name', v_name, 'was', p.name));
  return jsonb_build_object('ok', true);
exception when unique_violation then return yomit.err('name');
end $$;

-- ---------- groups and their leaders ----------
-- A person is a leader exactly as long as there is a group to lead. Whoever leads can't be in a group, so nobody ever sees
-- someone of the same rank or higher.
create or replace function yomit.ranks() returns void language plpgsql volatile set search_path = '' as $$
begin
  update yomit.groups g set leader_id = null from yomit.people p where p.id = g.leader_id and (p.role in ('manager', 'dev') or not p.active);
  update yomit.people p set role = 'leader' where p.role = 'worker' and p.active and exists (select from yomit.groups g where g.leader_id = p.id);
  update yomit.people p set role = 'worker' where p.role = 'leader' and not exists (select from yomit.groups g where g.leader_id = p.id);
  delete from yomit.members m using yomit.people p where p.id = m.person_id and (p.role <> 'worker' or not p.active);
end $$;

create or replace function public.yomit_group_save(p_token text, p_id uuid, p_name text, p_leader uuid, p_members jsonb, p_shifts boolean, p_hours boolean, p_wages boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager'); v_id uuid := p_id; v_name text := yomit.tidy(p_name, 40); v_members uuid[];
begin
  if v.id is null then return yomit.no('manager', p_token); end if;
  if v_name = '' or jsonb_typeof(p_members) is distinct from 'array' or jsonb_array_length(p_members) > 200 then return yomit.err('bad'); end if;
  lock table yomit.groups in share row exclusive mode;
  select coalesce(array_agg(distinct x::uuid), '{}') into v_members from jsonb_array_elements_text(p_members) x;
  if p_leader is not null and not exists (select from yomit.people where id = p_leader and active and role in ('worker', 'leader')) then return yomit.err('rank'); end if;
  if p_leader = any (v_members) or exists (select from unnest(v_members) m where not exists (select from yomit.people p where p.id = m and p.active and p.role = 'worker')) then return yomit.err('rank'); end if;
  if v_id is null then
    if (select count(*) from yomit.groups) >= 50 then return yomit.err('bad'); end if;
    insert into yomit.groups (name) values (v_name) returning id into v_id;
  end if;
  update yomit.groups set name = v_name, leader_id = p_leader, see_shifts = coalesce(p_shifts, false), see_hours = coalesce(p_hours, false) or coalesce(p_wages, false), see_wages = coalesce(p_wages, false) where id = v_id;
  if not found then return yomit.err('gone'); end if;
  delete from yomit.members where group_id = v_id;
  insert into yomit.members (group_id, person_id) select v_id, m from unnest(v_members) m;
  perform yomit.ranks();
  perform yomit.note(v.id, 'group', jsonb_build_object('group', v_id, 'leader', p_leader, 'members', p_members, 'shifts', p_shifts, 'hours', p_hours, 'wages', p_wages));
  return jsonb_build_object('ok', true, 'id', v_id);
exception when invalid_text_representation then return yomit.err('bad');
end $$;

create or replace function public.yomit_group_remove(p_token text, p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager');
begin
  if v.id is null then return yomit.no('manager', p_token); end if;
  lock table yomit.groups in share row exclusive mode;
  delete from yomit.groups where id = p_id;
  perform yomit.ranks();
  perform yomit.note(v.id, 'group_remove', jsonb_build_object('group', p_id));
  return jsonb_build_object('ok', true);
end $$;

-- ---------- only the dev ----------
-- Another manager. The one before becomes a worker in the same moment, and stays connected on one phone only.
drop function if exists public.yomit_manager_set(text, uuid);
create or replace function public.yomit_manager_set(p_token text, p_person uuid, p_code text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'dev'); p yomit.people; v_old uuid; v_code text := yomit.bare(p_code);
begin
  if v.id is null then return yomit.no('dev', p_token); end if;
  lock table yomit.groups in share row exclusive mode;
  perform 1 from yomit.people where active order by id for update;
  select * into p from yomit.people where id = p_person and active;
  if p.id is null then return yomit.err('gone'); end if;
  if p.role not in ('worker', 'leader') then return yomit.err('rank'); end if;
  if not yomit.strong(v_code) then return yomit.err('weak'); end if;
  if yomit.taken(v_code, p.id) then return yomit.err('taken'); end if;
  select id into v_old from yomit.people where role = 'manager' and active;
  if v_old is not null then
    update yomit.people set role = 'worker' where id = v_old; -- the code stays locked, so it is not shown to anyone
  end if;
  update yomit.people set role = 'manager', code_hash = null, code_lock = yomit.seal(yomit.mark(v_code)) where id = p.id;
  perform yomit.ranks();
  perform yomit.note(v.id, 'manager', jsonb_build_object('person', p.id, 'before', v_old));
  return jsonb_build_object('ok', true, 'name', p.name, 'role', 'manager');
end $$;

drop function if exists public.yomit_device(text, uuid, boolean); -- approving a second phone, before version 13

create or replace function public.yomit_backups(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager');
begin
  if v.id is null and (yomit.trial_of(p_token, 'manager')).id is null then return yomit.no('manager', p_token); end if;
  return jsonb_build_object('ok', true, 'list', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'day', b.day, 'kind', b.kind,
      'time', to_char(b.at at time zone 'Asia/Jerusalem', 'HH24:MI'),
      'shifts', (select count(*) from jsonb_array_elements(b.data -> 'shifts') x where not (x ->> 'gone')::boolean), 'picks', jsonb_array_length(b.data -> 'picks')) order by b.day desc, b.at desc) from yomit.backups b), '[]'));
end $$;

-- What is there now is put aside first, so a restore can always be undone. People, codes, hours and wages don't change.
create or replace function public.yomit_restore(p_token text, p_backup bigint) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager'); b yomit.backups;
begin
  if v.id is null then return yomit.no('manager', p_token); end if;
  select * into b from yomit.backups where id = p_backup;
  if b.id is null then return yomit.err('gone'); end if;
  lock table yomit.weeks, yomit.shifts, yomit.picks in exclusive mode;
  insert into yomit.backups (day, kind, data) values (yomit.now_here()::date, 'before', yomit.snapshot());
  delete from yomit.picks where true;
  delete from yomit.shifts where true;
  delete from yomit.weeks where true;
  insert into yomit.weeks select * from jsonb_populate_recordset(null::yomit.weeks, b.data -> 'weeks');
  insert into yomit.shifts select * from jsonb_populate_recordset(null::yomit.shifts, b.data -> 'shifts');
  insert into yomit.picks (id, shift_id, person_id, by_person, at) select distinct on (k.shift_id, p.id) k.id, k.shift_id, p.id, k.by_person, k.at from jsonb_populate_recordset(null::yomit.picks, b.data -> 'picks') k
    join yomit.people p on p.id = yomit.really(k.person_id) join yomit.shifts s on s.id = k.shift_id where p.active or s.day + s.starts <= yomit.now_here();
  perform yomit.note(v.id, 'restore', jsonb_build_object('backup', b.id));
  return jsonb_build_object('ok', true);
end $$;

-- ---------- hours, wages and tips ----------
-- These three answer only about the phone that is asking. The token is told to the database for one request, and is
-- checked again here: writing any other text in "yomit.token" gives nobody, and nobody sees nothing.
create or replace function yomit.me() returns uuid language sql stable security definer set search_path = '' as
$$ select (yomit.who(current_setting('yomit.token', true))).id $$;
create or replace function yomit.my_role() returns text language sql stable security definer set search_path = '' as
$$ select coalesce((yomit.who(current_setting('yomit.token', true))).role, (yomit.trial_of(current_setting('yomit.token', true))).role) $$;
create or replace function yomit.is_boss() returns boolean language sql stable security definer set search_path = '' as
$$ select (yomit.who(current_setting('yomit.token', true), 'manager')).id is not null $$;
-- For seeing only: the manager, the dev, and the test user while it is a manager. Whatever changes something asks is_boss, which never says yes to the test user.
create or replace function yomit.sees_boss() returns boolean language sql stable security definer set search_path = '' as
$$ select yomit.is_boss() or (yomit.trial_of(current_setting('yomit.token', true), 'manager')).id is not null $$;
-- The group that the test user sees while it is a leader.
create or replace function yomit.trial_group() returns uuid language sql stable security definer set search_path = '' as
$$ select (yomit.trial_of(current_setting('yomit.token', true), 'leader')).group_id $$;
-- Made-up hours, because the test user has none. They are made while asking, and are not in any table.
create or replace function yomit.trial_rows(a date, b date) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', 'trial' || d::date, 'shift', 'trial' || d::date, 'person', null, 'mine', true, 'name', 'ניסיון', 'place', 'דוגמה, לא אמיתי', 'day', d::date, 'min', 300, 'rate', 4500, 'tip', 5000) order by d), '[]')
    from generate_series(a::timestamp, least(b - 1, yomit.now_here()::date)::timestamp, interval '1 day') d
    where extract(dow from d) = 0 and (yomit.trial_of(current_setting('yomit.token', true))).role in ('worker', 'leader')
$$;
-- The workers that the one who is asking leads, and is allowed to see this about: 'any', 'shifts', 'hours' or 'wages'.
create or replace function yomit.my_people(p_what text) returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct m.person_id), '{}') from yomit.groups g join yomit.members m on m.group_id = g.id join yomit.people p on p.id = m.person_id and p.active and p.role = 'worker'
    where (g.leader_id = (yomit.who(current_setting('yomit.token', true), 'leader')).id or g.id = yomit.trial_group()) and case p_what when 'any' then true when 'shifts' then g.see_shifts when 'hours' then g.see_hours when 'wages' then g.see_wages else false end
$$;
-- Who, other than the manager and the dev, sees things about the one who is asking. Shown to every worker.
create or replace function yomit.my_viewers() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', l.name, 'hours', g.see_hours, 'wages', g.see_wages) order by l.name), '[]') from yomit.groups g join yomit.members m on m.group_id = g.id join yomit.people l on l.id = g.leader_id
    where m.person_id = yomit.me() and g.see_hours
$$;
create or replace function yomit.week_shown(p_week date) returns boolean language sql stable security definer set search_path = '' as
$$ select (yomit.me() is not null or (yomit.trial_of(current_setting('yomit.token', true))).id is not null) and exists (select from yomit.weeks where start = p_week and state <> 'draft') $$;

-- No "where person = me" on purpose: what comes back is decided by the policies below, and by nothing else.
create or replace function public.yomit_pay(p_token text, p_month date) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare v_role text; a date := date_trunc('month', coalesce(p_month, now() at time zone 'Asia/Jerusalem'))::date; b date;
begin
  perform set_config('yomit.token', coalesce(p_token, ''), true);
  v_role := yomit.my_role();
  if v_role is null then return yomit.no('out', p_token); end if;
  b := (a + interval '1 month')::date;
  return jsonb_build_object('ok', true, 'role', v_role, 'month', a, 'viewers', yomit.my_viewers(),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'shift', x.shift, 'person', x.person_id, 'mine', coalesce(x.person_id = yomit.me(), false), 'name', x.name, 'place', x.place, 'day', x.day, 'min', x.minutes, 'rate', w.rate, 'tip', w.tip) || case when x.added_at is null then '{}'::jsonb else jsonb_build_object('added', true, 'late', x.late, 'undo', x.added_at > now() - interval '1 day') end || case when x.starts is null then '{}'::jsonb else jsonb_build_object('starts', to_char(x.starts, 'HH24:MI'), 'ends', to_char(x.ends, 'HH24:MI')) end order by x.day, x.shift, x.source)
      from yomit.hours x left join yomit.wages w on w.hour_id = x.id where x.day >= a and x.day < b and x.gone_at is null), '[]') || yomit.trial_rows(a, b),
    'tips', coalesce((select jsonb_agg(jsonb_build_object('shift', t.shift, 'day', t.day, 'place', t.place, 'amount', t.amount) order by t.day, t.shift)
      from yomit.tips t where t.day >= a and t.day < b and t.amount > 0), '[]'));
end $$;

-- The same for any dates, for the days of the schedule and for the sums of a week or a month. The policies decide here too.
-- A leader gets only their own here. The group has a screen of its own, with what the manager allowed.
create or replace function public.yomit_span(p_token text, p_from date, p_to date) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare v_role text;
begin
  perform set_config('yomit.token', coalesce(p_token, ''), true);
  v_role := yomit.my_role();
  if v_role is null then return yomit.no('out', p_token); end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then return yomit.err('bad'); end if;
  return jsonb_build_object('ok', true, 'role', v_role, 'from', p_from, 'to', p_to, 'viewers', yomit.my_viewers(),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'shift', x.shift, 'person', x.person_id, 'mine', coalesce(x.person_id = yomit.me(), false), 'name', x.name, 'place', x.place, 'day', x.day, 'min', x.minutes, 'rate', w.rate, 'tip', w.tip) || case when (select yomit.sees_boss()) then jsonb_build_object('source', x.source) else '{}'::jsonb end || case when x.added_at is null then '{}'::jsonb else jsonb_build_object('added', true, 'late', x.late, 'undo', x.added_at > now() - interval '1 day') end || case when x.starts is null then '{}'::jsonb else jsonb_build_object('starts', to_char(x.starts, 'HH24:MI'), 'ends', to_char(x.ends, 'HH24:MI')) end order by x.day, x.shift, x.source)
      from yomit.hours x left join yomit.wages w on w.hour_id = x.id where x.day between p_from and p_to and x.gone_at is null and ((select yomit.sees_boss()) or x.person_id = (select yomit.me()))), '[]') || yomit.trial_rows(p_from, p_to + 1),
    'tips', coalesce((select jsonb_agg(jsonb_build_object('shift', t.shift, 'day', t.day, 'place', t.place, 'amount', t.amount) order by t.day, t.shift)
      from yomit.tips t where t.day between p_from and p_to and t.amount > 0), '[]'));
end $$;

-- The groups of a leader, and in which shifts the workers of these groups are. Here too the policies decide, not this text.
create or replace function public.yomit_team(p_token text, p_week date) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare v_role text; v_week date := yomit.week_of(coalesce(p_week, (now() at time zone 'Asia/Jerusalem')::date));
begin
  perform set_config('yomit.token', coalesce(p_token, ''), true);
  v_role := yomit.my_role();
  if v_role is null then return yomit.no('out', p_token); end if;
  return jsonb_build_object('ok', true, 'role', v_role, 'week', v_week,
    'groups', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'shifts', g.see_shifts, 'hours', g.see_hours, 'wages', g.see_wages,
        'members', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name) from yomit.members m join yomit.people p on p.id = m.person_id where m.group_id = g.id), '[]')) order by g.name, g.id) from yomit.groups g), '[]'),
    'shifts', coalesce((select jsonb_agg(jsonb_build_object('person', k.person_id, 'day', s.day, 'starts', to_char(s.starts, 'HH24:MI'), 'ends', to_char(s.ends, 'HH24:MI'), 'title', s.title) order by s.day, s.starts, s.id)
      from yomit.picks k join yomit.shifts s on s.id = k.shift_id where s.week = v_week and not s.gone and k.gone_at is null and k.person_id in (select m.person_id from yomit.members m)), '[]'));
end $$;

-- All the users, how many of each rank, and the codes of leaders and workers. Only the dev and the manager get an answer, and
-- even that is decided by the policies below: the codes of the dev and of the manager are not in any table that can be read.
create or replace function public.yomit_users(p_token text) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
begin
  perform set_config('yomit.token', coalesce(p_token, ''), true);
  if not yomit.sees_boss() then return yomit.no('manager', p_token); end if;
  return jsonb_build_object('ok', true, 'role', yomit.my_role(),
    'count', (select jsonb_build_object('dev', count(*) filter (where p.role = 'dev'), 'manager', count(*) filter (where p.role = 'manager'), 'leader', count(*) filter (where p.role = 'leader'), 'worker', count(*) filter (where p.role = 'worker'), 'all', count(*)) from yomit.people p where p.active),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'num', p.num, 'tag', yomit.twin(p.id), 'coded', p.coded, 'role', p.role, 'mine', coalesce(p.id = yomit.me(), false),
        'code', (select c.code from yomit.codes c where c.person_id = p.id),
        'phone', (select x.label from yomit.devices x where x.person_id = p.id and x.status = 'ok'),
        'groups', coalesce((select jsonb_agg(jsonb_build_object('name', g.name, 'leader', (select l.name from yomit.people l where l.id = g.leader_id)) order by g.name, g.id) from yomit.groups g
          where g.leader_id = p.id or exists (select from yomit.members m where m.group_id = g.id and m.person_id = p.id)), '[]')) order by p.name, p.id) from yomit.people p where p.active), '[]'));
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
declare v_shifts text[]; v_was jsonb; v_now jsonb; n int; v_before jsonb; v_after jsonb; v_twice jsonb;
begin
  perform set_config('yomit.token', coalesce(p_token, ''), true);
  if not yomit.is_boss() then return yomit.no('manager', p_token); end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_typeof(p_tips) is distinct from 'array' or jsonb_typeof(p_remove) is distinct from 'array'
    or jsonb_array_length(p_rows) > 500 or jsonb_array_length(p_tips) > 500 or jsonb_array_length(p_remove) > 500 then return yomit.err('bad'); end if;
  select array_agg(distinct q.s) into v_shifts from (
    select x ->> 'shift' as s from jsonb_array_elements(p_rows) x union all select x ->> 'shift' from jsonb_array_elements(p_tips) x
    union all select split_part(x, '/', 1) from jsonb_array_elements_text(p_remove) x) q;
  perform pg_advisory_xact_lock(8378); -- a worker may be adding the same date right now
  v_was := yomit.shape(v_shifts);
  v_before := (select coalesce(jsonb_object_agg(q.shift, q.x), '{}') from (select h.shift, jsonb_agg(jsonb_build_array(h.source, h.day, h.minutes, h.person_id) order by h.source) x from yomit.hours h where h.shift = any (v_shifts) and h.gone_at is null group by h.shift) q);
  -- "new" is said by an app that already knows the corrections (version 22). From an older one, what was corrected here is not brought back.
  insert into yomit.hours as o (source, shift, person_id, name, place, day, minutes)
    select x ->> 'source', x ->> 'shift', yomit.really((x ->> 'person')::uuid), coalesce((select p.name from yomit.people p where p.id = yomit.really((x ->> 'person')::uuid) and p.active), yomit.tidy(x ->> 'name', 60)),
      yomit.tidy(x ->> 'place', 60), (x ->> 'day')::date, (x ->> 'min')::int from jsonb_array_elements(p_rows) x
    where x ->> 'new' is not null or not exists (select from yomit.hours h, jsonb_array_elements(h.was) w where h.source = x ->> 'source' and h.gone_at is null
      and (w ->> 'day')::date = (x ->> 'day')::date and (w ->> 'min')::int = (x ->> 'min')::int and yomit.really((w ->> 'person')::uuid) is not distinct from yomit.really((x ->> 'person')::uuid))
    on conflict (source) do update set shift = excluded.shift, person_id = excluded.person_id, name = excluded.name, place = excluded.place, day = excluded.day, minutes = excluded.minutes, gone_at = null, at = now(), starts = case when o.minutes = excluded.minutes then o.starts end, ends = case when o.minutes = excluded.minutes then o.ends end;
  insert into yomit.wages (hour_id, rate) select o.id, (x ->> 'rate')::int from jsonb_array_elements(p_rows) x join yomit.hours o on o.source = x ->> 'source'
    on conflict (hour_id) do update set rate = excluded.rate;
  insert into yomit.tips (shift, day, place, amount)
    select x ->> 'shift', coalesce(case when x ->> 'new' is null then (select h.day from yomit.hours h, jsonb_array_elements(h.was) w where h.shift = x ->> 'shift' and h.gone_at is null and (w ->> 'day')::date = (x ->> 'day')::date and h.day <> (x ->> 'day')::date limit 1) end, (x ->> 'day')::date),
      yomit.tidy(x ->> 'place', 60), (x ->> 'amount')::int from jsonb_array_elements(p_tips) x
    on conflict (shift) do update set day = excluded.day, place = excluded.place, amount = excluded.amount;
  update yomit.hours set gone_at = now() where source in (select jsonb_array_elements_text(p_remove)) and gone_at is null;
  -- One person, one shift on a date. Only for what is new here: what was already written like this before stays as it is, and can be sent again.
  select jsonb_agg(distinct jsonb_build_object('name', h.name, 'day', h.day)) into v_twice from yomit.hours h where h.shift = any (v_shifts) and h.gone_at is null and h.person_id is not null
    and exists (select from yomit.hours o where o.person_id = h.person_id and o.day = h.day and o.id <> h.id and o.gone_at is null)
    and not exists (select from jsonb_array_elements(v_before -> h.shift) b where b ->> 0 = h.source and (b ->> 1)::date = h.day and (b ->> 3)::uuid = h.person_id);
  if v_twice is not null then raise exception 'twice' using errcode = 'YM001'; end if;
  v_now := yomit.shape(v_shifts);
  update yomit.wages w set tip = null from yomit.hours o where o.id = w.hour_id and w.tip is not null and o.shift in (select k.key from jsonb_each(v_now) k where k.value is distinct from v_was -> k.key);
  v_after := (select coalesce(jsonb_object_agg(q.shift, q.x), '{}') from (select h.shift, jsonb_agg(jsonb_build_array(h.source, h.day, h.minutes, h.person_id) order by h.source) x from yomit.hours h where h.shift = any (v_shifts) and h.gone_at is null group by h.shift) q);
  perform yomit.told_hours((select array_agg(s) from unnest(v_shifts) s where v_before -> s is distinct from v_after -> s));
  select count(*) into n from yomit.hours where gone_at is null;
  return jsonb_build_object('ok', true, 'n', n);
exception when sqlstate 'YM001' then return yomit.twice(p_token) || jsonb_build_object('list', v_twice); -- nothing of it was saved
  when foreign_key_violation then return yomit.err('gone');
  when check_violation or not_null_violation or invalid_text_representation or datetime_field_overflow or invalid_datetime_format or numeric_value_out_of_range or cardinality_violation or string_data_right_truncation then return yomit.err('bad');
end $$;

-- What was typed from the list on paper, for the phone of the manager or of the dev, and how these shifts look on the server right now.
create or replace function public.yomit_prepared(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager'); v_shifts text[];
begin
  if v.id is null then return yomit.no('manager', p_token); end if;
  select coalesce(array_agg(s ->> 'id'), '{}') into v_shifts from yomit.prepared x, jsonb_array_elements(x.data -> 'shifts') s;
  return jsonb_build_object('ok', true, 'list', coalesce((select jsonb_agg(x.data || jsonb_build_object('id', x.id) order by x.at) from yomit.prepared x), '[]'),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('source', h.source, 'shift', h.shift, 'person', h.person_id, 'name', h.name, 'place', h.place, 'day', h.day, 'min', h.minutes, 'rate', w.rate)) from yomit.hours h join yomit.wages w on w.hour_id = h.id where h.gone_at is null and h.shift = any (v_shifts)), '[]'),
    'tips', coalesce((select jsonb_agg(jsonb_build_object('shift', t.shift, 'day', t.day, 'place', t.place, 'amount', t.amount)) from yomit.tips t where t.shift = any (v_shifts)), '[]'));
end $$;

-- The manager says how much of the tip each one got. p_parts is {"id of the row": agorot}.
create or replace function public.yomit_tip_split(p_token text, p_shift text, p_parts jsonb) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare v_all int; v_sum bigint;
begin
  perform set_config('yomit.token', coalesce(p_token, ''), true);
  if not yomit.is_boss() then return yomit.no('manager', p_token); end if;
  select amount into v_all from yomit.tips where shift = p_shift for update;
  if v_all is null then return yomit.err('gone'); end if;
  if jsonb_typeof(p_parts) is distinct from 'object' or exists (select from jsonb_each_text(p_parts) k where k.value !~ '^\d{1,8}$') then return yomit.err('bad'); end if;
  if exists (select from jsonb_each_text(p_parts) k where not exists (select from yomit.hours x where x.id::text = k.key and x.shift = p_shift and x.gone_at is null)) then return yomit.err('gone'); end if;
  select coalesce(sum(k.value::bigint), 0) into v_sum from jsonb_each_text(p_parts) k;
  if v_sum > v_all then return yomit.err('toomuch'); end if;
  update yomit.wages w set tip = coalesce((p_parts ->> w.hour_id::text)::int, 0) from yomit.hours x where x.id = w.hour_id and x.shift = p_shift and x.gone_at is null;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- one worker who was written twice, and one shift that was written wrong ----------
-- Everything of p_from moves to p_to: hours with their wages and shares of the tips, choices in the schedule, groups and messages.
-- No row of hours, wages or tips is deleted or changes its numbers. What moved is written in the log, so it can be undone by hand.
create or replace function yomit.join_people(p_by uuid, p_from uuid, p_to uuid) returns int language plpgsql volatile set search_path = '' as $$
declare f yomit.people; t yomit.people; v_hours jsonb; v_picks jsonb; v_group uuid[]; n int;
begin
  select * into f from yomit.people where id = p_from; select * into t from yomit.people where id = p_to;
  select coalesce(jsonb_agg(h.source), '[]'), count(*) filter (where h.gone_at is null) into v_hours, n from yomit.hours h where h.person_id = f.id;
  select coalesce(jsonb_agg(k.id), '[]') into v_picks from yomit.picks k where k.person_id = f.id and k.gone_at is null;
  select array_agg(group_id) into v_group from yomit.members where person_id = f.id;
  update yomit.hours set person_id = t.id, name = t.name where person_id = f.id;
  update yomit.picks k set gone_at = now() where k.person_id = f.id and k.gone_at is null and exists (select from yomit.picks o where o.shift_id = k.shift_id and o.person_id = t.id and o.gone_at is null);
  update yomit.picks set person_id = t.id where person_id = f.id;
  update yomit.reports set person_id = t.id where person_id = f.id;
  update yomit.groups set leader_id = case when t.role in ('worker', 'leader') then t.id end where leader_id = f.id;
  delete from yomit.members where person_id = f.id;
  insert into yomit.members (group_id, person_id) select g, t.id from unnest(v_group) g where t.role = 'worker' on conflict do nothing;
  update yomit.devices set status = 'off' where person_id = f.id;
  update yomit.people set merged_into = t.id where merged_into = f.id;
  update yomit.people set active = false, code_hash = null, code_lock = null, merged_into = t.id where id = f.id;
  delete from yomit.members m using yomit.groups g where g.id = m.group_id and g.leader_id = m.person_id;
  perform yomit.ranks();
  perform yomit.note(p_by, 'person_merge', jsonb_build_object('from', f.id, 'to', t.id, 'name', f.name, 'hours', v_hours, 'picks', v_picks, 'groups', to_jsonb(v_group)));
  return n;
end $$;
-- p_sure: yes, although both are written in the same shift, which usually means that they are two different people.
create or replace function public.yomit_person_merge(p_token text, p_from uuid, p_to uuid, p_sure boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager'); f yomit.people; t yomit.people; n int;
begin
  if v.id is null then return yomit.no('manager', p_token); end if;
  perform pg_advisory_xact_lock(8377);
  lock table yomit.groups in share row exclusive mode;
  select * into f from yomit.people where id = p_from and active for update;
  select * into t from yomit.people where id = p_to and active for update;
  if f.id is null or t.id is null then return yomit.err('gone'); end if;
  if f.id = t.id then return yomit.err('bad'); end if;
  if f.role in ('dev', 'manager') or (t.role = 'dev' and v.role <> 'dev') then return yomit.err('rank'); end if;
  if not coalesce(p_sure, false) and exists (select from yomit.hours a join yomit.hours b on b.shift = a.shift where a.person_id = f.id and b.person_id = t.id and a.gone_at is null and b.gone_at is null) then return yomit.err('both'); end if;
  n := yomit.join_people(v.id, f.id, t.id);
  return jsonb_build_object('ok', true, 'n', n, 'name', t.name);
end $$;
-- Corrects one shift of one worker. Only what is not null changes. The date belongs to the whole shift, so it changes for everyone in it and
-- for its tip. The wage for an hour and the shares of the tip stay as they are.
-- p_rate only fills a wage that is missing, for a worker who added a shift before the manager ever wrote a wage.
drop function if exists public.yomit_hour_fix(text, uuid, int, date, uuid); -- the one from before version 23
create or replace function public.yomit_hour_fix(p_token text, p_hour uuid, p_min int default null, p_day date default null, p_person uuid default null, p_rate int default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager'); h yomit.hours; v_person uuid; v_name text;
begin
  if v.id is null then return yomit.no('manager', p_token); end if;
  perform pg_advisory_xact_lock(8378);
  select * into h from yomit.hours where id = p_hour and gone_at is null for update;
  if h.id is null then return yomit.err('gone'); end if;
  if p_rate not between 1 and 999900 or p_min not between 1 and 1440 or p_day not between '2020-01-01' and '2099-12-31' then return yomit.err('bad'); end if;
  v_person := h.person_id; v_name := h.name;
  if p_person is distinct from h.person_id and p_person is not null then
    select id, name into v_person, v_name from yomit.people where id = p_person and active;
    if v_person is null then return yomit.err('gone'); end if;
    if exists (select from yomit.hours o where o.shift = h.shift and o.id <> h.id and o.person_id = v_person and o.gone_at is null) then return yomit.err('inside'); end if;
  end if;
  if exists (select from yomit.hours x join yomit.hours o on o.shift <> x.shift and o.gone_at is null and o.day = coalesce(p_day, x.day) and o.person_id = case when x.id = h.id then v_person else x.person_id end
    where x.shift = h.shift and x.gone_at is null and (x.day <> coalesce(p_day, x.day) or (x.id = h.id and x.person_id is distinct from v_person))) then return yomit.twice(p_token); end if;
  if p_rate is not null then update yomit.wages set rate = p_rate where hour_id = h.id and rate = 0; if h.added_at is not null then update yomit.hours set at = now() where id = h.id; end if; end if;
  update yomit.hours x set was = coalesce(x.was, '[]') || jsonb_build_object('day', x.day, 'min', x.minutes, 'person', x.person_id), day = coalesce(p_day, x.day), at = now(),
      starts = case when x.id = h.id and p_min <> x.minutes then null else x.starts end, ends = case when x.id = h.id and p_min <> x.minutes then null else x.ends end,
      minutes = case when x.id = h.id then coalesce(p_min, x.minutes) else x.minutes end, person_id = case when x.id = h.id then v_person else x.person_id end, name = case when x.id = h.id then v_name else x.name end
    where x.shift = h.shift and x.gone_at is null and (x.day <> coalesce(p_day, x.day) or (x.id = h.id and (x.minutes <> coalesce(p_min, x.minutes) or x.person_id is distinct from v_person)));
  if p_day is not null then update yomit.tips set day = p_day where shift = h.shift and day <> p_day; end if;
  perform yomit.note(v.id, 'hour_fix', jsonb_build_object('source', h.source, 'was', jsonb_build_object('day', h.day, 'min', h.minutes, 'person', h.person_id), 'now', jsonb_build_object('day', coalesce(p_day, h.day), 'min', coalesce(p_min, h.minutes), 'person', v_person)));
  return jsonb_build_object('ok', true);
end $$;
-- For the phone where the hours are written: what was corrected, joined and renamed here, so it is the same there.
create or replace function public.yomit_fixes(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager');
begin
  if v.id is null then return yomit.no('manager', p_token); end if;
  return jsonb_build_object('ok', true,
    'merged', coalesce((select jsonb_object_agg(p.id, p.merged_into) from yomit.people p where p.merged_into is not null), '{}'),
    'names', coalesce((select jsonb_object_agg(q.id, q.l) from (select p.id, jsonb_agg(distinct o.old) l from yomit.people p join (
        select yomit.really((l.detail ->> 'person')::uuid) id, l.detail ->> 'was' old from yomit.log l where l.action = 'person_name' and l.detail ? 'was'
        union all select m.merged_into, m.name from yomit.people m where m.merged_into is not null) o on o.id = p.id where p.active group by p.id) q), '{}'),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('source', h.source, 'shift', h.shift, 'person', h.person_id, 'name', h.name, 'place', h.place, 'day', h.day, 'min', h.minutes, 'rate', w.rate, 'was', h.was)) from yomit.hours h join yomit.wages w on w.hour_id = h.id where h.was is not null and h.gone_at is null), '[]'));
end $$;

-- ---------- a shift that the worker writes ----------
-- A worker or a leader adds a shift of their own, of today or of the last 90 days. There is no way to say whose shift it is: it is always the one of the
-- phone that is asking. There is no way to say a wage either: it is the last one that the manager wrote for this person, and 0 if there is none yet.
-- p_id is made by the phone, so an answer that got lost does not write it twice. With hours from and to, the length is counted here.
create or replace function public.yomit_shift_add(p_token text, p_id uuid, p_day date, p_place uuid default null, p_min int default null, p_starts time default null, p_ends time default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token); v_today date := yomit.now_here()::date; v_min int := p_min; v_place text := ''; v_source text; v_hour uuid; o yomit.hours;
begin
  if v.id is null then return yomit.no('out', p_token); end if;
  if v.role not in ('worker', 'leader') then return yomit.err('rank'); end if;
  if p_id is null or p_day is null or (p_starts is null) <> (p_ends is null) then return yomit.err('bad'); end if;
  if p_starts is not null then v_min := (extract(epoch from p_ends - p_starts)::int / 60 + 1440) % 1440; end if;
  if v_min is null or v_min not between 1 and 1440 then return yomit.err('bad'); end if;
  if p_day not between v_today - 90 and v_today then return yomit.err('day'); end if;
  if p_place is not null then
    select name into v_place from yomit.places where id = p_place and not gone;
    if v_place is null then return yomit.err('gone'); end if;
  end if;
  v_source := 'w' || replace(p_id::text, '-', '') || '/r' || replace(p_id::text, '-', '');
  perform pg_advisory_xact_lock(8378);
  select * into o from yomit.hours where source = v_source;
  if o.id is not null then return case when o.person_id = v.id and o.gone_at is null then jsonb_build_object('ok', true) else yomit.err('bad') end; end if;
  if exists (select from yomit.hours where person_id = v.id and day = p_day and gone_at is null) then return yomit.twice(p_token); end if;
  if (select count(*) from yomit.hours where person_id = v.id and added_at > now() - interval '1 hour') >= 20 then return yomit.err('toofast'); end if;
  insert into yomit.hours (source, shift, person_id, name, place, day, minutes, starts, ends, added_at, late)
    values (v_source, split_part(v_source, '/', 1), v.id, v.name, left(v_place, 60), p_day, v_min, p_starts, p_ends, now(), p_day < v_today) returning id into v_hour;
  insert into yomit.wages (hour_id, rate) values (v_hour, coalesce((select w.rate from yomit.hours h join yomit.wages w on w.hour_id = h.id
    where h.person_id = v.id and h.gone_at is null and w.rate > 0 and h.id <> v_hour order by h.day desc, h.at desc limit 1), 0));
  perform yomit.note(v.id, 'add', jsonb_build_object('day', p_day, 'min', v_min, 'place', v_place, 'late', p_day < v_today));
  return jsonb_build_object('ok', true);
end $$;
-- Taking back a shift that a worker added. The manager and the dev always can, and the worker only their own and only in the first day. The row stays, marked as gone.
create or replace function public.yomit_shift_cancel(p_token text, p_hour uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token); h yomit.hours;
begin
  if v.id is null then return yomit.no('out', p_token); end if;
  perform pg_advisory_xact_lock(8378);
  select * into h from yomit.hours where id = p_hour and added_at is not null and gone_at is null and (person_id = v.id or v.role in ('dev', 'manager')) for update;
  if h.id is null then return yomit.err('gone'); end if;
  if v.role not in ('dev', 'manager') and h.added_at < now() - interval '1 day' then return yomit.err('closed'); end if;
  if exists (select from yomit.tips where shift = h.shift and amount > 0) then return yomit.err('tipped'); end if;
  update yomit.hours set gone_at = now(), at = now() where id = h.id;
  perform yomit.note(v.id, 'add_cancel', jsonb_build_object('person', h.person_id, 'day', h.day, 'min', h.minutes, 'place', h.place));
  return jsonb_build_object('ok', true);
end $$;
-- What a worker needs for the form: only the names of the places, without the notes about them.
create or replace function public.yomit_add_places(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if (yomit.who(p_token)).id is null and (yomit.trial_of(p_token)).id is null then return yomit.no('out', p_token); end if;
  return jsonb_build_object('ok', true, 'list', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name) from yomit.places p where not p.gone), '[]'));
end $$;
-- What the workers added, for the manager and the dev: for the list on the screen, and for the phone where the hours are written.
create or replace function public.yomit_added(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager');
begin
  if v.id is null then return yomit.no('manager', p_token); end if;
  return jsonb_build_object('ok', true, 'rows', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'source', h.source, 'shift', h.shift, 'person', h.person_id, 'name', h.name, 'place', h.place, 'day', h.day, 'min', h.minutes, 'rate', w.rate,
      'starts', to_char(h.starts, 'HH24:MI'), 'ends', to_char(h.ends, 'HH24:MI'), 'late', h.late, 'gone', h.gone_at is not null, 'at', h.added_at) order by h.added_at desc)
    from yomit.hours h join yomit.wages w on w.hour_id = h.id where h.added_at > now() - interval '400 days'), '[]'));
end $$;

-- A small sign of life, so the free project is not put to sleep. It shows nothing and changes one time stamp.
create or replace function public.yomit_ping() returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  insert into yomit.alive as a (id) values (1) on conflict (id) do update set at = now() where a.at < now() - interval '1 minute';
  return jsonb_build_object('ok', true);
end $$;

-- ---------- notices to the phone ----------
-- Nothing here can stop what a person is doing: if a notice fails, the shift is saved all the same.
-- The function of the server only empties the queue below, so whoever calls it from outside gets nothing and changes nothing.
-- The check "Verify JWT" of yomit-push stays on, so the database shows a pass when it calls. The pass is kept only here, and never in a file.
create table if not exists yomit.push_door (id int primary key check (id = 1), pass text not null, at timestamptz not null default now());
alter table yomit.push_door enable row level security;
revoke all on table yomit.push_door from public, anon, authenticated;
create or replace function yomit.push_call(p_body jsonb) returns void language plpgsql volatile set search_path = '' as $$
declare v_pass text := (select pass from yomit.push_door where id = 1);
begin
  if v_pass is not null and exists (select from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'net' and p.proname = 'http_post') then
    execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 20000)' using 'https://feadbiuajeifwhdapeom.supabase.co/functions/v1/yomit-push', p_body,
      jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_pass);
  end if;
exception when others then null;
end $$;
-- Run only here, in the SQL Editor. It takes only the weak key "anon" of this project. The strong one, "service_role", is refused and not kept.
create or replace function yomit.push_pass(p_key text) returns text language plpgsql volatile set search_path = '' as $$
declare v text := regexp_replace(coalesce(p_key, ''), '\s', '', 'g'); v_part text; v_in jsonb;
begin
  if v !~ '^eyJ[A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+$' then return 'זה לא המפתח הנכון. שום דבר לא נשמר.'; end if;
  v_part := translate(split_part(v, '.', 2), '-_', '+/');
  v_in := convert_from(decode(v_part || repeat('=', (4 - length(v_part) % 4) % 4), 'base64'), 'UTF8')::jsonb;
  if v_in ->> 'role' is distinct from 'anon' or v_in ->> 'ref' is distinct from 'feadbiuajeifwhdapeom' then return 'זה מפתח אחר, לא anon של יומית. שום דבר לא נשמר.'; end if;
  insert into yomit.push_door (id, pass) values (1, v) on conflict (id) do update set pass = excluded.pass, at = now();
  perform yomit.push_call('{}');
  return 'נשמר. השרת יכול לשלוח התראות.';
exception when others then return 'זה לא המפתח הנכון. שום דבר לא נשמר.';
end $$;
revoke all on function yomit.push_call(jsonb), yomit.push_pass(text) from public, anon, authenticated;
create or replace function yomit.tell(p_role text, p_title text, p_body text, p_device uuid default null) returns void language plpgsql volatile set search_path = '' as $$
begin
  insert into yomit.pushes (to_role, to_device, title, body) values (p_role, p_device, left(p_title, 80), left(p_body, 180));
  perform yomit.push_call('{}');
exception when others then null;
end $$;
create or replace function yomit.shift_text(p_day date, p_starts time, p_ends time, p_title text) returns text language sql immutable set search_path = '' as
$$ select 'יום ' || (array['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'])[extract(dow from p_day)::int + 1] || ' ' || to_char(p_day, 'FMDD.FMMM') || ', ' || to_char(p_starts, 'HH24:MI') || '-' || to_char(p_ends, 'HH24:MI') || case when p_title <> '' then ', ' || p_title else '' end $$;
create or replace function yomit.hours_text(p_min int) returns text language sql immutable set search_path = '' as $$ select p_min / 60 || ':' || lpad((p_min % 60)::text, 2, '0') $$;
-- Everything that is written in the log about a shift goes to the manager, if someone else did it: who and what, and never money.
-- The made-up workers of "check that the wages are hidden" are not told.
create or replace function yomit.log_tell() returns trigger language plpgsql volatile set search_path = '' as $$
declare v_who text; s yomit.shifts; v_name text; v_text text; d jsonb := new.detail;
begin
  if new.action not in ('pick', 'unpick', 'shift', 'shift_remove', 'hour_fix', 'hours', 'week_copy', 'restore', 'add', 'add_cancel') or new.person_id is null then return null; end if;
  select name into v_who from yomit.people where id = new.person_id and role <> 'manager';
  if v_who is null or v_who like 'בדיקה %' then return null; end if;
  if d ? 'shift' then
    select * into s from yomit.shifts where id = (d ->> 'shift')::uuid;
    if s.id is null or s.title = 'בדיקה' then return null; end if;
    v_text := yomit.shift_text(s.day, s.starts, s.ends, s.title);
  end if;
  if new.action in ('pick', 'unpick') then
    select name into v_name from yomit.people where id = (d ->> 'person')::uuid;
    v_text := case when (d ->> 'person')::uuid = new.person_id then case new.action when 'pick' then 'בחירת משמרת: ' else 'ביטול משמרת: ' end
      else case new.action when 'pick' then 'שיבוץ של ' else 'הסרה של ' end || v_name || ': ' end || v_text;
  elsif new.action = 'shift' then
    v_text := case when (d ->> 'new')::boolean then 'משמרת חדשה: ' || v_text else 'שינוי משמרת: ' || v_text || case when d ->> 'was' <> v_text then ' (היה: ' || (d ->> 'was') || ')' else '' end end;
  elsif new.action = 'shift_remove' then v_text := 'מחיקת משמרת: ' || v_text;
  elsif new.action = 'hour_fix' then
    select name into v_name from yomit.people where id = (d -> 'now' ->> 'person')::uuid;
    v_text := 'תיקון שעות של ' || coalesce(v_name, 'עובד בלי שם') || ', ' || to_char((d -> 'now' ->> 'day')::date, 'FMDD.FMMM') || ': ' || yomit.hours_text((d -> 'now' ->> 'min')::int) || ' שעות (היה: ' || to_char((d -> 'was' ->> 'day')::date, 'FMDD.FMMM') || ', ' || yomit.hours_text((d -> 'was' ->> 'min')::int) || ')';
  elsif new.action = 'hours' then v_text := 'עדכון שעות: ' || (d ->> 'text');
  elsif new.action in ('add', 'add_cancel') then
    v_text := case new.action when 'add' then case when (d ->> 'late')::boolean then 'משמרת נוספה מאוחר: ' else 'משמרת נוספה: ' end else 'ביטול משמרת שנוספה: ' end
      || to_char((d ->> 'day')::date, 'FMDD.FMMM') || ', ' || yomit.hours_text((d ->> 'min')::int) || ' שעות' || case when d ->> 'place' <> '' then ', ' || (d ->> 'place') else '' end;
  elsif new.action = 'week_copy' then v_text := 'העתקת משמרות לשבוע של ' || to_char((d ->> 'to')::date, 'FMDD.FMMM');
  else v_text := 'הסידור הוחזר לעותק ישן';
  end if;
  perform yomit.tell('manager', v_who, v_text);
  return null;
exception when others then return null;
end $$;
create or replace trigger log_tell after insert on yomit.log for each row execute function yomit.log_tell();
-- The hours are saved without special rights, so this small part writes for them who did it. It works only for the dev: the manager knows.
create or replace function yomit.told_hours(p_shifts text[]) returns void language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(current_setting('yomit.token', true), 'dev'); v_text text;
begin
  if v.id is null or not exists (select from unnest(p_shifts) x where x not like 'test%') then return; end if;
  select string_agg(q.t, '; ') into v_text from (select to_char(h.day, 'FMDD.FMMM') || ' ' || string_agg(coalesce(nullif(h.name, ''), 'בלי שם') || ' ' || yomit.hours_text(h.minutes), ', ' order by h.name) t
    from yomit.hours h where h.shift = any (p_shifts) and h.gone_at is null group by h.shift, h.day order by h.day limit 4) q;
  perform yomit.note(v.id, 'hours', jsonb_build_object('text', coalesce(v_text, 'משמרת נמחקה'), 'shifts', to_jsonb(p_shifts)));
end $$;
-- Switching the notices on and off on this phone, only for the dev and the manager. What each one gets is decided by the rank, not by the phone.
create or replace function public.yomit_push(p_token text, p_do text default null, p_sub jsonb default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'manager'); v_device uuid;
begin
  if v.id is null then return yomit.no('manager', p_token); end if;
  select id into v_device from yomit.devices where token_hash = yomit.mark(p_token) and status = 'ok';
  if p_do = 'on' then
    -- Only the real services of the phones, so the server can not be sent to any other address.
    if coalesce(p_sub ->> 'endpoint', '') !~ '^https://(fcm\.googleapis\.com|[a-z0-9-]+\.google\.com|[a-z0-9.-]+\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)/[^\s]+$' or length(p_sub ->> 'endpoint') > 1000
      or coalesce(p_sub ->> 'p256dh', '') !~ '^[A-Za-z0-9_-]{87}$' or coalesce(p_sub ->> 'auth', '') !~ '^[A-Za-z0-9_-]{22}$' then return yomit.err('bad'); end if;
    delete from yomit.push_subs where endpoint = p_sub ->> 'endpoint' and device_id <> v_device;
    insert into yomit.push_subs (device_id, endpoint, p256dh, auth) values (v_device, p_sub ->> 'endpoint', p_sub ->> 'p256dh', p_sub ->> 'auth')
      on conflict (device_id) do update set endpoint = excluded.endpoint, p256dh = excluded.p256dh, auth = excluded.auth, at = now();
  elsif p_do = 'off' then delete from yomit.push_subs where device_id = v_device;
  elsif p_do = 'test' then
    if not exists (select from yomit.push_subs where device_id = v_device) then return yomit.err('gone'); end if;
    if (select count(*) from yomit.pushes where to_device = v_device and at > now() - interval '10 minutes') >= 5 then return yomit.err('much'); end if;
    perform yomit.tell(null, 'יומית', 'ההתראות עובדות בטלפון הזה.', v_device);
  elsif p_do is not null then return yomit.err('bad');
  end if;
  return jsonb_build_object('ok', true, 'key', (select public from yomit.push_key where id = 1), 'on', exists (select from yomit.push_subs where device_id = v_device));
end $$;
-- An error that the app noticed by itself. The answer never says more than "ok".
create or replace function public.yomit_crash(p_token text, p_text text, p_app int default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v yomit.people := yomit.owner_of(p_token); tr yomit.trial; v_text text := yomit.tidy(p_text, 300); v_app int := case when p_app between 1 and 999 then p_app end;
begin
  if v.id is null then tr := yomit.tester(p_token); end if;
  if v.id is null and tr.id is null then return yomit.no('out', p_token); end if;
  if v_text = '' then return yomit.err('bad'); end if;
  perform pg_advisory_xact_lock(8378);
  update yomit.crashes set n = n + 1, last = now() where id = (select id from yomit.crashes where person_id is not distinct from v.id and body = v_text and app is not distinct from v_app and at > now() - interval '1 day' order by id desc limit 1);
  if found then return jsonb_build_object('ok', true); end if;
  if (select count(*) from yomit.crashes where at > now() - interval '1 hour') >= 20 then return yomit.err('much'); end if;
  insert into yomit.crashes (person_id, app, body) values (v.id, v_app, v_text);
  perform yomit.tell('dev', case when v.id is null then 'בדיקה: ' else '' end || 'שגיאה באפליקציה', coalesce(v.name, 'משתמש הבדיקה') || coalesce(', גרסה ' || v_app, '') || ': ' || v_text);
  return jsonb_build_object('ok', true);
end $$;
create or replace function public.yomit_crashes(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v yomit.people := yomit.who(p_token, 'dev');
begin
  if v.id is null then return yomit.no('dev', p_token); end if;
  return jsonb_build_object('ok', true, 'list', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(q.name, 'משתמש הבדיקה'), 'trial', q.person_id is null, 'app', q.app, 'text', q.body, 'n', q.n, 'at', to_char(q.last at time zone 'Asia/Jerusalem', 'YYYY-MM-DD"T"HH24:MI')) order by q.last desc)
    from (select c.*, p.name from yomit.crashes c left join yomit.people p on p.id = c.person_id order by c.last desc limit 50) q), '[]'));
end $$;
-- These are only for the function of the server, which enters as the owner of the database.
create or replace function yomit.push_key_make(p_public text, p_private jsonb) returns void language sql volatile set search_path = '' as $$ insert into yomit.push_key (id, public, private) values (1, p_public, p_private) on conflict do nothing $$;
create or replace function yomit.push_take() returns jsonb language plpgsql volatile set search_path = '' as $$
declare v jsonb;
begin
  with t as (update yomit.pushes set taken_at = now() where id in (select id from yomit.pushes where taken_at is null order by id limit 50 for update skip locked) returning *)
  select jsonb_agg(jsonb_build_object('title', t.title, 'body', t.body, 'id', t.id, 'to', (select coalesce(jsonb_agg(jsonb_build_object('device', s.device_id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]')
      from yomit.push_subs s join yomit.devices d on d.id = s.device_id and d.status = 'ok' join yomit.people p on p.id = d.person_id and p.active where p.role = t.to_role or (d.id = t.to_device and p.role in ('dev', 'manager')))) order by t.id)
    into v from t where t.at > now() - interval '12 hours';
  return jsonb_build_object('key', (select jsonb_build_object('public', public, 'private', private) from yomit.push_key where id = 1), 'jobs', coalesce(v, '[]'));
end $$;
create or replace function yomit.push_gone(p_device uuid, p_endpoint text) returns void language sql volatile set search_path = '' as $$ delete from yomit.push_subs where device_id = p_device and endpoint = p_endpoint $$;
-- Two times in a row, so one short break of the internet is not a notice.
create or replace function yomit.site_seen(p_ok boolean) returns void language plpgsql volatile set search_path = '' as $$
declare s yomit.site;
begin
  select * into s from yomit.site where id = 1 for update;
  if p_ok then
    update yomit.site set fails = 0, down = false, at = now() where id = 1;
    if s.down then perform yomit.tell('dev', 'האתר חזר', 'יומית שוב נפתחת.'); end if;
  elsif s.at < now() - interval '1 minute' or s.fails = 0 then
    update yomit.site set fails = s.fails + 1, down = s.down or s.fails >= 1, at = now() where id = 1;
    if s.fails >= 1 and not s.down then perform yomit.tell('dev', 'האתר לא נפתח', 'יומית לא ענתה בשתי בדיקות. המידע בשרת לא נפגע.'); end if;
  end if;
end $$;

-- ---------- the talk about a message ----------
-- Who is asking, about this message: 'dev', 'sender', or nothing. The manager is the sender only of what the manager wrote.
create or replace function yomit.chat_side(p_token text, p_report uuid) returns text language plpgsql stable set search_path = '' as $$
declare v yomit.people := yomit.owner_of(p_token);
begin
  if v.id is null then return case when (yomit.tester(p_token)).id is not null and exists (select from yomit.trial_reports where id = p_report) then 'sender' end; end if;
  if v.role = 'dev' then return case when exists (select from yomit.trial_reports where id = p_report) or exists (select from yomit.reports where id = p_report and person_id <> v.id) then 'dev' end; end if;
  return case when exists (select from yomit.reports where id = p_report and person_id = v.id) then 'sender' end;
end $$;
-- How many answers wait for the one who is asking.
create or replace function yomit.chats_wait(p_token text) returns int language plpgsql stable set search_path = '' as $$
declare v yomit.people := yomit.owner_of(p_token);
begin
  if v.role = 'dev' then return (select count(*) from yomit.chats where not by_dev and seen_at is null); end if;
  if v.id is not null then return (select count(*) from yomit.chats c join yomit.reports r on r.id = c.report_id where c.by_dev and c.seen_at is null and r.person_id = v.id); end if;
  if (yomit.tester(p_token)).id is not null then return (select count(*) from yomit.chats where trial_id is not null and by_dev and seen_at is null); end if;
  return 0;
end $$;
create or replace function public.yomit_chat(p_token text, p_report uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_side text := yomit.chat_side(p_token, p_report);
begin
  if v_side is null then return yomit.no('private', p_token); end if;
  update yomit.chats set seen_at = now() where coalesce(report_id, trial_id) = p_report and by_dev <> (v_side = 'dev') and seen_at is null;
  return jsonb_build_object('ok', true, 'list', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'mine', c.by_dev = (v_side = 'dev'), 'text', c.body, 'at', to_char(c.at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD"T"HH24:MI'), 'seen', c.seen_at is not null) order by c.at, c.id)
    from (select * from yomit.chats x where coalesce(x.report_id, x.trial_id) = p_report order by x.at desc limit 300) c), '[]'));
end $$;
create or replace function public.yomit_chat_add(p_token text, p_id uuid, p_report uuid, p_text text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_side text := yomit.chat_side(p_token, p_report); v_dev boolean := v_side = 'dev'; v_test boolean; v_name text; v_text text := btrim(regexp_replace(left(coalesce(p_text, ''), 1000), '[\x01-\x09\x0b-\x1f\x7f]', ' ', 'g'), E' \n');
begin
  if v_side is null then return yomit.no('private', p_token); end if;
  if p_id is null or v_text = '' then return yomit.err('bad'); end if;
  if exists (select from yomit.chats where id = p_id) then return case when exists (select from yomit.chats where id = p_id and coalesce(report_id, trial_id) = p_report and by_dev = v_dev) then jsonb_build_object('ok', true) else yomit.err('bad') end; end if;
  if (select count(*) from yomit.chats where coalesce(report_id, trial_id) = p_report and by_dev = v_dev and at > now() - interval '1 hour') >= 30 then return yomit.err('much'); end if;
  v_test := exists (select from yomit.trial_reports where id = p_report);
  insert into yomit.chats (id, report_id, trial_id, by_dev, body) values (p_id, case when not v_test then p_report end, case when v_test then p_report end, v_dev, v_text);
  if not v_dev then
    select p.name into v_name from yomit.reports r join yomit.people p on p.id = r.person_id where r.id = p_report;
    perform yomit.tell('dev', case when v_test then 'בדיקה: תשובה בצ''אט' else 'תשובה מ' || v_name end, v_text);
  end if;
  return jsonb_build_object('ok', true);
exception when unique_violation then return yomit.err('bad');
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

-- ---------- who may see and change what (Row Level Security) ----------
-- "me" is the person of the phone that is asking. "is_boss" is the manager or the dev. "my_people" is the group of a leader.
grant usage on schema yomit to anon; -- the name only. Every table stays closed, except what is written here, and all of it has policies.
grant execute on function yomit.me(), yomit.my_role(), yomit.is_boss(), yomit.my_people(text), yomit.my_viewers(), yomit.week_shown(date), yomit.week_of(date), yomit.err(text), yomit.no(text, text), yomit.sees_boss(), yomit.trial_group(), yomit.trial_rows(date, date), yomit.stopped(), yomit.tidy(text, int), yomit.shape(text[]), yomit.twin(uuid), yomit.really(uuid), yomit.told_hours(text[]), yomit.twice(text) to anon;
grant select, insert, update on yomit.hours, yomit.wages, yomit.tips to anon; -- there is no delete for anyone
grant select (id, name, role, active, num, coded) on yomit.people to anon; -- never the mark of a code
grant select (id, name, leader_id, see_shifts, see_hours, see_wages) on yomit.groups to anon;
grant select on yomit.members to anon;
grant select (shift_id, person_id, gone_at) on yomit.picks to anon;
grant select on yomit.shifts to anon;
grant select on yomit.codes to anon;
grant select (person_id, label, status) on yomit.devices to anon; -- never the mark of a phone

drop policy if exists hours_see on yomit.hours;
create policy hours_see on yomit.hours for select to anon using ((select yomit.sees_boss()) or (gone_at is null and (person_id = (select yomit.me()) or person_id = any ((select yomit.my_people('hours'))::uuid[]))));
drop policy if exists hours_add on yomit.hours;
create policy hours_add on yomit.hours for insert to anon with check ((select yomit.is_boss()));
drop policy if exists hours_change on yomit.hours;
create policy hours_change on yomit.hours for update to anon using ((select yomit.is_boss())) with check ((select yomit.is_boss()));

drop policy if exists wages_see on yomit.wages;
create policy wages_see on yomit.wages for select to anon using ((select yomit.sees_boss()) or exists (select from yomit.hours h where h.id = hour_id and h.gone_at is null
  and (h.person_id = (select yomit.me()) or h.person_id = any ((select yomit.my_people('wages'))::uuid[]))));
drop policy if exists wages_add on yomit.wages;
create policy wages_add on yomit.wages for insert to anon with check ((select yomit.is_boss()));
drop policy if exists wages_change on yomit.wages;
create policy wages_change on yomit.wages for update to anon using ((select yomit.is_boss())) with check ((select yomit.is_boss()));

drop policy if exists tips_see on yomit.tips;
create policy tips_see on yomit.tips for select to anon using ((select yomit.sees_boss()));
drop policy if exists tips_add on yomit.tips;
create policy tips_add on yomit.tips for insert to anon with check ((select yomit.is_boss()));
drop policy if exists tips_change on yomit.tips;
create policy tips_change on yomit.tips for update to anon using ((select yomit.is_boss())) with check ((select yomit.is_boss()));

drop policy if exists codes_see on yomit.codes;
create policy codes_see on yomit.codes for select to anon using ((select yomit.sees_boss()) and exists (select from yomit.people p where p.id = person_id and p.active and p.role in ('worker', 'leader')));
drop policy if exists devices_see on yomit.devices;
create policy devices_see on yomit.devices for select to anon using ((select yomit.sees_boss()) and ((select yomit.my_role()) = 'dev' or not exists (select from yomit.people p where p.id = person_id and p.role = 'dev')));
drop policy if exists people_see on yomit.people;
create policy people_see on yomit.people for select to anon using ((select yomit.sees_boss()) or id = (select yomit.me()) or id = any ((select yomit.my_people('any'))::uuid[]));
drop policy if exists groups_see on yomit.groups;
create policy groups_see on yomit.groups for select to anon using ((select yomit.sees_boss()) or leader_id = (select yomit.me()) or id = (select yomit.trial_group()));
drop policy if exists members_see on yomit.members;
create policy members_see on yomit.members for select to anon using ((select yomit.sees_boss()) or group_id in (select g.id from yomit.groups g));
drop policy if exists picks_see on yomit.picks;
create policy picks_see on yomit.picks for select to anon using ((select yomit.sees_boss()) or person_id = (select yomit.me()) or person_id = any ((select yomit.my_people('shifts'))::uuid[]));
drop policy if exists shifts_see on yomit.shifts;
create policy shifts_see on yomit.shifts for select to anon using ((select yomit.sees_boss()) or (not gone and yomit.week_shown(week)));

-- ---------- the timer of the backup ----------
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('yomit-backup', '7 * * * *', 'select yomit.backup()');
exception when others then raise notice 'no timer: %', sqlerrm;
end $$;

-- ---------- the timer of the site, and sending the notices ----------
do $$
begin
  create extension if not exists pg_net with schema extensions;
  perform cron.schedule('yomit-site', '*/5 * * * *', 'select yomit.push_call(''{"site": true}'')');
exception when others then raise notice 'no notices: %', sqlerrm;
end $$;
-- ---------- the codes of the dev and of the manager ----------
-- These can be run only here, in the SQL Editor. They work also while the app is stopped, and never delete anything.
create or replace function yomit.free_top(p_role text) returns text language plpgsql volatile set search_path = '' as $$
declare p yomit.people; n int;
begin
  select * into p from yomit.people where role = p_role and active for update;
  if p.id is null then return 'אין משתמש כזה.'; end if;
  update yomit.devices set status = 'off' where person_id = p.id and status <> 'off';
  get diagnostics n = row_count;
  delete from yomit.tries where true; -- too many wrong codes also lock out, for a quarter of an hour
  insert into yomit.log (person_id, action, detail) values (p.id, 'free', jsonb_build_object('devices', n));
  return case when n > 0 then 'המכשיר שוחרר.' else 'לא היה מכשיר מחובר.' end || ' אפשר להיכנס עכשיו ממכשיר אחר, עם אותו קוד. שום דבר לא נמחק.';
end $$;
create or replace function yomit.free_dev() returns text language sql volatile set search_path = '' as $$ select yomit.free_top('dev') $$;
create or replace function yomit.free_manager() returns text language sql volatile set search_path = '' as $$ select yomit.free_top('manager') $$;
create or replace function yomit.app_on() returns text language plpgsql volatile set search_path = '' as $$
begin
  update yomit.power set stopped = false, back = null, at = now() where true;
  update yomit.devices set back = null where back is not null;
  return 'האפליקציה פתוחה לכולם.';
end $$;
create or replace function yomit.top_code(p_role text, p_name text) returns text language plpgsql volatile set search_path = '' as $$
declare v_code text := yomit.new_code(p_role); v_id uuid;
begin
  select id into v_id from yomit.people where role = p_role and active;
  if v_id is null then
    insert into yomit.people (name, role) values (case when exists (select from yomit.people where active and yomit.plain(name) = yomit.plain(p_name)) then p_name || ' ' || yomit.random_text(4, '0123456789') else p_name end, p_role) returning id into v_id;
  end if;
  update yomit.people set code_lock = yomit.seal(yomit.mark(v_code)), code_hash = null where id = v_id;
  update yomit.devices set status = 'off' where person_id = v_id;
  return substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4) || '-' || substr(v_code, 9, 4);
end $$;
create or replace function yomit.new_dev_code() returns text language sql volatile set search_path = '' as $$ select yomit.top_code('dev', 'מתכנת') $$;
create or replace function yomit.new_manager_code() returns text language sql volatile set search_path = '' as $$ select yomit.top_code('manager', 'מנהל') $$;
drop function if exists yomit.finish();
create function yomit.finish() returns table ("קוד מתכנת" text, "קוד מנהל" text, "גיבוי אוטומטי" text, "מכשירים כפולים שנותקו" text) language plpgsql volatile set search_path = '' as $$
declare v_timer boolean := false; v_dev text := 'כבר הותקן קודם, הקוד לא השתנה'; v_manager text := v_dev;
begin
  if to_regclass('cron.job') is not null then execute 'select exists (select from cron.job where jobname = ''yomit-backup'')' into v_timer; end if;
  if not exists (select from yomit.people where role = 'dev' and active) then v_dev := yomit.new_dev_code(); end if;
  if not exists (select from yomit.people where role = 'manager' and active) then v_manager := yomit.new_manager_code(); end if;
  perform yomit.backup();
  return query select v_dev, v_manager, case when v_timer then 'פועל' else 'פועל רק כשפותחים את האפליקציה' end,
    coalesce((select string_agg(p.name || ' (' || coalesce(l.detail ->> 'label', '') || ')', ', ') from yomit.log l join yomit.people p on p.id = l.person_id where l.action = 'one_device' and l.at > now() - interval '1 minute'), 'לא היו');
end $$;
revoke all on function yomit.top_code(text, text), yomit.new_dev_code(), yomit.new_manager_code(), yomit.free_top(text), yomit.free_dev(), yomit.free_manager(), yomit.app_on(), yomit.allow(text, int), yomit.finish() from public, anon, authenticated;
notify pgrst, 'reload schema';

select * from yomit.finish();
