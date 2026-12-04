-- schema.sql + seed.sql in one paste for the Supabase SQL editor.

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

-- Generated by scripts/make-seed.mjs from supabase/ballot.txt. Do not edit by hand.
-- Wipes the ballot (and every pick and winner, via cascade), then reloads it.
begin;
delete from oscars_categories;
delete from oscars_sections;

insert into oscars_sections (id, title, description, display_order) values (1, 'The Big Six', 'The headliners. Biggest points on the board.', 1);
with c as (
  insert into oscars_categories (section_id, name, description, points_first, points_second, display_order)
  values (1, 'Best Supporting Actress', null, 40, 20, 1)
  returning id
)
insert into oscars_nominees (category_id, name, detail, display_order) values
  ((select id from c), 'Elle Fanning', 'Sentimental Value', 1),
  ((select id from c), 'Inga Ibsdotter Lilleaas', 'Sentimental Value', 2),
  ((select id from c), 'Amy Madigan', 'Weapons', 3),
  ((select id from c), 'Wunmi Mosaku', 'Sinners', 4),
  ((select id from c), 'Teyana Taylor', 'One Battle After Another', 5);
with c as (
  insert into oscars_categories (section_id, name, description, points_first, points_second, display_order)
  values (1, 'Best Supporting Actor', null, 40, 20, 2)
  returning id
)
insert into oscars_nominees (category_id, name, detail, display_order) values
  ((select id from c), 'Benicio del Toro', 'One Battle After Another', 1),
  ((select id from c), 'Jacob Elordi', 'Frankenstein', 2),
  ((select id from c), 'Delroy Lindo', 'Sinners', 3),
  ((select id from c), 'Sean Penn', 'One Battle After Another', 4),
  ((select id from c), 'Stellan Skarsgård', 'Sentimental Value', 5);
with c as (
  insert into oscars_categories (section_id, name, description, points_first, points_second, display_order)
  values (1, 'Best Actress', null, 60, 30, 3)
  returning id
)
insert into oscars_nominees (category_id, name, detail, display_order) values
  ((select id from c), 'Jessie Buckley', 'Hamnet', 1),
  ((select id from c), 'Rose Byrne', 'If I Had Legs I''d Kick You', 2),
  ((select id from c), 'Kate Hudson', 'Song Sung Blue', 3),
  ((select id from c), 'Renate Reinsve', 'Sentimental Value', 4),
  ((select id from c), 'Emma Stone', 'Bugonia', 5);
with c as (
  insert into oscars_categories (section_id, name, description, points_first, points_second, display_order)
  values (1, 'Best Actor', null, 60, 30, 4)
  returning id
)
insert into oscars_nominees (category_id, name, detail, display_order) values
  ((select id from c), 'Timothée Chalamet', 'Marty Supreme', 1),
  ((select id from c), 'Leonardo DiCaprio', 'One Battle After Another', 2),
  ((select id from c), 'Ethan Hawke', 'Blue Moon', 3),
  ((select id from c), 'Michael B. Jordan', 'Sinners', 4),
  ((select id from c), 'Wagner Moura', 'The Secret Agent', 5);
with c as (
  insert into oscars_categories (section_id, name, description, points_first, points_second, display_order)
  values (1, 'Best Director', null, 60, 30, 5)
  returning id
)
insert into oscars_nominees (category_id, name, detail, display_order) values
  ((select id from c), 'Paul Thomas Anderson', 'One Battle After Another', 1),
  ((select id from c), 'Ryan Coogler', 'Sinners', 2),
  ((select id from c), 'Josh Safdie', 'Marty Supreme', 3),
  ((select id from c), 'Joachim Trier', 'Sentimental Value', 4),
  ((select id from c), 'Chloé Zhao', 'Hamnet', 5);
