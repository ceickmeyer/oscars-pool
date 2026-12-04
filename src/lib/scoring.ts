// Shared by the server (leaderboard, admin) and the browser (ballot hints,
// winner toasts), so a score is computed the same way everywhere.
import type { Category, Pick, Standing } from './types';

/** Points one ballot earns in one category, given that category's winner(s). */
export function pickScore(cat: Category, pick: Pick | undefined, winners: Set<number> | undefined) {
	if (!pick || !winners || winners.size === 0) return 0;
	let s = 0;
	if (pick.first_id != null && winners.has(pick.first_id)) s += cat.points_first;
	if (pick.second_id != null && winners.has(pick.second_id)) s += cat.points_second;
	return s;
}

/** The most a ballot could still earn in a category that hasn't been announced. */
export function pickCeiling(cat: Category, pick: Pick | undefined) {
	if (!pick) return 0;
	const { first_id: a, second_id: b } = pick;
	if (a != null && a === b) return cat.points_first + cat.points_second;
	if (a != null) return cat.points_first;
	if (b != null) return cat.points_second;
	return 0;
}

export function isComplete(pick: Pick | undefined) {
	return !!pick && pick.first_id != null && pick.second_id != null;
}

/**
 * Rank movement from the latest winner: each row's rank now vs its rank on
 * (score - lastDelta) among the same rows. Call after ranking.
 */
export function withMovement<
	T extends { score: number; rank: number; lastDelta: number | null; movement: number | null }
>(rows: T[]) {
	const prev = rows.map((r) => ({ r, s: r.score - (r.lastDelta ?? 0) })).sort((a, b) => b.s - a.s);
	const prevRank = new Map<T, number>();
	prev.forEach((x, i) => {
		prevRank.set(x.r, i > 0 && prev[i - 1].s === x.s ? prevRank.get(prev[i - 1].r)! : i + 1);
	});
	for (const r of rows) r.movement = r.lastDelta === null ? null : prevRank.get(r)! - r.rank;
	return rows;
}

/** Standard competition ranking (1, 2, 2, 4) on score, ties share a rank. */
export function rankStandings<T extends { score: number; rank: number }>(rows: T[]) {
	rows.forEach((r, i) => {
		r.rank = i > 0 && rows[i - 1].score === r.score ? rows[i - 1].rank : i + 1;
	});
	return rows;
}

export function computeStandings(opts: {
	players: { id: string; name: string }[];
	categories: Category[];
	picksByPlayer: Map<string, Map<number, Pick>>;
	winnersByCategory: Map<number, Set<number>>;
	latestCategoryId: number | null;
	viewerId: string | null;
}): Standing[] {
	const { players, categories, picksByPlayer, winnersByCategory, latestCategoryId, viewerId } =
		opts;
	const rows: Standing[] = players.map((p) => {
		const picks = picksByPlayer.get(p.id) ?? new Map<number, Pick>();
		let score = 0;
		let remaining = 0;
		let hits = 0;
		let favoritesWon = 0;
		let complete = 0;
		let lastDelta: number | null = null;
		for (const cat of categories) {
			const pick = picks.get(cat.id);
			const winners = winnersByCategory.get(cat.id);
			if (isComplete(pick)) complete++;
			if (winners && winners.size > 0) {
				const s = pickScore(cat, pick, winners);
				score += s;
				if (s > 0) hits++;
				if (pick?.favorite_id != null && winners.has(pick.favorite_id)) favoritesWon++;
				if (cat.id === latestCategoryId) lastDelta = s;
			} else {
				remaining += pickCeiling(cat, pick);
			}
		}
		return {
			player_id: p.id,
			name: p.name,
			rank: 0,
			score,
			ceiling: score + remaining,
			hits,
			favoritesWon,
			complete,
			lastDelta,
			movement: null,
			isMe: p.id === viewerId
		};
	});
	rows.sort((a, b) => b.score - a.score || b.ceiling - a.ceiling || a.name.localeCompare(b.name));
	return withMovement(rankStandings(rows));
}

export function ordinal(n: number) {
	const s = ['th', 'st', 'nd', 'rd'];
	const v = n % 100;
	return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
