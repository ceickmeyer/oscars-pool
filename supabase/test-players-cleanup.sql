-- Removes every "Test …" player (their picks and rivals go with them),
-- plus all winners, so the board starts clean. Real players are kept.
delete from oscars_players where name_key like 'test %';
delete from oscars_winners;
update oscars_settings set lock_at = null where id = 1;