with c as (
  insert into oscars_categories (section_id, name, description, points_first, points_second, display_order)
  values (1, 'Best Picture', null, 80, 40, 6)
  returning id
)
insert into oscars_nominees (category_id, name, detail, display_order) values
  ((select id from c), 'Bugonia', null, 1),
  ((select id from c), 'F1', null, 2),
  ((select id from c), 'Frankenstein', null, 3),
  ((select id from c), 'Hamnet', null, 4),
  ((select id from c), 'Marty Supreme', null, 5),
  ((select id from c), 'One Battle After Another', null, 6),
  ((select id from c), 'The Secret Agent', null, 7),
  ((select id from c), 'Sentimental Value', null, 8),
  ((select id from c), 'Sinners', null, 9),
  ((select id from c), 'Train Dreams', null, 10);

insert into oscars_sections (id, title, description, display_order) values (2, 'The Categories Where You''ll Find All The Blockbusters (Typically)', null, 2);
with c as (
  insert into oscars_categories (section_id, name, description, points_first, points_second, display_order)
  values (2, 'Best Animated Feature', null, 40, 20, 7)
  returning id
)
insert into oscars_nominees (category_id, name, detail, display_order) values
  ((select id from c), 'Arco', null, 1),
  ((select id from c), 'Elio', null, 2),
  ((select id from c), 'KPop Demon Hunters', null, 3),
  ((select id from c), 'Little Amélie or the Character of Rain', null, 4),
  ((select id from c), 'Zootopia 2', null, 5);
with c as (
  insert into oscars_categories (section_id, name, description, points_first, points_second, display_order)
  values (2, 'Best Visual Effects', null, 20, 10, 8)
  returning id
)
insert into oscars_nominees (category_id, name, detail, display_order) values
  ((select id from c), 'Avatar: Fire and Ash', null, 1),
  ((select id from c), 'F1', null, 2),
  ((select id from c), 'Jurassic World Rebirth', null, 3),
  ((select id from c), 'The Lost Bus', null, 4),
  ((select id from c), 'Sinners', null, 5);
with c as (
  insert into oscars_categories (section_id, name, description, points_first, points_second, display_order)
  values (2, 'Best Sound', 'This award was combined in 2020 from two previous categories, "Best Sound Design" and "Best Sound Mixing". The award used to go to the studio sound departments until a rule change in 1969 said it should be awarded to the production sound mixers, re-recording mixers, and supervising sound editors of the winning film.', 20, 10, 9)
  returning id
)
insert into oscars_nominees (category_id, name, detail, display_order) values
  ((select id from c), 'F1', null, 1),
  ((select id from c), 'Frankenstein', null, 2),
  ((select id from c), 'One Battle After Another', null, 3),
  ((select id from c), 'Sinners', null, 4),
  ((select id from c), 'Sirât', null, 5);
with c as (
  insert into oscars_categories (section_id, name, description, points_first, points_second, display_order)
  values (2, 'Best Original Song', 'Best Original Song must be written specifically for the movie and has to be heard within the film or as the first song in the end credits. It is presented to the songwriters, whereas the performers of a song are not credited with the Academy Award unless they contributed either to music, lyrics, or both in their own right.', 20, 10, 10)
  returning id
)
insert into oscars_nominees (category_id, name, detail, display_order) values
  ((select id from c), 'Dear Me', 'Diane Warren: Relentless', 1),
  ((select id from c), 'Golden', 'KPop Demon Hunters', 2),
  ((select id from c), 'I Lied To You', 'Sinners', 3),
  ((select id from c), 'Sweet Dreams Of Joy', 'Viva Verdi!', 4),
  ((select id from c), 'Train Dreams', 'Train Dreams', 5);

insert into oscars_sections (id, title, description, display_order) values (3, 'The Artisanal, Farm-to-Table, Craft Categories', null, 3);
with c as (
  insert into oscars_categories (section_id, name, description, points_first, points_second, display_order)
  values (3, 'Best Original Screenplay', 'A screenplay is the script of a movie. It includes story, dialogue, and basic descriptions of the action in each scene. This award was originally called "Best Story". Screenplays in this category are not based on any previously published material.', 40, 20, 11)
  returning id
)
insert into oscars_nominees (category_id, name, detail, display_order) values
  ((select id from c), 'Blue Moon', null, 1),
  ((select id from c), 'It Was Just an Accident', null, 2),
  ((select id from c), 'Marty Supreme', null, 3),
  ((select id from c), 'Sentimental Value', null, 4),
  ((select id from c), 'Sinners', null, 5);
