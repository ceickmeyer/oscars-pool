<script lang="ts">
	import { onMount } from 'svelte';
	import { fireConfetti } from '$lib/confetti';
	import { ordinal } from '$lib/scoring';
	import type { Results } from '$lib/server/results';
	import type { Standing } from '$lib/types';

	let { results, rows }: { results: Results; rows: Standing[] } = $props();

	const me = $derived(rows.find((r) => r.isMe));
	const PLACE_COLOR = [
		'var(--color-ayu-gold)',
		'var(--color-ayu-silver)',
		'var(--color-ayu-bronze)'
	];

	// ── Podium: the first three distinct places (ties share a step) ─────────
	const podium = $derived.by(() => {
		const groups: { rank: number; names: string[]; score: number; mine: boolean }[] = [];
		for (const r of rows) {
			if (r.rank > 3) break;
			const g = groups.find((g) => g.rank === r.rank);
			if (g) {
				g.names.push(r.name);
				g.mine ||= r.isMe;
			} else groups.push({ rank: r.rank, names: [r.name], score: r.score, mine: r.isMe });
		}
		return groups.slice(0, 3).map((g, place) => ({ ...g, place }));
	});
	// Display order: 2nd, 1st, 3rd.
	const podiumOrder = $derived(
		[podium[1], podium[0], podium[2]].filter((g): g is (typeof podium)[number] => !!g)
	);
	const HEIGHT = ['h-32', 'h-24', 'h-16'];
	// Podium fills keep their bright metals in both themes (black numbers sit on them).
	const PODIUM_FILL = ['#d6bd78', '#c4c5c9', '#a8794a'];

	// ── Race chart ──────────────────────────────────────────────────────────
	const W = 420;
	const H = 260;
	const PAD = { l: 28, r: 84, t: 10, b: 22 };

	const groupIds = $derived(new Set(rows.map((r) => r.player_id)));
	const series = $derived(results.race.filter((s) => groupIds.has(s.player_id)));
	const highlight = $derived.by(() => {
		const m = new Map<string, string>();
		rows.slice(0, 3).forEach((r, i) => m.set(r.player_id, PLACE_COLOR[i]));
		if (me && !m.has(me.player_id)) m.set(me.player_id, 'var(--color-ayu-red)');
		return m;
	});
	const nSteps = $derived(results.steps.length);
	const maxScore = $derived(Math.max(1, ...series.map((s) => s.scores.at(-1) ?? 0)));
	const x = (i: number) => PAD.l + (i / Math.max(1, nSteps)) * (W - PAD.l - PAD.r);
	const y = (v: number) => PAD.t + (1 - v / maxScore) * (H - PAD.t - PAD.b);
	const path = (scores: number[]) =>
		scores.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
	const yTicks = $derived.by(() => {
		const step = Math.max(1, Math.ceil(maxScore / 4 / 5) * 5);
		const t: number[] = [];
		for (let v = 0; v <= maxScore; v += step) t.push(v);
		return t;
	});
	// End labels for highlighted lines, nudged apart so they don't overlap.
	const labels = $derived.by(() => {
		const ls = series
			.filter((s) => highlight.has(s.player_id))
			.map((s) => ({
				id: s.player_id,
				name: s.name,
				score: s.scores.at(-1)!,
				y: y(s.scores.at(-1)!),
				color: highlight.get(s.player_id)!
			}))
			.sort((a, b) => a.y - b.y);
		for (let i = 1; i < ls.length; i++) ls[i].y = Math.max(ls[i].y, ls[i - 1].y + 15);
		return ls;
	});

	// Tap/hover a point in the night to see where things stood.
	let hover = $state<number | null>(null);
	let svgEl: SVGSVGElement | undefined = $state();
	function onMove(e: PointerEvent) {
		if (!svgEl) return;
		const r = svgEl.getBoundingClientRect();
		const px = ((e.clientX - r.left) / r.width) * W;
		const i = Math.round(((px - PAD.l) / (W - PAD.l - PAD.r)) * nSteps);
		hover = Math.min(nSteps, Math.max(1, i));
	}
	const hoverRows = $derived(
		hover == null
			? []
			: series
					.filter((s) => highlight.has(s.player_id))
					.map((s) => ({
						name: s.name,
						score: s.scores[hover!],
						color: highlight.get(s.player_id)!
					}))
					.sort((a, b) => b.score - a.score)
	);

	onMount(() => {
		if (me?.rank === 1) fireConfetti();
	});
</script>

