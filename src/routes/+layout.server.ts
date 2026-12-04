import { db } from '$lib/server/db';
import { isLocked, loadBallot, loadPicks, loadSettings, loadWinners } from '$lib/server/pool';

export async function load({ locals }) {
	const player = locals.player;
	const [settings, ballot, winners, myPicks, names] = await Promise.all([
		loadSettings(),
		loadBallot(),
		loadWinners(),
		player ? loadPicks(player.id) : Promise.resolve([]),
		// Existing names, so the sign-in modal can offer pick-from-list (dles style).
		player
			? Promise.resolve({ data: [] })
			: db().from('oscars_players').select('name').order('name')
	]);
	return {
		player,
		settings,
		locked: isLocked(settings),
		ballot,
		winners,
		myPicks,
		playerNames: ((names.data ?? []) as { name: string }[]).map((n) => n.name)
	};
}
