import { error, json } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import {
	ballotComplete,
	isLocked,
	loadBallot,
	loadPicks,
	loadSettings,
	postSystem
} from '$lib/server/pool';

// "Submit ballot": needs a 1st and 2nd pick in every category. Unlocks the
// leaderboard for this player. Picks stay editable until lock.
export async function POST({ locals }) {
	const player = locals.player;
	if (!player) error(401, 'Sign in first.');
	if (isLocked(await loadSettings())) error(423, 'Ballots are locked.');

	const [ballot, picks] = await Promise.all([loadBallot(), loadPicks(player.id)]);
	if (!ballotComplete(ballot.categories, picks)) {
		error(400, 'Every category needs a 1st and a 2nd pick.');
	}
	if (!player.submitted) {
		await db()
			.from('oscars_players')
			.update({ ballot_complete_at: new Date().toISOString() })
			.eq('id', player.id);
		await postSystem('ballot', `✅ ${player.name}'s ballot is in`);
	}
	return json({ ok: true });
}
