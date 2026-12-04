# Oscars Pool

Live Oscars ballot + leaderboard. SvelteKit 2 / Svelte 5, Supabase, Vercel. Design and mechanics borrowed from dles.

## Setup
1. Supabase SQL editor: paste `supabase/setup.sql` (schema + ballot). Safe to re-run the schema part; the seed part **wipes the ballot and every pick/winner**.
2. `.env` (see `.env.example`). Tables are prefixed `oscars_` so they can share a Supabase project.
3. `npm install && npm run dev`

## Next year's ballot
Edit `supabase/ballot.txt`, run `node scripts/make-seed.mjs`, paste `supabase/seed.sql` into the SQL editor before ballots open.

## Scoring
Each category has a 1st pick and a 2nd pick (2nd worth half). They can be the same nominee (all in: both payouts). ♥ personal pick is worth nothing. Ties at the Oscars = mark both nominees as winners.

## Hosts
Names in `ADMIN_NAMES` (or `is_admin` players) get the Host tab: lock time, mark winners live (tap again to undo), reset PINs, remove players.
