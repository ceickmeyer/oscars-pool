import { redirect } from '@sveltejs/kit';
import { pickScore, rankStandings, withMovement } from '$lib/scoring';
import { computeResults } from '$lib/server/results';
import {
	isLocked,
	loadWinners,
	loadRivalIds,
	loadSettings,
	loadStandings,
	upNextId
} from '$lib/server/pool';

export async function load({ locals, url }) {
	const me = locals.player?.id ?? null;
	const settings = await loadSettings();
	const locked = isLocked(settings);

	// Ballot first: the board opens once you've submitted (or ballots lock).
	if (locals.player && !locals.player.submitted && !locked) redirect(303, '/ballot');

	const [{ standings, latest, announced, total, players, picksByPlayer, byCat, ballot }, rivalIds] =
		await Promise.all([loadStandings(me), me ? loadRivalIds(me) : Promise.resolve([])]);

	// No friends picked yet → show everyone, with a nudge to narrow it down.
	const hasFriends = rivalIds.length > 0;
	const view = url.searchParams.get('view') === 'all' || !hasFriends ? 'all' : 'friends';

	let rows = standings;
	if (view === 'friends') {
		const keep = new Set([...rivalIds, me]);
		// Re-rank within the group: "2nd of 5 friends", not "14th of 40".
		rows = withMovement(
			rankStandings(standings.filter((s) => keep.has(s.player_id)).map((s) => ({ ...s })))
		);
	}
	const groupIds = rows.map((r) => r.player_id);
	const nameOf = new Map(players.map((p) => [p.id, p.name]));

	// ── Up next: what each nominee would pay, and to whom in your group ──────
	const nextId = upNextId(ballot.categories, byCat, settings.up_next_category_id);
	const nextCat = ballot.categories.find((c) => c.id === nextId) ?? null;
	const stakes = nextCat
		? nextCat.nominees.map((n) => ({
				nominee_id: n.id,
				// Other players' picks are only revealed once ballots lock.
				players: (locked ? groupIds : me ? [me] : [])
					.map((pid) => ({
						name: nameOf.get(pid) ?? '?',
						isMe: pid === me,
						pts: pickScore(nextCat, picksByPlayer.get(pid)?.get(nextCat.id), new Set([n.id]))
					}))
					.filter((x) => x.pts > 0)
					.sort((a, b) => b.pts - a.pts || a.name.localeCompare(b.name))
			}))
		: [];

	// ── Scorecard: how your group did in each announced category ────────────
	const groupResults: Record<number, { scored: number; of: number }> = {};
	for (const cat of ballot.categories) {
		const w = byCat.get(cat.id);
		if (!w) continue;
		groupResults[cat.id] = {
			scored: groupIds.filter((pid) => pickScore(cat, picksByPlayer.get(pid)?.get(cat.id), w) > 0)
				.length,
			of: groupIds.length
		};
	}

	// ── Final results, once every category is in ────────────────────────────
	const finished = total > 0 && announced === total;
	const results = finished
		? computeResults({
				players,
				categories: ballot.categories,
				picksByPlayer,
				winners: await loadWinners()
			})
		: null;

	return {
		rows,
		results,
		latest,
		announced,
		total,
		view,
		hasFriends,
		totalPlayers: standings.length,
		upNext: nextCat
			? { categoryId: nextCat.id, stakes, hostSet: settings.up_next_category_id === nextCat.id }
			: null,
		groupResults
	};
}
