<script lang="ts">
	import { pickScore } from '$lib/scoring';

	let { data } = $props();

	const picks = $derived(new Map(data.picks.map((p) => [p.category_id, p])));
	const winnersByCat = $derived.by(() => {
		const m = new Map<number, Set<number>>();
		for (const w of data.winners) {
			if (!m.has(w.category_id)) m.set(w.category_id, new Set());
			m.get(w.category_id)!.add(w.nominee_id);
		}
		return m;
	});
	const total = $derived(
		data.ballot.categories.reduce(
			(s, c) => s + pickScore(c, picks.get(c.id), winnersByCat.get(c.id)),
			0
		)
	);
	const lockText = $derived(
		data.settings.lock_at
			? new Date(data.settings.lock_at).toLocaleString('en-US', {
					weekday: 'short',
					month: 'short',
					day: 'numeric',
					hour: 'numeric',
					minute: '2-digit'
				})
			: 'the host locks them'
	);
</script>

<div class="mb-6 flex items-end justify-between gap-3">
	<div>
		<a href="/leaderboard" class="text-xs text-ayu-muted hover:text-white">← Leaderboard</a>
		<h1 class="text-2xl font-bold text-white">{data.isMe ? 'My picks' : data.target.name}</h1>
	</div>
	{#if data.canSee}
		<p class="text-right">
			<span class="font-mono text-2xl font-bold text-ayu-gold">{total}</span>
			<span class="block text-xs text-ayu-muted">points</span>
		</p>
	{/if}
</div>

{#if !data.canSee}
	<div class="rounded-xl border border-ayu-border bg-ayu-surface py-16 text-center">
		<p class="mb-3 text-5xl">🤫</p>
		<p class="text-sm text-zinc-300">{data.target.name}'s picks are secret until ballots lock.</p>
		<p class="mt-1 text-xs text-ayu-muted">They'll show up here at {lockText}.</p>
	</div>
{:else}
	<div class="space-y-2">
		{#each data.ballot.categories as cat (cat.id)}
			{@const p = picks.get(cat.id)}
			{@const winners = winnersByCat.get(cat.id)}
			{@const pts = pickScore(cat, p, winners)}
			{@const name = (id: number | null | undefined) =>
				cat.nominees.find((n) => n.id === id)?.name ?? '—'}
			{@const cls = (id: number | null | undefined) =>
				!winners
					? 'text-white'
					: id != null && winners.has(id)
						? 'font-bold text-ayu-gold'
						: 'text-ayu-muted line-through'}
			<div class="rounded-xl border border-ayu-border bg-ayu-surface px-4 py-3">
				<div class="mb-1.5 flex items-center justify-between gap-2">
					<p class="text-sm font-semibold text-white">{cat.name}</p>
					{#if winners}
						<span
							class="rounded-sm px-2 py-0.5 text-xs font-bold {pts > 0
								? 'bg-ayu-gold text-ayu-bg'
								: 'bg-ayu-surface2 text-ayu-muted'}">+{pts}</span
						>
					{/if}
				</div>
				{#if p?.first_id != null && p.first_id === p.second_id}
					<p class="text-xs">
						<span class="text-ayu-muted">All in ({cat.points_first + cat.points_second}):</span>
						<span class={cls(p.first_id)}>{name(p.first_id)}</span>
					</p>
				{:else}
					<p class="text-xs">
						<span class="text-ayu-muted">1st ({cat.points_first}):</span>
						<span class={cls(p?.first_id)}>{name(p?.first_id)}</span>
					</p>
					<p class="text-xs">
						<span class="text-ayu-muted">2nd ({cat.points_second}):</span>
						<span class={cls(p?.second_id)}>{name(p?.second_id)}</span>
					</p>
				{/if}
				{#if p?.favorite_id != null}
					<p class="text-xs">
						<span class="text-ayu-red">♥</span>
						<span class={winners?.has(p.favorite_id) ? 'text-ayu-red' : 'text-zinc-400'}
							>{name(p.favorite_id)}</span
						>
					</p>
				{/if}
				{#if winners && ![p?.first_id, p?.second_id].some((id) => id != null && winners.has(id))}
					<p class="mt-1 text-xs text-ayu-muted">
						🏆 {cat.nominees
							.filter((n) => winners.has(n.id))
							.map((n) => n.name)
							.join(' & ')}
					</p>
				{/if}
			</div>
		{/each}
	</div>
{/if}
