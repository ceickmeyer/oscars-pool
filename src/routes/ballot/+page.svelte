<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { sounds } from '$lib/sounds';
	import { fireConfetti } from '$lib/confetti';
	import { isComplete, pickScore } from '$lib/scoring';
	import type { CategoryWithNominees, Pick } from '$lib/types';

	let { data } = $props();

	type Slot = 'first_id' | 'second_id' | 'favorite_id';

	// Local copy so taps feel instant; seeded once from the server, then the
	// server is told about every change (it stays the source of truth).
	let picks = $state<Record<number, Pick>>(
		Object.fromEntries(data.myPicks.map((p) => [p.category_id, { ...p }]))
	);
	let saving = $state<Record<number, 'saving' | 'saved' | 'error' | 'locked'>>({});
	let openInfo = $state<number | null>(null);

	const locked = $derived(data.locked);

	// Once locked, show exactly what the server has (a tap that lost the race
	// against the lock shouldn't keep looking like a pick).
	$effect(() => {
		if (data.locked) picks = Object.fromEntries(data.myPicks.map((p) => [p.category_id, { ...p }]));
	});
	const categories = $derived(data.ballot.categories);
	const completeCount = $derived(categories.filter((c) => isComplete(picks[c.id])).length);
	const favoriteCount = $derived(categories.filter((c) => picks[c.id]?.favorite_id != null).length);
	const winnersByCat = $derived.by(() => {
		const m = new Map<number, Set<number>>();
		for (const w of data.winners) {
			if (!m.has(w.category_id)) m.set(w.category_id, new Set());
			m.get(w.category_id)!.add(w.nominee_id);
		}
		return m;
	});
	const myScore = $derived(
		categories.reduce((s, c) => s + pickScore(c, picks[c.id], winnersByCat.get(c.id)), 0)
	);

	let submitting = $state(false);
	let submitError = $state('');
	const submitted = $derived(data.player?.submitted ?? false);

	async function submitBallot() {
		submitting = true;
		submitError = '';
		// Let any in-flight autosave land first.
		while (Object.values(inflight).includes(true)) await new Promise((r) => setTimeout(r, 100));
		const res = await fetch('/api/submit', { method: 'POST' });
		if (!res.ok) {
			submitError = (await res.json().catch(() => null))?.message ?? 'Could not submit. Try again.';
			submitting = false;
			return;
		}
		sounds.finished();
		fireConfetti();
		await invalidateAll();
		await goto('/leaderboard');
	}

	// One request per category at a time, always sending the latest state:
	// otherwise two quick taps on a slow phone network can land out of order
	// and the older pick overwrites the newer one on the server.
	const inflight: Record<number, boolean> = {};
	const dirty: Record<number, boolean> = {};

	async function save(catId: number) {
		if (inflight[catId]) {
			dirty[catId] = true;
			return;
		}
		inflight[catId] = true;
		saving[catId] = 'saving';
		try {
			do {
				dirty[catId] = false;
				const res = await fetch('/api/picks', {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify(picks[catId])
				});
				if (res.status === 423) {
					// Locked while they were picking: show the locked ballot as saved.
					saving[catId] = 'locked';
					await invalidateAll();
					return;
				}
				if (!res.ok) throw new Error();
			} while (dirty[catId]);
			saving[catId] = 'saved';
		} catch {
			saving[catId] = 'error';
		} finally {
			inflight[catId] = false;
		}
	}

	function toggle(cat: CategoryWithNominees, nomineeId: number, slot: Slot) {
		if (locked || !data.player) return;
		const cur = picks[cat.id] ?? {
			category_id: cat.id,
			first_id: null,
			second_id: null,
			favorite_id: null
		};
		const next = { ...cur, [slot]: cur[slot] === nomineeId ? null : nomineeId };
		picks[cat.id] = next;
		if (slot !== 'favorite_id' && isComplete(next) && !isComplete(cur)) sounds.submit();
		save(cat.id);
	}

	function nomineeName(cat: CategoryWithNominees, id: number | null) {
		return cat.nominees.find((n) => n.id === id)?.name ?? '';
	}

	function summary(cat: CategoryWithNominees) {
		const p = picks[cat.id];
		const a = p?.first_id ?? null;
		const b = p?.second_id ?? null;
		if (a == null && b == null)
			return `Pick a 1st (${cat.points_first}) and a 2nd (${cat.points_second}). Same nominee twice = all in.`;
		if (a != null && a === b)
			return `All in on ${nomineeName(cat, a)}: ${cat.points_first + cat.points_second} if it wins, 0 if not.`;
		if (a != null && b != null)
			return `${cat.points_first} if ${nomineeName(cat, a)} wins · ${cat.points_second} if ${nomineeName(cat, b)} wins.`;
		return a == null ? 'Still need a 1st pick.' : 'Still need a 2nd pick (can be the same one).';
	}

	function firstIncomplete() {
		const c = categories.find((c) => !isComplete(picks[c.id]));
		if (c)
			document
				.getElementById(`cat-${c.id}`)
				?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}

	const btn =
		'flex h-9 min-w-11 items-center justify-center rounded-lg border text-xs font-bold transition';
