-- Test players with varied ballots. Paste into the Supabase SQL editor.
-- Every test player's PIN is 1234, so you can sign in as any of them.
-- Re-running replaces their picks with a fresh random set.
-- Remove them all with supabase/test-players-cleanup.sql.

do $$
declare
  -- name, all-in chance, chance of skipping a category, favorite chance, chalk (picks the 1st-listed nominees)
  styles constant jsonb := '[
    {"name": "Test Tina",       "allin": 0.10, "skip": 0.00, "fave": 0.9, "chalk": 0.5},
    {"name": "Test Gambler Gus", "allin": 0.85, "skip": 0.00, "fave": 0.3, "chalk": 0.0},
    {"name": "Test Hedge Hank",  "allin": 0.00, "skip": 0.00, "fave": 0.5, "chalk": 0.3},
    {"name": "Test Chalk Charlie","allin": 0.30, "skip": 0.00, "fave": 1.0, "chalk": 0.9},
    {"name": "Test Random Rita", "allin": 0.30, "skip": 0.00, "fave": 0.2, "chalk": 0.0},
    {"name": "Test Late Larry",  "allin": 0.20, "skip": 0.50, "fave": 0.1, "chalk": 0.2},
    {"name": "Test Fave Fiona",  "allin": 0.40, "skip": 0.00, "fave": 1.0, "chalk": 0.4},
    {"name": "Test Nobody Ned",  "allin": 0.00, "skip": 0.95, "fave": 0.0, "chalk": 0.0}
  ]';
  s jsonb;
  pid uuid;
  cat record;
  noms int[];
  a int; b int; f int;
  done boolean;
begin
  for s in select * from jsonb_array_elements(styles) loop
    insert into oscars_players (name, name_key, pin_hash)
    values (s->>'name', lower(s->>'name'),
            'scrypt$007581f7a8ffa0b890275902d413cce0$c54790ee626e49eeb265215b07af1046031743f0f9abfa0616d3cf2d2c066035')
    on conflict (name_key) do update set name = excluded.name
    returning id into pid;

    delete from oscars_picks where player_id = pid;
    done := true;

    for cat in select id from oscars_categories order by display_order loop
      if random() < (s->>'skip')::float then
        done := false;
        continue;
      end if;
      select array_agg(id order by display_order) into noms from oscars_nominees where category_id = cat.id;
      -- "chalk" players lean toward the first two listed nominees
      a := case when random() < (s->>'chalk')::float then noms[1 + floor(random() * 2)::int]
                else noms[1 + floor(random() * array_length(noms, 1))::int] end;
      if random() < (s->>'allin')::float then
        b := a;
      else
        loop
          b := noms[1 + floor(random() * array_length(noms, 1))::int];
          exit when b <> a;
        end loop;
      end if;
      f := case when random() < (s->>'fave')::float
                then noms[1 + floor(random() * array_length(noms, 1))::int] end;
      insert into oscars_picks (player_id, category_id, first_id, second_id, favorite_id)
      values (pid, cat.id, a, b, f);
    end loop;

    update oscars_players set ballot_complete_at = case when done then now() end where id = pid;
  end loop;

  insert into oscars_messages (player_id, player_name, kind, content)
  values (null, '__system__', 'join', '🧪 8 test players joined the pool');
end $$;
