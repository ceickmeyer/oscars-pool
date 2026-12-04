-- Run once on a database set up before 2026-12-04's leaderboard update. Safe to re-run; keeps all picks.
-- Guessed order categories are presented in on the night (host can override live).
alter table oscars_categories add column if not exists ceremony_order integer not null default 0;
-- The category the host says is being presented next; null = first unannounced by ceremony_order.
alter table oscars_settings add column if not exists up_next_category_id integer
  references oscars_categories(id) on delete set null;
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

