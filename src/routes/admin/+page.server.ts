import { fail } from '@sveltejs/kit';
import { randomInt } from 'node:crypto';
import { db } from '$lib/server/db';
import { hashPin } from '$lib/server/auth';
import {
	categoryMovers,
	isLocked,
	leadersFor,
	loadAllPicks,
	loadBallot,
	loadPlayers,
	loadSettings,
	loadWinners,
	postSystem,
	upNextId,
	winnersByCategory
} from '$lib/server/pool';

// hooks.server.ts already refuses /admin (page and actions) to non-hosts.

export async function load() {
	const [players, picksByPlayer, ballot, winners, settings] = await Promise.all([
		loadPlayers(),
		loadAllPicks(),
		loadBallot(),
		loadWinners(),
		loadSettings()
	]);
	// How many ballots have each nominee as 1st / 2nd / ♥, for the winners screen.
	const counts: Record<number, { first: number; second: number; fave: number }> = {};
	for (const picks of picksByPlayer.values()) {
		for (const p of picks.values()) {
			for (const [slot, id] of [
				['first', p.first_id],
				['second', p.second_id],
				['fave', p.favorite_id]
			] as const) {
				if (id == null) continue;
				counts[id] ??= { first: 0, second: 0, fave: 0 };
				counts[id][slot]++;
			}
		}
	}
	return {
		players: players.map((p) => ({
			...p,
			filled: [...(picksByPlayer.get(p.id)?.values() ?? [])].filter(
				(x) => x.first_id != null && x.second_id != null
			).length
		})),
		counts,
		categoryCount: ballot.categories.length,
		upNextId: upNextId(ballot.categories, winnersByCategory(winners), settings.up_next_category_id),
		upNextIsOverride: settings.up_next_category_id != null
	};
}