</script>

<!-- Progress -->
<div
	class="sticky top-[57px] z-30 -mx-4 mb-6 border-b border-ayu-border bg-ayu-bg/95 px-4 py-3 backdrop-blur-sm"
>
	<div class="mb-1.5 flex items-center justify-between gap-3 text-xs">
		{#if locked}
			<span class="font-semibold text-ayu-purple"
				>🔒 Locked · your score: <span class="text-ayu-gold">{myScore}</span></span
			>
		{:else}
			<span class="text-zinc-300">
				<span class="font-bold text-white">{completeCount}</span> of {categories.length} complete
				{#if favoriteCount}<span class="ml-2 text-ayu-red">♥ {favoriteCount}</span>{/if}
			</span>
			{#if completeCount < categories.length}
				<button onclick={firstIncomplete} class="text-ayu-blue hover:underline">Next empty ↓</button
				>
			{:else}
				<span class="font-semibold text-ayu-green">✓ Ballot complete</span>
			{/if}
		{/if}
	</div>
	<div class="h-1.5 overflow-hidden rounded-full bg-ayu-surface2">
		<div
			class="h-full rounded-full transition-all duration-500 {completeCount === categories.length
				? 'bg-ayu-green'
				: 'bg-ayu-gold'}"
			style="width: {(completeCount / Math.max(1, categories.length)) * 100}%"
		></div>
	</div>
</div>

{#if submitted && !locked}
	<a
		href="/leaderboard"
		class="mb-6 flex items-center justify-between rounded-xl border border-ayu-green/40 bg-green-900 px-4 py-3 text-sm"
	>
		<span class="text-white"
			>✓ Ballot submitted. <span class="text-zinc-300">You can change picks until lock.</span></span
		>
		<span class="shrink-0 font-semibold text-ayu-green">Leaderboard →</span>
	</a>
{/if}

{#if !locked && !submitted}
	<p class="mb-6 text-sm text-zinc-400">
		Every category gets a <span class="font-semibold text-ayu-gold">1st</span> pick and a
		<span class="font-semibold text-ayu-silver">2nd</span> pick. Split them to hedge, or put both on
		the same nominee to go all in. <span class="text-ayu-red">♥</span> is your personal pick: no points,
		just for fun. Everything saves as you tap.
	</p>
{/if}

{#each data.ballot.sections as section (section.id)}
	<section class="mb-10">
		<h2 class="mb-1 text-lg font-bold text-white">{section.title}</h2>
		{#if section.description}<p class="mb-4 text-sm text-ayu-muted">{section.description}</p>{/if}

		<div class="space-y-4">
			{#each section.categories as cat (cat.id)}
				{@const p = picks[cat.id]}
				{@const winners = winnersByCat.get(cat.id)}
				{@const earned = pickScore(cat, p, winners)}
				<div
					id="cat-{cat.id}"
					class="scroll-mt-32 rounded-xl border bg-ayu-surface p-4 {isComplete(p)
						? 'border-ayu-border'
						: locked
							? 'border-ayu-border'
							: 'border-ayu-gold/30'}"
				>
					<div class="mb-3 flex items-start justify-between gap-3">
						<div class="min-w-0">
							<h3 class="font-semibold text-white">
								{cat.name}
								{#if cat.description}
									<button
										onclick={() => (openInfo = openInfo === cat.id ? null : cat.id)}
										class="ml-1 text-xs text-ayu-muted hover:text-ayu-blue"
										aria-label="About this category">ⓘ</button
									>
								{/if}
							</h3>
							<p class="text-xs text-ayu-muted">
								{cat.points_first + cat.points_second} points possible
							</p>
						</div>
						<div class="shrink-0 text-right text-xs">
							{#if winners}
								<span
									class="rounded-sm px-2 py-0.5 font-bold {earned > 0
										? 'bg-ayu-gold text-ayu-bg'
										: 'bg-ayu-surface2 text-ayu-muted'}">+{earned}</span
								>
							{:else if saving[cat.id] === 'saving'}
								<span class="text-ayu-muted">Saving…</span>
							{:else if saving[cat.id] === 'saved'}
								<span class="text-ayu-green">✓ Saved</span>
							{:else if saving[cat.id] === 'locked'}
								<span class="text-ayu-red">Locked, last tap not saved</span>
							{:else if saving[cat.id] === 'error'}
								<button onclick={() => save(cat.id)} class="text-ayu-red">Retry ↻</button>
							{/if}
						</div>
					</div>

					{#if openInfo === cat.id && cat.description}
						<p class="mb-3 rounded-lg bg-ayu-bg p-3 text-xs leading-relaxed text-zinc-400">
							{cat.description}
						</p>
					{/if}

					<div class="divide-y divide-ayu-border/60">
						{#each cat.nominees as n (n.id)}
							{@const won = winners?.has(n.id)}
							{@const isFirst = p?.first_id === n.id}
							{@const isSecond = p?.second_id === n.id}
							{@const isFave = p?.favorite_id === n.id}
							<div class="flex items-center gap-2 py-2">
								<div class="min-w-0 flex-1">
									<p class="text-sm leading-tight {won ? 'font-bold text-ayu-gold' : 'text-white'}">
										{#if won}🏆{/if}
										{n.name}
									</p>
									{#if n.detail}<p class="truncate text-xs text-ayu-muted">{n.detail}</p>{/if}
								</div>
								<button
									disabled={locked}
									onclick={() => toggle(cat, n.id, 'first_id')}
									aria-pressed={isFirst}
									aria-label="1st pick: {n.name}"
									class="{btn} {isFirst
										? 'pop border-ayu-gold bg-ayu-gold text-ayu-bg'
										: 'border-ayu-border text-ayu-muted hover:border-ayu-gold hover:text-ayu-gold'} disabled:cursor-default"
								>
									{isFirst ? cat.points_first : '1st'}
								</button>
								<button
									disabled={locked}
									onclick={() => toggle(cat, n.id, 'second_id')}
									aria-pressed={isSecond}
									aria-label="2nd pick: {n.name}"
									class="{btn} {isSecond
										? 'pop border-ayu-silver bg-ayu-silver text-ayu-bg'
										: 'border-ayu-border text-ayu-muted hover:border-ayu-silver hover:text-ayu-silver'} disabled:cursor-default"
								>
									{isSecond ? cat.points_second : '2nd'}
								</button>
								<button
									disabled={locked}
									onclick={() => toggle(cat, n.id, 'favorite_id')}
									aria-pressed={isFave}
									aria-label="Personal pick: {n.name}"
									class="{btn} {isFave
										? 'pop border-ayu-red bg-ayu-red/20 text-ayu-red'
										: 'border-ayu-border text-ayu-muted hover:border-ayu-red hover:text-ayu-red'} disabled:cursor-default"
								>
									♥
								</button>
							</div>
						{/each}
					</div>

					<p
						class="mt-3 border-t border-ayu-border pt-3 text-xs {isComplete(p)
							? 'text-zinc-400'
							: 'text-ayu-gold'}"
					>
						{summary(cat)}
					</p>
				</div>
			{/each}
		</div>
	</section>
{/each}

{#if !locked && !submitted}
	<div class="mt-2 rounded-2xl border border-ayu-border bg-ayu-surface p-5 text-center">
		{#if completeCount === categories.length}
			<p class="mb-1 text-lg font-bold text-white">All {categories.length} categories picked 🎉</p>
			<p class="mb-4 text-sm text-ayu-muted">
				Submit to see the leaderboard. You can still change picks until ballots lock.
			</p>
		{:else}
			<p class="mb-1 font-semibold text-white">
				{categories.length - completeCount} categor{categories.length - completeCount === 1
					? 'y'
					: 'ies'} still need a 1st and 2nd pick
			</p>
			<button onclick={firstIncomplete} class="mb-4 text-sm text-ayu-blue hover:underline"
				>Take me there ↑</button
			>
		{/if}
		<button
			onclick={submitBallot}
			disabled={completeCount < categories.length || submitting}
			class="w-full rounded-xl bg-ayu-gold py-3.5 text-lg font-bold text-ayu-bg transition hover:brightness-110 disabled:opacity-30"
		>
			{submitting ? 'Submitting…' : 'Submit ballot'}
		</button>
		{#if submitError}<p class="mt-2 text-xs text-ayu-red">{submitError}</p>{/if}
	</div>
{/if}
