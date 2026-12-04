// Every read of pool data goes through here, on the server with the
// service-role key: that is what keeps other players' picks out of the
// browser until ballots lock.
import { db, must } from './db';
import { computeStandings, isComplete, pickScore } from '$lib/scoring';
import type {
	Ballot,
	Category,
	CategoryWithNominees,
	Nominee,
	Pick,
	Section,
	Settings,
	Standing,
	Winner
} from '$lib/types';

export async function loadSettings(): Promise<Settings> {
	const row = must(
		await db().from('oscars_settings').select('ceremony_title, lock_at').eq('id', 1).maybeSingle()
	) as Settings | null;
	return row ?? { ceremony_title: 'The Oscars Pool', lock_at: null };
}

export function isLocked(settings: Settings, now = Date.now()) {
	return settings.lock_at != null && new Date(settings.lock_at).getTime() <= now;
}

export async function loadBallot(): Promise<Ballot> {
	const [sections, categories, nominees] = await Promise.all([
		db().from('oscars_sections').select('*').order('display_order'),
		db().from('oscars_categories').select('*').order('display_order'),
		db().from('oscars_nominees').select('*').order('display_order')
	]);
	const noms = must(nominees) as Nominee[];
	const cats: CategoryWithNominees[] = (must(categories) as Category[]).map((c) => ({
		...c,
		nominees: noms.filter((n) => n.category_id === c.id)
	}));
	return {
		sections: (must(sections) as Section[]).map((s) => ({
			...s,
			categories: cats.filter((c) => c.section_id === s.id)
		})),
		categories: cats
	};
}

export async function loadWinners(): Promise<Winner[]> {
	return must(
		await db()
			.from('oscars_winners')
			.select('category_id, nominee_id, announced_at')
			.order('announced_at')
	) as Winner[];
}

export function winnersByCategory(winners: Winner[]) {
	const m = new Map<number, Set<number>>();
	for (const w of winners) {
		if (!m.has(w.category_id)) m.set(w.category_id, new Set());
		m.get(w.category_id)!.add(w.nominee_id);
	}
	return m;
}

export async function loadPicks(playerId: string): Promise<Pick[]> {
	return must(
		await db()
			.from('oscars_picks')
			.select('category_id, first_id, second_id, favorite_id')
			.eq('player_id', playerId)
	) as Pick[];
}

export async function loadAllPicks() {
	const rows = must(
		await db()
			.from('oscars_picks')
			.select('player_id, category_id, first_id, second_id, favorite_id')
			.range(0, 9999)
	) as (Pick & { player_id: string })[];
	const byPlayer = new Map<string, Map<number, Pick>>();
	for (const r of rows) {
		if (!byPlayer.has(r.player_id)) byPlayer.set(r.player_id, new Map());
		byPlayer.get(r.player_id)!.set(r.category_id, r);
	}
	return byPlayer;
}

export async function loadPlayers() {
	return must(
		await db()
			.from('oscars_players')
			.select('id, name, is_admin, ballot_complete_at, created_at')
			.order('name')
	) as {
		id: string;
		name: string;
		is_admin: boolean;
		ballot_complete_at: string | null;
		created_at: string;
	}[];
}

export async function loadRivalIds(playerId: string): Promise<string[]> {
	const rows = must(
		await db().from('oscars_rivals').select('rival_id').eq('player_id', playerId)
	) as { rival_id: string }[];
	return rows.map((r) => r.rival_id);
}

/** Chat system line (joins, finished ballots, winners, lock). */
export async function postSystem(kind: string, content: string) {
	await db()
		.from('oscars_messages')
		.insert({ player_id: null, player_name: '__system__', kind, content: content.slice(0, 500) });
}

export async function loadStandings(viewerId: string | null): Promise<{
	standings: Standing[];
	latest: { category: Category; nominees: Nominee[] } | null;
	announced: number;
	total: number;
}> {
	const [players, ballot, winners, picksByPlayer] = await Promise.all([
		loadPlayers(),
		loadBallot(),
		loadWinners(),
		loadAllPicks()
	]);
	const byCat = winnersByCategory(winners);
	const last = winners.at(-1);
	const latestCat = last ? ballot.categories.find((c) => c.id === last.category_id) : undefined;
	const standings = computeStandings({
		players,
		categories: ballot.categories,
		picksByPlayer,
		winnersByCategory: byCat,
		latestCategoryId: latestCat?.id ?? null,
		viewerId
	});
	return {
		standings,
		latest: latestCat
			? {
					category: latestCat,
					nominees: latestCat.nominees.filter((n) => byCat.get(latestCat.id)?.has(n.id))
				}
			: null,
		announced: byCat.size,
		total: ballot.categories.length
	};
}

/** Who scored in one category, for the chat line when a winner is marked. */
export async function categoryMovers(cat: Category, winners: Set<number>) {
	const [players, picksByPlayer] = await Promise.all([loadPlayers(), loadAllPicks()]);
	return players
		.map((p) => ({ name: p.name, pts: pickScore(cat, picksByPlayer.get(p.id)?.get(cat.id), winners) }))
		.filter((m) => m.pts > 0)
		.sort((a, b) => b.pts - a.pts || a.name.localeCompare(b.name));
}

export function ballotComplete(categories: Category[], picks: Pick[]) {
	const m = new Map(picks.map((p) => [p.category_id, p]));
	return categories.every((c) => isComplete(m.get(c.id)));
}
