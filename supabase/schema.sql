-- Oscars Pool schema. Paste into the Supabase SQL editor, then run seed.sql.
-- Safe to re-run. Every table is prefixed oscars_ so it can share a Supabase
-- project with other apps.
--
-- Security model: the browser only ever READS a few public tables (ballot,
-- winners, settings, chat) with the anon key, for realtime. Players, PINs,
-- picks and rivals have no anon policies at all: every read and write of
-- them goes through SvelteKit server code using the service-role key, which
-- is what keeps picks hidden until ballots lock.

create table if not exists oscars_players (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_key text not null unique,          -- lower(trim(name)), for case-insensitive sign-in
  pin_hash text not null,
  is_admin boolean not null default false,
  ballot_complete_at timestamptz,         -- set the first time every category has a 1st and 2nd pick
  created_at timestamptz not null default now()
);

create table if not exists oscars_sections (
  id integer primary key,
  title text not null,
  description text,
  display_order integer not null default 0
);

create table if not exists oscars_categories (
  id serial primary key,
  section_id integer not null references oscars_sections(id) on delete cascade,
  name text not null,
  description text,
  points_first integer not null,          -- what your 1st pick earns if it wins
  points_second integer not null,         -- what your 2nd pick earns if it wins
  display_order integer not null default 0
);

create table if not exists oscars_nominees (
  id serial primary key,
  category_id integer not null references oscars_categories(id) on delete cascade,
  name text not null,
  detail text,                            -- film, songwriter or country, shown under the name
  display_order integer not null default 0
);

-- One row per player per category. 1st and 2nd may be the same nominee
-- (all in: both payouts if it wins). favorite is just for fun, worth nothing.
create table if not exists oscars_picks (
  player_id uuid not null references oscars_players(id) on delete cascade,
  category_id integer not null references oscars_categories(id) on delete cascade,
  first_id integer references oscars_nominees(id) on delete set null,
  second_id integer references oscars_nominees(id) on delete set null,
  favorite_id integer references oscars_nominees(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (player_id, category_id)
);

-- Keyed on the pair so a tie (two winners in one category) is just two rows.
create table if not exists oscars_winners (
  category_id integer not null references oscars_categories(id) on delete cascade,
  nominee_id integer not null references oscars_nominees(id) on delete cascade,
  announced_at timestamptz not null default now(),
  primary key (category_id, nominee_id)
);

create table if not exists oscars_rivals (
  player_id uuid not null references oscars_players(id) on delete cascade,
  rival_id uuid not null references oscars_players(id) on delete cascade,
  primary key (player_id, rival_id),
  check (player_id <> rival_id)
);

create table if not exists oscars_settings (
  id integer primary key default 1 check (id = 1),
  ceremony_title text not null default 'The Oscars Pool',
  lock_at timestamptz,                    -- ballots lock at this time; null = open
  updated_at timestamptz not null default now()
);
insert into oscars_settings (id) values (1) on conflict (id) do nothing;

-- Column migrations (safe to re-run on existing tables)
alter table oscars_players add column if not exists ballot_complete_at timestamptz;
-- Guessed order categories are presented in on the night (host can override live).
alter table oscars_categories add column if not exists ceremony_order integer not null default 0;
-- The category the host says is being presented next; null = first unannounced by ceremony_order.
alter table oscars_settings add column if not exists up_next_category_id integer
  references oscars_categories(id) on delete set null;

-- Chat. player_id null = a system line (kind says which: join, ballot, winner, lock).
create table if not exists oscars_messages (
  id uuid primary key default gen_random_uuid(),
  player_id uuid references oscars_players(id) on delete cascade,
  player_name text not null,
  kind text not null default 'chat',
  content text not null check (char_length(content) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists oscars_messages_created_idx on oscars_messages (created_at);

-- ── Row-level security ────────────────────────────────────────────────────
alter table oscars_players    enable row level security;
alter table oscars_sections   enable row level security;
alter table oscars_categories enable row level security;
alter table oscars_nominees   enable row level security;
alter table oscars_picks      enable row level security;
alter table oscars_winners    enable row level security;
alter table oscars_rivals     enable row level security;
alter table oscars_settings   enable row level security;
alter table oscars_messages   enable row level security;

drop policy if exists "oscars_sections_select"   on oscars_sections;
drop policy if exists "oscars_categories_select" on oscars_categories;
drop policy if exists "oscars_nominees_select"   on oscars_nominees;
drop policy if exists "oscars_winners_select"    on oscars_winners;
drop policy if exists "oscars_settings_select"   on oscars_settings;
drop policy if exists "oscars_messages_select"   on oscars_messages;
create policy "oscars_sections_select"   on oscars_sections   for select using (true);
create policy "oscars_categories_select" on oscars_categories for select using (true);
create policy "oscars_nominees_select"   on oscars_nominees   for select using (true);
create policy "oscars_winners_select"    on oscars_winners    for select using (true);
create policy "oscars_settings_select"   on oscars_settings   for select using (true);
create policy "oscars_messages_select"   on oscars_messages   for select using (true);
-- No insert/update/delete policies anywhere, and none at all on players,
-- picks or rivals: only the server's service-role key touches those.

-- ── Realtime ──────────────────────────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['oscars_winners', 'oscars_settings', 'oscars_messages'] loop
    if not exists (
      select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table %I', t);
    end if;
  end loop;
end $$;
-- DELETE events (un-marking a winner) need the old row's columns.
alter table oscars_winners replica identity full;
