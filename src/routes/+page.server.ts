import { redirect } from '@sveltejs/kit';
import { isLocked, loadSettings } from '$lib/server/pool';

// The front door: signed-out players get the sign-in screen; signed-in ones
// go straight to their ballot until it's submitted (or ballots lock), then
// to the leaderboard.
export async function load({ locals }) {
	const p = locals.player;
	if (!p) return {};
	if (p.submitted || isLocked(await loadSettings())) redirect(303, '/leaderboard');
	redirect(303, '/ballot');
}