<section class="mb-8">
	<p class="mb-1 text-center text-xs font-semibold tracking-widest text-ayu-muted uppercase">
		Final results
	</p>
	<h1 class="text-gold-gradient mb-1 text-center text-3xl font-bold">That's a wrap! 🎬</h1>
	{#if me}
		<p class="mb-6 text-center text-sm text-zinc-300">
			You finished <span class="font-bold text-ayu-gold">{ordinal(me.rank)}</span> of {rows.length}
			with {me.score} points.
		</p>
	{/if}

	<!-- Podium -->
	<div class="mx-auto mb-8 flex max-w-md items-end justify-center gap-2">
		{#each podiumOrder as g (g.place)}
			<div class="flex min-w-0 flex-1 flex-col items-center">
				<p
					class="mb-1 w-full truncate text-center text-sm font-semibold {g.mine
						? 'text-ayu-gold'
						: 'text-white'}"
					title={g.names.join(', ')}
				>
					{g.names.length > 2 ? `${g.names[0]} +${g.names.length - 1}` : g.names.join(' & ')}
				</p>
				<p class="mb-1.5 text-xs text-ayu-muted">{g.score} pts</p>
				<div
					class="flex w-full items-start justify-center rounded-t-lg pt-2 text-2xl font-bold text-black {HEIGHT[
						g.place
					]}"
					style="background: linear-gradient(to bottom, {PODIUM_FILL[
						g.place
					]}, color-mix(in srgb, {PODIUM_FILL[
						g.place
					]} 55%, black)); animation: rise 0.6s ease-out {0.3 + (2 - g.place) * 0.35}s both"
				>
					{g.rank}
				</div>
			</div>
		{/each}
	</div>

	<!-- Race chart -->
	{#if nSteps > 1}
		<div class="mb-8 rounded-xl border border-ayu-border bg-ayu-surface p-3">
			<div class="mb-2 flex items-baseline justify-between gap-2">
				<h2 class="text-lg font-bold text-white">The race</h2>
				<p class="truncate text-xs text-ayu-muted">
					{#if hover != null}After <span class="text-zinc-200">{results.steps[hover - 1].name}</span
						>{:else}Tap the chart to scrub through the night{/if}
				</p>
			</div>
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<svg
				bind:this={svgEl}
				viewBox="0 0 {W} {H}"
				class="w-full touch-none select-none"
				onpointermove={onMove}
				onpointerdown={onMove}
				onpointerleave={() => (hover = null)}
			>
				{#each yTicks as t (t)}
					<line
						x1={PAD.l}
						x2={W - PAD.r}
						y1={y(t)}
						y2={y(t)}
						stroke="var(--color-ayu-border)"
						stroke-width="1"
					/>
					<text
						x={PAD.l - 6}
						y={y(t) + 4}
						text-anchor="end"
						font-size="11"
						fill="var(--color-zinc-500)">{t}</text
					>
				{/each}
				<text x={PAD.l} y={H - 6} font-size="11" fill="var(--color-zinc-500)">Start</text>
				<text x={W - PAD.r} y={H - 6} font-size="11" fill="var(--color-zinc-500)" text-anchor="end"
					>{nSteps} categories</text
				>
				{#if hover != null}
					<line
						x1={x(hover)}
						x2={x(hover)}
						y1={PAD.t}
						y2={H - PAD.b}
						stroke="var(--color-zinc-600)"
						stroke-dasharray="3 3"
					/>
				{/if}
				<!-- Everyone else first, faded, so highlighted lines sit on top -->
				{#each series.filter((s) => !highlight.has(s.player_id)) as s (s.player_id)}
					<path
						d={path(s.scores)}
						fill="none"
						stroke="var(--color-zinc-600)"
						stroke-width="1.25"
						opacity="0.5"
					/>
				{/each}
				{#each [...series.filter((s) => highlight.has(s.player_id))].reverse() as s (s.player_id)}
					<path
						d={path(s.scores)}
						fill="none"
						stroke={highlight.get(s.player_id)}
						stroke-width="2.75"
						stroke-linejoin="round"
						stroke-linecap="round"
						class="race-line"
					/>
					{#if hover != null}
						<circle cx={x(hover)} cy={y(s.scores[hover])} r="4" fill={highlight.get(s.player_id)} />
					{/if}
				{/each}
				{#each labels as l (l.id)}
					<text x={W - PAD.r + 6} y={l.y + 4} font-size="12" font-weight="600" fill={l.color}
						>{l.name.length > 9 ? l.name.slice(0, 8) + '…' : l.name} {l.score}</text
					>
				{/each}
			</svg>
			{#if hover != null}
				<div class="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
					{#each hoverRows as h (h.name)}
						<span style="color: {h.color}"
							>{h.name} <span class="font-semibold">{h.score}</span></span
						>
					{/each}
				</div>
			{/if}
		</div>
	{/if}

	<!-- Awards -->
	{#if results.awards.length}
		<h2 class="mb-3 text-xl font-bold text-white">Awards</h2>
		<div class="grid gap-2 sm:grid-cols-2">
			{#each results.awards as a, i (a.title)}
				<div
					class="rounded-xl border border-ayu-border bg-ayu-surface px-4 py-3"
					style="animation: toast-in 0.4s ease-out {0.1 * i}s both"
				>
					<div class="flex items-start gap-3">
						<span class="text-3xl leading-none">{a.emoji}</span>
						<div class="min-w-0">
							<p class="text-xs font-semibold tracking-widest text-ayu-gold uppercase">{a.title}</p>
							<p class="text-xs text-ayu-muted">{a.blurb}</p>
							<p class="mt-1 text-base font-semibold text-white">
								{a.winners.length > 3
									? `${a.winners.slice(0, 3).join(', ')} +${a.winners.length - 3} more`
									: a.winners.join(' & ')}
							</p>
							<p class="text-xs text-zinc-300">{a.detail}</p>
						</div>
					</div>
				</div>
			{/each}
		</div>
	{/if}
</section>

<style>
	@keyframes rise {
		from {
			transform: scaleY(0);
			transform-origin: bottom;
			opacity: 0;
		}
		to {
			transform: scaleY(1);
			transform-origin: bottom;
			opacity: 1;
		}
	}
	.race-line {
		stroke-dasharray: 2000;
		stroke-dashoffset: 2000;
		animation: draw 2.5s ease-out 0.3s forwards;
	}
	@keyframes draw {
		to {
			stroke-dashoffset: 0;
		}
	}
</style>