with c as (
  insert into oscars_categories (section_id, name, description, points_first, points_second, display_order)
  values (3, 'Best Adapted Screenplay', 'Screenplays in this category are adapted from another source (any play, novel, short story, comic book, TV series, or other films). All sequels are considered adaptations, since the sequel is based on the original story. Prior to its current name, the award was known as the "Academy Award for Best Screenplay Based On Material From Another Medium".', 40, 20, 12)
  returning id
)
insert into oscars_nominees (category_id, name, detail, display_order) values
  ((select id from c), 'Bugonia', null, 1),
  ((select id from c), 'Frankenstein', null, 2),
  ((select id from c), 'Hamnet', null, 3),
  ((select id from c), 'One Battle After Another', null, 4),
  ((select id from c), 'Train Dreams', null, 5);
with c as (
  insert into oscars_categories (section_id, name, description, points_first, points_second, display_order)
  values (3, 'Best Cinematography', 'Cinematography encompasses most visual elements of a movie, including camera movement, color grading, shot composition, lighting, etc.', 30, 15, 13)
  returning id
)
insert into oscars_nominees (category_id, name, detail, display_order) values
  ((select id from c), 'Frankenstein', null, 1),
  ((select id from c), 'Marty Supreme', null, 2),
  ((select id from c), 'One Battle After Another', null, 3),
  ((select id from c), 'Sinners', null, 4),
  ((select id from c), 'Train Dreams', null, 5);
with c as (
  insert into oscars_categories (section_id, name, description, points_first, points_second, display_order)
  values (3, 'Best Casting', 'Announced in February 2024, the Academy Award for Best Achievement in Casting is a new category debuting this year, the first time a new discipline has been added since Best Animated Feature in 2001. This award honors the artistic and logistical skill required from casting directors in selecting actors, building ensemble chemistry, and discovering new talent, rather than just recognizing a singular acting performance.', 20, 10, 14)
  returning id
)
insert into oscars_nominees (category_id, name, detail, display_order) values
  ((select id from c), 'Hamnet', null, 1),
  ((select id from c), 'Marty Supreme', null, 2),
  ((select id from c), 'One Battle After Another', null, 3),
  ((select id from c), 'The Secret Agent', null, 4),
  ((select id from c), 'Sinners', null, 5);
with c as (
  insert into oscars_categories (section_id, name, description, points_first, points_second, display_order)
  values (3, 'Best Production Design', 'Production design is interior and exterior set design; they are responsible for the visual look of the settings. They work with the director and cinematographer to select locations, sets, and style that visually tell the story. The award was formerly known as “Best Art Direction”.', 20, 10, 15)
  returning id
)
insert into oscars_nominees (category_id, name, detail, display_order) values
  ((select id from c), 'Frankenstein', null, 1),
  ((select id from c), 'Hamnet', null, 2),
  ((select id from c), 'Marty Supreme', null, 3),
  ((select id from c), 'One Battle After Another', null, 4),
  ((select id from c), 'Sinners', null, 5);
with c as (
  insert into oscars_categories (section_id, name, description, points_first, points_second, display_order)
  values (3, 'Best Original Score', 'This award goes to the best substantial body of music in the form of dramatic underscoring written specifically for the film. Some pre-existing music is allowed, but a contending film must include a minimum of original music. This minimum since 2021 is established as 35% of the music, which is raised to 80% for sequels and franchise films.', 20, 10, 16)
  returning id
)
insert into oscars_nominees (category_id, name, detail, display_order) values
  ((select id from c), 'Bugonia', null, 1),
  ((select id from c), 'Frankenstein', null, 2),
  ((select id from c), 'Hamnet', null, 3),
  ((select id from c), 'One Battle After Another', null, 4),
  ((select id from c), 'Sinners', null, 5);
