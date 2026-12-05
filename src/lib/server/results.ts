// End-of-night results: the score race over the ceremony and the awards.
// Computed over the whole pool (not the Friends view), so everyone sees the
// same awards.
import { ordinal, pickScore, rankStandings } from '$lib/scoring';
import type { CategoryWithNominees, Pick, Winner } from '$lib/types';

export interface RaceSeries {
	player_id: string;
	name: string;
	/** Cumulative score: index 0 is the start (0), then after each announced category. */
	scores: number[];
}

export interface Award {
	emoji: string;
	title: string;
	blurb: string;
	/** Player names (ties share the award), or the category for the upset. */
	winners: string[];
	detail: string;
}

export interface Results {
	/** Categories in the order they were announced on the night. */
	steps: { id: number; name: string }[];
	race: RaceSeries[];
	awards: Award[];
}

type Picks = Map<string, Map<number, Pick>>;

const allIn = (p: Pick | undefined) => p?.first_id != null && p.first_id === p.second_id;
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** Everyone tied on the best value, or none if the best isn't worth an award. */
function best<T>(items: T[], value: (t: T) => number, worthy = (v: number) => v > 0) {
	if (!items.length) return { top: 0, winners: [] as T[] };
	const top = Math.max(...items.map(value));
	return { top, winners: worthy(top) ? items.filter((t) => value(t) === top) : [] };
}