export const actions = {
	settings: async ({ request }) => {
		const f = await request.formData();
		const title = String(f.get('ceremony_title') ?? '').trim();
		const lockIso = String(f.get('lock_at') ?? ''); // ISO from the browser, '' = no lock time
		const before = await loadSettings();
		const lock_at = lockIso ? new Date(lockIso).toISOString() : null;
		const { error } = await db()
			.from('oscars_settings')
			.update({
				ceremony_title: title || before.ceremony_title,
				lock_at,
				updated_at: new Date().toISOString()
			})
			.eq('id', 1);
		if (error) return fail(500, { message: error.message });
		return { message: 'Saved.' };
	},

	lockNow: async () => {
		const now = new Date().toISOString();
		const { error } = await db()
			.from('oscars_settings')
			.update({ lock_at: now, updated_at: now })
			.eq('id', 1);
		if (error) return fail(500, { message: error.message });
		await postSystem('lock', "🔒 Ballots are locked! Everyone's picks are now visible.");
		return { message: 'Locked.' };
	},

	unlock: async () => {
		const { error } = await db()
			.from('oscars_settings')
			.update({ lock_at: null, updated_at: new Date().toISOString() })
			.eq('id', 1);
		if (error) return fail(500, { message: error.message });
		await postSystem('undo', '🔓 Ballots reopened');
		return { message: 'Reopened.' };
	},

	toggleWinner: async ({ request }) => {
		const f = await request.formData();
		const categoryId = Number(f.get('category_id'));
		const nomineeId = Number(f.get('nominee_id'));
		const ballot = await loadBallot();
		const cat = ballot.categories.find((c) => c.id === categoryId);
		const nom = cat?.nominees.find((n) => n.id === nomineeId);
		if (!cat || !nom) return fail(400, { message: 'Unknown nominee.' });

		const byCatBefore = winnersByCategory(await loadWinners());
		const current = byCatBefore.get(cat.id);
		if (current?.has(nom.id)) {
			await db().from('oscars_winners').delete().eq('category_id', cat.id).eq('nominee_id', nom.id);
			await postSystem('undo', `↩️ ${cat.name}: ${nom.name} un-marked`);
			return { message: `Removed ${nom.name}.` };
		}

		const { error } = await db()
			.from('oscars_winners')
			.insert({ category_id: cat.id, nominee_id: nom.id });
		if (error) return fail(500, { message: error.message });
		const settingsNow = await loadSettings();
		if (settingsNow.up_next_category_id === cat.id) {
			await db().from('oscars_settings').update({ up_next_category_id: null }).eq('id', 1);
		}

		let line = `🏆 ${cat.name}: ${nom.name}`;
		// Who scored is only told once picks are public.
		if (isLocked(settingsNow)) {
			const movers = await categoryMovers(cat, new Set([...(current ?? []), nom.id]));
			if (movers.length === 0) line += ' · nobody had it!';
			else {
				const shown = movers.slice(0, 6).map((m) => `${m.name} +${m.pts}`);
				if (movers.length > 6) shown.push(`${movers.length - 6} more`);
				line += ` · ${shown.join(', ')}`;
			}
		}
		await postSystem('winner', line);

		// New name(s) at the top of the board? Say so in chat.
		const [players, picksByPlayer] = await Promise.all([loadPlayers(), loadAllPicks()]);
		const byCatAfter = new Map(byCatBefore);
		byCatAfter.set(cat.id, new Set([...(current ?? []), nom.id]));
		const before = leadersFor(players, ballot.categories, picksByPlayer, byCatBefore);
		const after = leadersFor(players, ballot.categories, picksByPlayer, byCatAfter);
		if (after) {
			const was = new Set(before?.players.map((p) => p.id) ?? []);
			const newcomers = after.players.filter((p) => !was.has(p.id));
			const holdovers = after.players.filter((p) => was.has(p.id));
			const names = (ps: { name: string }[]) =>
				ps.length <= 2
					? ps.map((p) => p.name).join(' & ')
					: `${ps
							.slice(0, -1)
							.map((p) => p.name)
							.join(', ')} & ${ps.at(-1)!.name}`;
			if (newcomers.length && after.players.length === 1) {
				await postSystem(
					'leader',
					`👑 ${newcomers[0].name} takes first place with ${after.score}!`
				);
			} else if (newcomers.length && holdovers.length) {
				await postSystem(
					'leader',
					`👑 ${names(newcomers)} ${newcomers.length === 1 ? 'ties' : 'tie'} ${names(holdovers)} for first at ${after.score}`
				);
			} else if (newcomers.length) {
				await postSystem('leader', `👑 ${names(newcomers)} share first place at ${after.score}`);
			}
		}
		return { message: `${cat.name}: ${nom.name} 🏆` };
	},

	// Tell everyone's "Up next" bar which category is being presented right now.
	setUpNext: async ({ request }) => {
		const raw = String((await request.formData()).get('category_id') ?? '');
		const id = raw ? Number(raw) : null;
		const { error } = await db()
			.from('oscars_settings')
			.update({ up_next_category_id: id, updated_at: new Date().toISOString() })
			.eq('id', 1);
		if (error) return fail(500, { message: error.message });
		return { message: id ? 'Up next set.' : 'Back to the guessed order.' };
	},

	resetPin: async ({ request }) => {
		const id = String((await request.formData()).get('player_id'));
		const pin = String(randomInt(0, 10000)).padStart(4, '0');
		const { data, error } = await db()
			.from('oscars_players')
			.update({ pin_hash: hashPin(pin) })
			.eq('id', id)
			.select('name')
			.single();
		if (error) return fail(500, { message: error.message });
		return { message: `${data.name}'s new PIN is ${pin}. Tell them; it won't be shown again.` };
	},

	toggleAdmin: async ({ request }) => {
		const id = String((await request.formData()).get('player_id'));
		const { data } = await db().from('oscars_players').select('is_admin').eq('id', id).single();
		await db().from('oscars_players').update({ is_admin: !data?.is_admin }).eq('id', id);
		return { message: 'Updated.' };
	},

	removePlayer: async ({ request, locals }) => {
		const id = String((await request.formData()).get('player_id'));
		if (id === locals.player?.id) return fail(400, { message: "You can't remove yourself." });
		const { error } = await db().from('oscars_players').delete().eq('id', id);
		if (error) return fail(500, { message: error.message });
		return { message: 'Removed.' };
	}
};