with c as (
  insert into oscars_categories (section_id, name, description, points_first, points_second, display_order)
  values (3, 'Best Makeup & Hairstyling', 'Traditionally, three films have been nominated each year with exceptions in the early 1980s and 2002 when there were only two nominees; in 1999, when there were four nominees. Beginning with the 92nd Academy Awards in 2020, five films were nominated.', 20, 10, 17)
  returning id
)
insert into oscars_nominees (category_id, name, detail, display_order) values
  ((select id from c), 'Frankenstein', null, 1),
  ((select id from c), 'Kokuho', null, 2),
  ((select id from c), 'Sinners', null, 3),
  ((select id from c), 'The Smashing Machine', null, 4),
  ((select id from c), 'The Ugly Stepsister', null, 5);
with c as (
  insert into oscars_categories (section_id, name, description, points_first, points_second, display_order)
  values (3, 'Best Costume Design', 'Traditionally, three films have been nominated each year with exceptions in the early 1980s and 2002 when there were only two nominees; in 1999, when there were four nominees. Beginning with the 92nd Academy Awards in 2020, five films were nominated.', 20, 10, 18)
  returning id
)
insert into oscars_nominees (category_id, name, detail, display_order) values
  ((select id from c), 'Avatar: Fire and Ash', null, 1),
  ((select id from c), 'Frankenstein', null, 2),
  ((select id from c), 'Hamnet', null, 3),
  ((select id from c), 'Marty Supreme', null, 4),
  ((select id from c), 'Sinners', null, 5);
with c as (
  insert into oscars_categories (section_id, name, description, points_first, points_second, display_order)
  values (3, 'Best Film Editing', 'Film editors edit shot sequences together to form a storyline. They usually work closely with the director. For 33 consecutive years, 1981 to 2013, every Best Picture winner had also been nominated for the Film Editing Oscar, and about two thirds of the Best Picture winners have also won for Film Editing.', 30, 15, 19)
  returning id
)
insert into oscars_nominees (category_id, name, detail, display_order) values
  ((select id from c), 'F1', null, 1),
  ((select id from c), 'Marty Supreme', null, 2),
  ((select id from c), 'One Battle After Another', null, 3),
  ((select id from c), 'Sentimental Value', null, 4),
  ((select id from c), 'Sinners', null, 5);
with c as (
  insert into oscars_categories (section_id, name, description, points_first, points_second, display_order)
  values (3, 'Best International Film', 'The Academy Award for Best International Feature Film was previously known as Best Foreign Language Film, and the name was changed in 2019. It was argued that the use of the term "Foreign" was "outdated within the global filmmaking community", and that the new name "better represents this category, and promotes a positive and inclusive view of filmmaking, and the art of film as a universal experience". Animated and documentary films would also be permitted in this category.', 40, 20, 20)
  returning id
)
insert into oscars_nominees (category_id, name, detail, display_order) values
  ((select id from c), 'The Secret Agent', 'Brazil', 1),
  ((select id from c), 'It Was Just an Accident', 'France', 2),
  ((select id from c), 'Sentimental Value', 'Norway', 3),
  ((select id from c), 'Sirât', 'Spain', 4),
  ((select id from c), 'The Voice of Hind Rajab', 'Tunisia', 5);

insert into oscars_sections (id, title, description, display_order) values (4, 'Let''s Be Honest, You''re Rolling The Dice For These Categories', null, 4);
with c as (
  insert into oscars_categories (section_id, name, description, points_first, points_second, display_order)
  values (4, 'Best Animated Short', null, 10, 5, 21)
  returning id
)
insert into oscars_nominees (category_id, name, detail, display_order) values
  ((select id from c), 'Butterfly', null, 1),
  ((select id from c), 'Forevergreen', null, 2),
  ((select id from c), 'The Girl Who Cried Pearls', null, 3),
  ((select id from c), 'Retirement Plan', null, 4),
  ((select id from c), 'The Three Sisters', null, 5);
