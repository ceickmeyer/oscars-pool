import { error, json } from '@sveltejs/kit';
import { db } from '$lib/server/db';

// Chat sends go through the server so the name on a message is always the
// signed-in player's, never whatever the browser claims.
export async function POST({ request, locals }) {
	const player = locals.player;
	if (!player) error(401, 'Sign in to chat.');
	const body = await request.json().catch(() => ({}));
	const content = String(body.content ?? '').trim();
	if (!content) error(400, 'Empty message.');
	if (content.length > 500) error(400, 'Too long.');
	const { error: dbError } = await db()
		.from('oscars_messages')
		.insert({ player_id: player.id, player_name: player.name, kind: 'chat', content });
	if (dbError) error(500, 'Failed to send.');
	return json({ ok: true });
}