export function computeResults(opts: {
	players: { id: string; name: string }[];
	categories: CategoryWithNominees[];
	picksByPlayer: Picks;
	winners: Winner[];
}): Results {
	const { players, categories, picksByPlayer, winners } = opts;
	const catById = new Map(categories.map((c) => [c.id, c]));
	const byCat = new Map<number, Set<number>>();
	const order: number[] = [];
	for (const w of winners) {
		if (!byCat.has(w.category_id)) {
			byCat.set(w.category_id, new Set());
			order.push(w.category_id);
		}
		byCat.get(w.category_id)!.add(w.nominee_id);
	}
	const steps = order.map((id) => ({ id, name: catById.get(id)?.name ?? '?' }));
	const pick = (pid: string, cid: number) => picksByPlayer.get(pid)?.get(cid);
	const nomName = (cid: number, nid: number | null | undefined) =>
		catById.get(cid)?.nominees.find((n) => n.id === nid)?.name ?? '?';

	// ── The race ───────────────────────────────────────────────────────────
	const race: RaceSeries[] = players.map((p) => {
		const scores = [0];
		for (const cid of order) {
			const cat = catById.get(cid);
			scores.push(scores.at(-1)! + (cat ? pickScore(cat, pick(p.id, cid), byCat.get(cid)) : 0));
		}
		return { player_id: p.id, name: p.name, scores };
	});

	// Rank after each step, plus who led outright.
	const ranks = new Map(race.map((r) => [r.player_id, [] as number[]]));
	const soleLeader: (string | null)[] = [];
	for (let i = 0; i <= order.length; i++) {
		const rows = race
			.map((r) => ({ id: r.player_id, score: r.scores[i], rank: 0 }))
			.sort((a, b) => b.score - a.score);
		rankStandings(rows);
		for (const r of rows) ranks.get(r.id)!.push(r.rank);
		soleLeader.push(rows[0]?.score > 0 && rows[1]?.score !== rows[0].score ? rows[0].id : null);
	}
	const finalRank = (id: string) => ranks.get(id)!.at(-1)!;
	// Early on almost everyone is tied, so skip the first few steps for low points.
	const settle = order.length > 6 ? 3 : 1;

	const awards: Award[] = [];
	const names = (ps: { name: string }[]) => ps.map((p) => p.name);

	// ── 💘 Heart on Sleeve: personal picks that won ────────────────────────
	{
		const stat = players.map((p) => ({
			...p,
			won: order.filter((cid) => {
				const f = pick(p.id, cid)?.favorite_id;
				return f != null && byCat.get(cid)!.has(f);
			}).length
		}));
		const { top, winners: w } = best(stat, (s) => s.won);
		if (w.length)
			awards.push({
				emoji: '💘',
				title: 'Heart on Sleeve',
				blurb: 'Most ♥ personal picks that won',
				winners: names(w),
				detail: `${plural(top, 'personal pick')} won (worth zero points, but still)`
			});
	}

	// ── 🎰 High Roller: most all-in picks ──────────────────────────────────
	const allInStat = players.map((p) => {
		const cats = categories.filter((c) => allIn(pick(p.id, c.id)));
		const lost = cats.filter(
			(c) => byCat.has(c.id) && !byCat.get(c.id)!.has(pick(p.id, c.id)!.first_id!)
		);
		return { ...p, total: cats.length, lost: lost.length };
	});
	{
		const { top, winners: w } = best(allInStat, (s) => s.total);
		if (w.length)
			awards.push({
				emoji: '🎰',
				title: 'High Roller',
				blurb: 'Most all-in picks',
				winners: names(w),
				detail: `Went all in ${plural(top, 'time')}`
			});
	}

	// ── 💥 Went Broke: all-in picks that lost ──────────────────────────────
	{
		const { top, winners: w } = best(allInStat, (s) => s.lost);
		if (w.length)
			awards.push({
				emoji: '💥',
				title: 'Went Broke',
				blurb: 'Most all-in picks that lost',
				winners: names(w),
				detail: `${plural(top, 'all-in pick')} came up empty`
			});
	}

	// ── 🐑 Herd Animal: 1st picks that matched the crowd's favourite ───────
	{
		const crowd = new Map<number, Set<number>>();
		for (const c of categories) {
			const counts = new Map<number, number>();
			for (const p of players) {
				const f = pick(p.id, c.id)?.first_id;
				if (f != null) counts.set(f, (counts.get(f) ?? 0) + 1);
			}
			const top = Math.max(0, ...counts.values());
			if (top > 0)
				crowd.set(c.id, new Set([...counts].filter(([, n]) => n === top).map(([id]) => id)));
		}
		const stat = players.map((p) => ({
			...p,
			matched: categories.filter((c) => {
				const f = pick(p.id, c.id)?.first_id;
				return f != null && crowd.get(c.id)?.has(f);
			}).length
		}));
		const { top, winners: w } = best(
			stat,
			(s) => s.matched,
			(v) => v > 0 && players.length > 2
		);
		if (w.length)
			awards.push({
				emoji: '🐑',
				title: 'Herd Animal',
				blurb: "1st pick matched the crowd's favourite most often",
				winners: names(w),
				detail: `Went with the crowd in ${top} of ${categories.length} categories`
			});
	}

	// ── 🚀 Comeback Kid: biggest climb from their low point ────────────────
	{
		const stat = players.map((p) => {
			const rs = ranks.get(p.id)!;
			let low = 0;
			for (let i = settle; i < rs.length; i++) if (rs[i] >= rs[low] || low < settle) low = i;
			return { ...p, low, lowRank: rs[low], climb: rs[low] - finalRank(p.id) };
		});
		const { winners: w } = best(stat, (s) => s.climb);
		if (w.length) {
			const s = w[0];
			awards.push({
				emoji: '🚀',
				title: 'Comeback Kid',
				blurb: 'Biggest climb from their low point',
				winners: names(w),
				detail:
					w.length === 1
						? `${ordinal(s.lowRank)} after ${steps[s.low - 1]?.name ?? 'the start'}, finished ${ordinal(finalRank(s.id))}`
						: `Climbed ${plural(s.climb, 'place')}`
			});
		}
	}

	// ── 📉 Collapse: led outright, finished furthest from the top ──────────
	{
		const stat = players
			.map((p) => {
				let ledAt = -1;
				for (let i = settle; i < soleLeader.length; i++) if (soleLeader[i] === p.id) ledAt = i;
				return { ...p, ledAt, fall: ledAt < 0 ? 0 : finalRank(p.id) - 1 };
			})
			.filter((s) => s.ledAt >= 0);
		const { winners: w } = best(stat, (s) => s.fall);
		if (w.length) {
			const s = w[0];
			awards.push({
				emoji: '📉',
				title: 'Collapse',
				blurb: 'Led the pool, then fell furthest',
				winners: names(w),
				detail:
					w.length === 1
						? `Led after ${steps[s.ledAt - 1]?.name}, finished ${ordinal(finalRank(s.id))}`
						: `Fell ${plural(s.fall, 'place')} from 1st`
			});
		}
	}

	// ── 🦄 Contrarian: scored on a pick almost nobody else had ─────────────
	{
		const had = (cid: number, nid: number) =>
			players.filter((p) => {
				const pk = pick(p.id, cid);
				return pk?.first_id === nid || pk?.second_id === nid;
			}).length;
		const stat = players.flatMap((p) =>
			order.flatMap((cid) => {
				const pk = pick(p.id, cid);
				const won = [pk?.first_id, pk?.second_id].find(
					(n): n is number => n != null && byCat.get(cid)!.has(n)
				);
				return won == null ? [] : [{ ...p, cid, nid: won, others: had(cid, won) - 1 }];
			})
		);
		const { top, winners: w } = best(
			stat,
			(s) => -s.others,
			() => players.length > 2
		);
		const rarest = -top;
		// Only an award if the pick was actually rare.
		if (w.length && rarest <= Math.max(1, Math.floor(players.length * 0.2))) {
			const seen = new Set<string>();
			const uniq = w.filter((s) => !seen.has(s.id) && seen.add(s.id));
			const s = uniq[0];
			awards.push({
				emoji: '🦄',
				title: 'Contrarian',
				blurb: 'Cashed in on a pick almost nobody else made',
				winners: names(uniq),
				detail:
					uniq.length === 1
						? `${nomName(s.cid, s.nid)} in ${catById.get(s.cid)?.name}: ${rarest === 0 ? 'the only one' : `one of just ${rarest + 1}`}`
						: rarest === 0
							? 'Each had a winner nobody else picked'
							: `Each had a winner only ${rarest + 1} people picked`
			});
		}
	}

	// ── 😱 The Upset: the winner that zeroed the most ballots ──────────────
	{
		const stat = order.map((cid) => {
			const cat = catById.get(cid)!;
			const voters = players.filter((p) => {
				const pk = pick(p.id, cid);
				return pk && (pk.first_id != null || pk.second_id != null);
			});
			const burned = voters.filter((p) => pickScore(cat, pick(p.id, cid), byCat.get(cid)) === 0);
			return { cid, burned: burned.length, voters: voters.length };
		});
		const { winners: w } = best(stat, (s) => s.burned);
		if (w.length) {
			const s = w.sort((a, b) => b.burned / b.voters - a.burned / a.voters)[0];
			const won = [...byCat.get(s.cid)!].map((n) => nomName(s.cid, n)).join(' & ');
			awards.push({
				emoji: '😱',
				title: 'The Upset',
				blurb: 'The win that hurt the most people',
				winners: [`${won}`],
				detail: `${catById.get(s.cid)?.name}: zeroed ${s.burned} of ${plural(s.voters, 'ballot')}`
			});
		}
	}

	return { steps, race, awards };
}