with c as (
  insert into oscars_categories (section_id, name, description, points_first, points_second, display_order)
  values (4, 'Best Live-Action Short', null, 10, 5, 22)
  returning id
)
insert into oscars_nominees (category_id, name, detail, display_order) values
  ((select id from c), 'Butcher''s Stain', null, 1),
  ((select id from c), 'A Friend of Dorothy', null, 2),
  ((select id from c), 'Jane Austen''s Period Drama', null, 3),
  ((select id from c), 'The Singers', null, 4),
  ((select id from c), 'Two People Exchanging Saliva', null, 5);
with c as (
  insert into oscars_categories (section_id, name, description, points_first, points_second, display_order)
  values (4, 'Best Documentary Short', null, 10, 5, 23)
  returning id
)
insert into oscars_nominees (category_id, name, detail, display_order) values
  ((select id from c), 'All the Empty Rooms', null, 1),
  ((select id from c), 'Armed Only With a Camera: The Life and Death of Brent Renaud', null, 2),
  ((select id from c), 'Children No More: Were and Are Gone', null, 3),
  ((select id from c), 'The Devil Is Busy', null, 4),
  ((select id from c), 'Perfectly a Strangeness', null, 5);
with c as (
  insert into oscars_categories (section_id, name, description, points_first, points_second, display_order)
  values (4, 'Best Documentary Feature', null, 10, 5, 24)
  returning id
)
insert into oscars_nominees (category_id, name, detail, display_order) values
  ((select id from c), 'The Alabama Solution', null, 1),
  ((select id from c), 'Come See Me in the Good Light', null, 2),
  ((select id from c), 'Cutting Through Rocks', null, 3),
  ((select id from c), 'Mr. Nobody Against Putin', null, 4),
  ((select id from c), 'The Perfect Neighbor', null, 5);

-- Ceremony order
update oscars_categories set ceremony_order = 1 where name = 'Best Supporting Actress';
update oscars_categories set ceremony_order = 6 where name = 'Best Supporting Actor';
update oscars_categories set ceremony_order = 23 where name = 'Best Actress';
update oscars_categories set ceremony_order = 22 where name = 'Best Actor';
update oscars_categories set ceremony_order = 21 where name = 'Best Director';
update oscars_categories set ceremony_order = 24 where name = 'Best Picture';
update oscars_categories set ceremony_order = 3 where name = 'Best Animated Feature';
update oscars_categories set ceremony_order = 14 where name = 'Best Visual Effects';
update oscars_categories set ceremony_order = 15 where name = 'Best Sound';
update oscars_categories set ceremony_order = 19 where name = 'Best Original Song';
update oscars_categories set ceremony_order = 4 where name = 'Best Original Screenplay';
update oscars_categories set ceremony_order = 5 where name = 'Best Adapted Screenplay';
update oscars_categories set ceremony_order = 17 where name = 'Best Cinematography';
update oscars_categories set ceremony_order = 16 where name = 'Best Casting';
update oscars_categories set ceremony_order = 9 where name = 'Best Production Design';
update oscars_categories set ceremony_order = 20 where name = 'Best Original Score';
update oscars_categories set ceremony_order = 7 where name = 'Best Makeup & Hairstyling';
update oscars_categories set ceremony_order = 8 where name = 'Best Costume Design';
update oscars_categories set ceremony_order = 18 where name = 'Best Film Editing';
update oscars_categories set ceremony_order = 13 where name = 'Best International Film';
update oscars_categories set ceremony_order = 2 where name = 'Best Animated Short';
update oscars_categories set ceremony_order = 10 where name = 'Best Live-Action Short';
update oscars_categories set ceremony_order = 11 where name = 'Best Documentary Short';
update oscars_categories set ceremony_order = 12 where name = 'Best Documentary Feature';

commit;
