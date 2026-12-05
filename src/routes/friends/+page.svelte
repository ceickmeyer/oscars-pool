<script lang="ts">
	import { enhance } from '$app/forms';

	let { data, form } = $props();

	let query = $state('');
	let chosen = $state(new Set(data.rivalIds));
	let saving = $state(false);

	const shown = $derived(
		data.others.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()))
	);

	function toggle(id: string) {
		const next = new Set(chosen);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		chosen = next;
	}
</script>

<h1 class="mb-1 text-2xl font-bold text-white">Pick your friends</h1>
<p class="mb-5 text-sm text-ayu-muted">
	Your leaderboard shows you and these people. Everyone else still plays; you just won't see them
	unless you switch to Everyone. Saved to your account, so it follows you to any device.
</p>

<form
	method="POST"
	use:enhance={() => {
		saving = true;
		return async ({ update }) => {
			await update();
			saving = false;
		};
	}}
>
	<input
		bind:value={query}
		placeholder="Search players…"
		aria-label="Search players"
		class="mb-3 w-full rounded-lg border border-ayu-border bg-ayu-surface px-4 py-2.5 text-sm text-white placeholder-ayu-muted focus:border-ayu-gold focus:outline-none"
	/>

	<div class="mb-3 flex items-center justify-between text-xs">
		<span class="text-ayu-muted">{chosen.size} selected</span>
		<span class="flex gap-3">
			<button
				type="button"
				class="text-ayu-blue"
				onclick={() => (chosen = new Set(data.others.map((p) => p.id)))}>All</button
			>
			<button
				type="button"
				class="text-ayu-muted hover:text-white"
				onclick={() => (chosen = new Set())}>None</button
			>
		</span>
	</div>

	{#if data.others.length === 0}
		<p class="py-10 text-center text-sm text-ayu-muted">
			Nobody else has joined yet. Send them the link!
		</p>
	{/if}

	<div class="overflow-hidden rounded-xl border border-ayu-border bg-ayu-surface">
		{#each data.others as p (p.id)}
			<label
				class="flex cursor-pointer items-center gap-3 border-b border-ayu-border/50 px-4 py-3 last:border-0 hover:bg-ayu-surface2 {shown.includes(
					p
				)
					? ''
					: 'hidden'}"
			>
				<input
					type="checkbox"
					name="rival"
					value={p.id}
					checked={chosen.has(p.id)}
					onchange={() => toggle(p.id)}
					class="h-5 w-5 rounded border-ayu-border bg-ayu-bg text-ayu-gold focus:ring-ayu-gold"
				/>
				<span class="text-sm text-white">{p.name}</span>
			</label>
		{/each}
	</div>

	{#if form?.message}<p class="mt-3 text-sm text-ayu-red">{form.message}</p>{/if}

	<button
		disabled={saving}
		class="sticky bottom-20 mt-5 w-full rounded-lg bg-ayu-gold py-3 font-bold text-ayu-bg shadow-lg transition hover:brightness-110 disabled:opacity-50"
	>
		{saving ? 'Saving…' : 'Save friends'}
	</button>
</form>
