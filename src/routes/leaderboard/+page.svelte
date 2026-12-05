<script lang="ts">
	import { flip } from 'svelte/animate';
	import { isComplete, ordinal, pickCeiling, pickScore } from '$lib/scoring';
	import type { CategoryWithNominees, Pick } from '$lib/types';

	let { data } = $props();

	// dles leaderboard chevron (rotated 180° for "down")
	const CHEVRON =
		'M505.752,358.248L271.085,123.582c-8.331-8.331-21.839-8.331-30.17,0L6.248,358.248c-8.331,8.331-8.331,21.839,0,30.17s21.839,8.331,30.17,0L256,168.837l219.582,219.582c8.331,8.331,21.839,8.331,30.17,0S514.083,366.58,505.752,358.248z';

	const me = $derived(data.rows.find((r) => r.isMe));
	const started = $derived(data.announced > 0);

	const myPicks = $derived(new Map(data.myPicks.map((p) => [p.category_id, p])));
	const winnersByCat = $derived.by(() => {
		const m = new Map<number, Set<number>>();
		for (const w of data.winners) {
			if (!m.has(w.category_id)) m.set(w.category_id, new Set());
			m.get(w.category_id)!.add(w.nominee_id);
		}
		return m;
	});
	const catById = $derived(new Map(data.ballot.categories.map((c) => [c.id, c])));

	const upNextCat = $derived(data.upNext ? catById.get(data.upNext.categoryId) : undefined);

	// Announced categories, most recent first (by the latest winner row in each).
	const announcedCats = $derived.by(() => {
		const lastAt = new Map<number, string>();
		for (const w of data.winners) lastAt.set(w.category_id, w.announced_at);
		return [...lastAt.entries()]
			.sort((a, b) => b[1].localeCompare(a[1]))
			.map(([id]) => catById.get(id))
			.filter((c): c is CategoryWithNominees => !!c);
	});
	// Still to come, in (guessed) ceremony order, up-next first.
	const comingCats = $derived(
		data.ballot.categories
			.filter((c) => !winnersByCat.has(c.id) && c.id !== data.upNext?.categoryId)
			.sort((a, b) => a.ceremony_order - b.ceremony_order || a.display_order - b.display_order)
	);

	function nom(cat: CategoryWithNominees, id: number | null | undefined) {
		return cat.nominees.find((n) => n.id === id);
	}

	/** My picks in one category as display chips. */
	function chips(cat: CategoryWithNominees, p: Pick | undefined) {
		if (!p) return [];
		const w = winnersByCat.get(cat.id);
		const hit = (id: number | null) => (w ? id != null && w.has(id) : null);
		if (p.first_id != null && p.first_id === p.second_id)
			return [
				{
					label: 'All in',
					name: nom(cat, p.first_id)?.name ?? '—',
					pts: cat.points_first + cat.points_second,
					hit: hit(p.first_id)
				}
			];
		return [
			{
				label: '1st',
				name: nom(cat, p.first_id)?.name ?? '—',
				pts: cat.points_first,
				hit: hit(p.first_id)
			},
			{
				label: '2nd',
				name: nom(cat, p.second_id)?.name ?? '—',
				pts: cat.points_second,
				hit: hit(p.second_id)
			}
		];
	}

	let showAllComing = $state(false);

	// Categories on my ballot still missing a 1st or 2nd pick.
	const missing = $derived(
		data.player ? data.ballot.categories.filter((c) => !isComplete(myPicks.get(c.id))) : []
	);
</script>

