import { error, json } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { ballotComplete, loadBallot, loadPicks, loadSettings, isLocked, postSystem } from '$lib/server/pool';

// Autosave for one category of the ballot: { category_id, first_id, second_id, favorite_id }.
export async function POST({ request, locals }) {
	const player = locals.player;
	if (!player) error(401, 'Sign in first.');

	if (isLocked(await loadSettings())) error(423, 'Ballots are locked.');

	const body = await request.json().catch(() => ({}));
	const categoryId = Number(body.category_id);
	const ballot = await loadBallot();
	const cat = ballot.categories.find((c) => c.id === categoryId);
	if (!cat) error(400, 'Unknown category.');

	const valid = new Set(cat.nominees.map((n) => n.id));
	const slot = (v: unknown) => {
		if (v == null || v === '') return null;
		const n = Number(v);
		if (!valid.has(n)) error(400, 'That nominee is not in this category.');
		return n;
	};
	const row = {
		player_id: player.id,
		category_id: cat.id,
		first_id: slot(body.first_id),
		second_id: slot(body.second_id),
		favorite_id: slot(body.favorite_id),
		updated_at: new Date().toISOString()
	};

	const { error: dbError } = await db().from('oscars_picks').upsert(row);
	if (dbError) error(500, 'Could not save.');

	// First time every category has both picks: announce it in chat, once.
	const { data: me } = await db()
		.from('oscars_players')
		.select('ballot_complete_at')
		.eq('id', player.id)
		.single();
	if (!me?.ballot_complete_at && ballotComplete(ballot.categories, await loadPicks(player.id))) {
		await db()
			.from('oscars_players')
			.update({ ballot_complete_at: new Date().toISOString() })
			.eq('id', player.id);
		await postSystem('ballot', `✅ ${player.name}'s ballot is in`);
		return json({ ok: true, completed: true });
	}

	return json({ ok: true });
}
