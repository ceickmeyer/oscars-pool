import { fail, redirect } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { isLocked, loadPlayers, loadRivalIds, loadSettings } from '$lib/server/pool';

export async function load({ locals }) {
	if (!locals.player) redirect(303, '/');
	if (!locals.player.submitted && !isLocked(await loadSettings())) redirect(303, '/ballot');
	const [players, rivalIds] = await Promise.all([loadPlayers(), loadRivalIds(locals.player.id)]);
	return {
		others: players
			.filter((p) => p.id !== locals.player!.id)
			.map((p) => ({ id: p.id, name: p.name })),
		rivalIds
	};
}

export const actions = {
	default: async ({ request, locals }) => {
		if (!locals.player) return fail(401);
		const me = locals.player.id;
		const ids = (await request.formData())
			.getAll('rival')
			.map(String)
			.filter((id) => id !== me);
		const del = await db().from('oscars_rivals').delete().eq('player_id', me);
		if (del.error) return fail(500, { message: 'Could not save.' });
		if (ids.length) {
			const ins = await db()
				.from('oscars_rivals')
				.insert(ids.map((rival_id) => ({ player_id: me, rival_id })));
			if (ins.error) return fail(500, { message: 'Could not save.' });
		}
		redirect(303, '/leaderboard?view=friends');
	}
};
