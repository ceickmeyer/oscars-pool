import { error } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { isLocked, loadPicks, loadSettings } from '$lib/server/pool';

export async function load({ params, locals }) {
	const { data: player } = await db()
		.from('oscars_players')
		.select('id, name')
		.eq('id', params.id)
		.maybeSingle();
	if (!player) error(404, 'No such player.');

	const isMe = locals.player?.id === player.id;
	const canSee = isMe || locals.player?.isAdmin || isLocked(await loadSettings());

	// Before lock, someone else's picks never leave the server.
	return { target: player, isMe, canSee, picks: canSee ? await loadPicks(player.id) : [] };
}