<!-- ── Incomplete ballot warning ──────────────────────────────────────── -->
{#if missing.length}
	<a
		href={data.locked ? `/players/${data.player?.id}` : '/ballot'}
		class="mb-6 block rounded-2xl border-2 border-ayu-red bg-red-950 px-4 py-4 shadow-lg shadow-red-900/40 transition hover:brightness-125"
	>
		<p class="flex items-center gap-2 text-lg font-bold text-white">
			<span class="text-2xl">⚠️</span>
			{data.locked ? 'Your ballot was incomplete' : 'Your ballot is incomplete!'}
		</p>
		<p class="mt-1 text-sm text-red-200">
			{missing.length} of {data.ballot.categories.length}
			{data.ballot.categories.length === 1 ? 'category is' : 'categories are'} missing a pick{data.locked
				? ", so those can't score."
				: '. Empty picks score nothing.'}
		</p>
		<p class="mt-1 truncate text-xs text-red-300/80">
			{missing
				.slice(0, 4)
				.map((c) => c.name)
				.join(' · ')}{missing.length > 4 ? ` · +${missing.length - 4} more` : ''}
		</p>
		{#if !data.locked}
			<span class="mt-3 inline-block rounded-lg bg-ayu-red px-4 py-2 text-sm font-bold text-white"
				>Finish my ballot →</span
			>
		{/if}
	</a>
{/if}

{#snippet pickChips(cat: CategoryWithNominees)}
	{@const p = myPicks.get(cat.id)}
	<div class="flex flex-wrap gap-1.5">
		{#each chips(cat, p) as c (c.label)}
			<span
				class="inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-xs {c.hit === true
					? 'border-ayu-gold bg-ayu-gold/15 text-ayu-gold'
					: c.hit === false
						? 'border-ayu-border text-ayu-muted line-through decoration-ayu-red/60'
						: 'border-ayu-border text-zinc-200'}"
			>
				<span class="font-semibold opacity-70">{c.label}</span>
				{c.name}
				<span class="opacity-60">{c.pts}</span>
			</span>
		{:else}
			<span class="text-xs text-ayu-muted">No picks</span>
		{/each}
		{#if p?.favorite_id != null}
			{@const won = winnersByCat.get(cat.id)?.has(p.favorite_id)}
			<span
				class="inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-xs {won
					? 'border-ayu-red bg-ayu-red/15 text-ayu-red'
					: 'border-ayu-border text-zinc-400'}">♥ {nom(cat, p.favorite_id)?.name}</span
			>
		{/if}
	</div>
{/snippet}

<!-- ── Up next ─────────────────────────────────────────────────────────── -->
{#if upNextCat && data.upNext}
	<section class="mb-6 overflow-hidden rounded-2xl border border-ayu-gold/50 shadow-lg">
		<!-- Red-carpet header -->
		<div class="bg-amber-900 px-4 pt-3 pb-3">
			<div class="mb-1 flex items-center justify-between gap-2">
				<p class="text-xs font-semibold tracking-widest text-[#f3e09c] uppercase">
					{data.upNext.hostSet ? '🎤 Being presented now' : '⏭ Up next (probably)'}
				</p>
				<span class="text-xs text-white/80"
					>{upNextCat.points_first + upNextCat.points_second} pts possible</span
				>
			</div>
			<h2 class="text-xl text-white">{upNextCat.name}</h2>
		</div>

		<!-- Nominees on black, for contrast -->
		<div class="space-y-1.5 bg-ayu-surface p-3">
			{#each upNextCat.nominees as n (n.id)}
				{@const st = data.upNext.stakes.find((s) => s.nominee_id === n.id)}
				{@const mine = st?.players.find((x) => x.isMe)}
				{@const others = st?.players.filter((x) => !x.isMe) ?? []}
				{@const fave = myPicks.get(upNextCat.id)?.favorite_id === n.id}
				<div
					class="rounded-lg px-3 py-2.5 {mine
						? 'bg-ayu-gold/15 ring-1 ring-ayu-gold/70'
						: 'bg-ayu-surface2'}"
				>
					<div class="flex items-center gap-2">
						<div class="min-w-0 flex-1">
							<p class="truncate text-base text-white {mine ? 'font-semibold' : ''}">
								{n.name}{#if fave}<span class="ml-1.5 text-ayu-red">♥</span>{/if}
							</p>
							{#if n.detail}<p class="truncate text-xs text-zinc-400">{n.detail}</p>{/if}
						</div>
						{#if mine}
							<span
								class="shrink-0 rounded-sm bg-ayu-gold px-2.5 py-0.5 text-sm font-semibold text-black"
								>you +{mine.pts}</span
							>
						{/if}
					</div>
					{#if others.length}
						<div class="mt-1.5 flex flex-wrap gap-1">
							{#each others as o (o.name)}
								<span class="rounded-sm bg-black/60 px-2 py-0.5 text-xs text-zinc-100"
									>{o.name} <span class="font-semibold text-ayu-gold">+{o.pts}</span></span
								>
							{/each}
						</div>
					{/if}
				</div>
			{/each}
			{#if !data.locked}
				<p class="px-1 pt-1 text-xs text-zinc-400">
					Everyone else's picks show here once ballots lock.
				</p>
			{/if}
		</div>
	</section>
{:else if data.announced > 0 && data.announced === data.total}
	<section class="mb-6 rounded-2xl border border-ayu-gold/50 bg-amber-900 p-5 text-center">
		<p class="text-3xl">🎬</p>
		<p class="text-lg font-bold text-white">That's a wrap!</p>
		{#if me}<p class="text-sm text-ayu-gold">
				You finished {ordinal(me.rank)} with {me.score} points.
			</p>{/if}
	</section>
{/if}

<!-- ── Standings ───────────────────────────────────────────────────────── -->
<div class="mb-3 flex items-center justify-between gap-3">
	<h1 class="text-xl font-bold text-white">
		Standings
		{#if me}<span class="ml-1 text-sm font-normal text-ayu-muted"
				>you're {ordinal(me.rank)} of {data.rows.length}</span
			>{/if}
	</h1>
	{#if data.hasFriends}
		<div class="flex rounded-sm border border-ayu-border bg-ayu-surface p-0.5 text-xs">
			<a
				href="?view=friends"
				data-sveltekit-noscroll
				class="rounded-sm px-3 py-1 {data.view === 'friends'
					? 'bg-ayu-gold font-semibold text-ayu-bg'
					: 'text-ayu-muted hover:text-white'}">Friends</a
			>
			<a
				href="?view=all"
				data-sveltekit-noscroll
				class="rounded-sm px-3 py-1 {data.view === 'all'
					? 'bg-ayu-gold font-semibold text-ayu-bg'
					: 'text-ayu-muted hover:text-white'}">Everyone</a
			>
		</div>
	{/if}
</div>

{#if !data.hasFriends && data.totalPlayers > 3}
	<a
		href="/friends"
		class="mb-4 block rounded-xl border border-ayu-blue/30 bg-ayu-blue/10 px-4 py-2.5 text-xs text-ayu-blue hover:bg-ayu-blue/20"
	>
		👀 Pick your friends, and the board shows just them →
	</a>
{/if}

<div class="mb-2 overflow-hidden rounded-xl border border-ayu-border bg-ayu-surface">
	<div
		class="flex items-center gap-3 border-b border-ayu-border px-4 py-2 text-xs font-semibold tracking-widest text-ayu-muted uppercase"
	>
		<span class="w-6 text-center">#</span>
		{#if started}<span class="-ml-2 w-4"></span>{/if}
		<span class="flex-1">Player</span>
		{#if started}
			<span class="w-12 text-right" title="Points from the latest category">Last</span>
		{:else}
			<span class="w-16 text-right">Ballot</span>
		{/if}
		<span class="w-12 text-right">Pts</span>
	</div>
	{#each data.rows as row, i (row.player_id)}
		<div
			animate:flip={{ duration: 500 }}
			class="flex items-center gap-3 border-b border-ayu-border/50 px-4 py-2.5 last:border-0 {row.isMe
				? 'bg-ayu-gold/10'
				: ''}"
		>
			<span
				class="w-6 text-center text-sm {row.rank === 1 && started
					? 'font-bold text-ayu-gold'
					: 'text-ayu-muted'}">{row.rank}</span
			>
			{#if started}
				<!-- Movement since the latest winner (dles chevrons) -->
				<span
					class="-ml-2 flex w-4 shrink-0 items-center justify-center"
					title={row.movement
						? `${row.movement > 0 ? 'Up' : 'Down'} ${Math.abs(row.movement)}`
						: 'No change'}
				>
					{#if row.movement !== null && row.movement > 0}
						<svg
							class="h-3 w-3"
							style="color: var(--color-ayu-green)"
							fill="currentColor"
							viewBox="0 0 512 512"
							aria-label="Moved up"
						>
							<path stroke="currentColor" stroke-width="40" stroke-linejoin="round" d={CHEVRON} />
						</svg>
					{:else if row.movement !== null && row.movement < 0}
						<svg
							class="h-3 w-3 rotate-180"
							style="color: var(--color-ayu-red)"
							fill="currentColor"
							viewBox="0 0 512 512"
							aria-label="Moved down"
						>
							<path stroke="currentColor" stroke-width="40" stroke-linejoin="round" d={CHEVRON} />
						</svg>
					{:else if row.movement === 0}
						<svg
							class="h-3 w-3"
							style="color: var(--color-ayu-muted)"
							fill="currentColor"
							viewBox="0 0 52 52"
							aria-label="No change"
						>
							<path
								d="M50,27.5c0,0.8-0.7,1.5-1.5,1.5h-45C2.7,29,2,28.3,2,27.5v-3C2,23.7,2.7,23,3.5,23h45c0.8,0,1.5,0.7,1.5,1.5V27.5z"
							/>
						</svg>
					{/if}
				</span>
			{/if}
			<a
				href="/players/{row.player_id}"
				class="min-w-0 flex-1 truncate text-sm hover:underline"
				style="color: {row.isMe ? 'var(--color-ayu-gold)' : 'var(--color-zinc-100)'}"
			>
				{row.name}{#if row.isMe}<span class="text-ayu-muted"> (you)</span>{/if}
				{#if row.favoritesWon > 0}
					<span class="ml-1 text-xs text-ayu-red" title="Personal picks that won"
						>♥{row.favoritesWon}</span
					>
				{/if}
			</a>
			{#if started}
				<span
					class="w-12 text-right text-xs font-semibold {row.lastDelta
						? 'text-ayu-green'
						: 'text-ayu-muted'}">{row.lastDelta ? `+${row.lastDelta}` : '—'}</span
				>
			{:else}
				<span
					class="w-16 text-right text-xs {row.complete === data.total
						? 'font-semibold text-ayu-green'
						: 'text-ayu-muted'}"
					>{row.complete === data.total ? '✓ in' : `${row.complete}/${data.total}`}</span
				>
			{/if}
			<span class="w-12 text-right text-base font-semibold text-white tabular-nums"
				>{row.score}</span
			>
		</div>
	{/each}
</div>
{#if started}
	<p class="mb-8 text-center text-xs text-ayu-muted">
		{data.announced} of {data.total} announced · arrows show movement from the latest winner
	</p>
{:else}
	<div class="mb-8"></div>
{/if}

<!-- ── Your scorecard ──────────────────────────────────────────────────── -->
{#if data.player}
	<div class="mb-3 flex items-end justify-between">
		<h2 class="text-xl font-bold text-white">Your ballot</h2>
		{#if me}<p class="text-xs text-ayu-muted">
				<span class="font-mono font-bold text-ayu-gold">{me.score}</span> so far
			</p>{/if}
	</div>

	{#if announcedCats.length}
		<p class="mb-2 text-xs font-semibold tracking-widest text-ayu-muted uppercase">Announced</p>
		<div class="mb-6 space-y-2">
			{#each announcedCats as cat (cat.id)}
				{@const w = winnersByCat.get(cat.id)}
				{@const pts = pickScore(cat, myPicks.get(cat.id), w)}
				{@const gr = data.groupResults[cat.id]}
				<div
					class="rounded-xl border bg-ayu-surface px-4 py-3 {pts > 0
						? 'border-ayu-gold/40'
						: 'border-ayu-border'}"
				>
					<div class="mb-1 flex items-start justify-between gap-2">
						<div class="min-w-0">
							<p class="text-sm font-semibold text-white">{cat.name}</p>
							<p class="text-xs text-ayu-gold">
								🏆 {cat.nominees
									.filter((n) => w?.has(n.id))
									.map((n) => n.name)
									.join(' & ')}
							</p>
						</div>
						<span
							class="shrink-0 rounded-sm px-2.5 py-0.5 text-sm font-bold {pts > 0
								? 'bg-ayu-gold text-ayu-bg'
								: 'bg-ayu-surface2 text-ayu-muted'}">+{pts}</span
						>
					</div>
					{@render pickChips(cat)}
					{#if gr && data.locked}
						<p class="mt-1.5 text-xs text-ayu-muted">
							{gr.scored} of {gr.of}{data.view === 'friends' ? ' in your group' : ''} scored here
						</p>
					{/if}
				</div>
			{/each}
		</div>
	{/if}

	{#if comingCats.length}
		<p class="mb-2 text-xs font-semibold tracking-widest text-ayu-muted uppercase">
			Still to come <span class="normal-case">(likely order)</span>
		</p>
		<div class="space-y-2">
			{#each showAllComing ? comingCats : comingCats.slice(0, 5) as cat (cat.id)}
				<div class="rounded-xl border border-ayu-border bg-ayu-surface/60 px-4 py-3">
					<div class="mb-1.5 flex items-center justify-between gap-2">
						<p class="text-sm font-semibold text-zinc-200">{cat.name}</p>
						<span class="shrink-0 text-xs text-ayu-muted"
							>up to {pickCeiling(cat, myPicks.get(cat.id))}</span
						>
					</div>
					{@render pickChips(cat)}
				</div>
			{/each}
		</div>
		{#if comingCats.length > 5}
			<button
				onclick={() => (showAllComing = !showAllComing)}
				class="mt-2 w-full rounded-lg py-2 text-xs text-ayu-blue hover:bg-ayu-surface"
			>
				{showAllComing ? 'Show less' : `Show all ${comingCats.length} →`}
			</button>
		{/if}
	{/if}
{/if}
