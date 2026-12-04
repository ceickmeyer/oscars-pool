<script lang="ts">
	import { enhance } from '$app/forms';

	let { data, form } = $props();

	let tab = $state<'winners' | 'settings' | 'players'>('winners');
	let hideAnnounced = $state(false);
	let busy = $state<string | null>(null);

	const winnersByCat = $derived.by(() => {
		const m = new Map<number, Set<number>>();
		for (const w of data.winners) {
			if (!m.has(w.category_id)) m.set(w.category_id, new Set());
			m.get(w.category_id)!.add(w.nominee_id);
		}
		return m;
	});

	// datetime-local works in the browser's time zone; the hidden field sends ISO.
	function toLocalInput(iso: string | null) {
		if (!iso) return '';
		const d = new Date(iso);
		const pad = (n: number) => String(n).padStart(2, '0');
		return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
	}
	let lockLocal = $state(toLocalInput(data.settings.lock_at));
	const lockIso = $derived(lockLocal ? new Date(lockLocal).toISOString() : '');

	// Winners screen runs in (guessed) ceremony order.
	const ordered = $derived(
		[...data.ballot.categories].sort(
			(a, b) => a.ceremony_order - b.ceremony_order || a.display_order - b.display_order
		)
	);

	const tabs = [
		{ id: 'winners', label: '🏆 Winners' },
		{ id: 'settings', label: '🔒 Lock' },
		{ id: 'players', label: '👥 Players' }
	] as const;

	function busyEnhance(key: string) {
		return () => {
			busy = key;
			return async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => {
				await update({ reset: false });
				busy = null;
			};
		};
	}
</script>

<h1 class="mb-4 text-2xl font-bold text-white">Host</h1>

<div class="mb-5 flex gap-1 rounded-sm border border-ayu-border bg-ayu-surface p-0.5 text-xs">
	{#each tabs as t (t.id)}
		<button
			onclick={() => (tab = t.id)}
			class="flex-1 rounded-sm px-3 py-1.5 {tab === t.id
				? 'bg-ayu-gold font-semibold text-ayu-bg'
				: 'text-ayu-muted hover:text-white'}">{t.label}</button
		>
	{/each}
</div>

{#if form?.message}
	<p
		class="mb-4 rounded-lg border border-ayu-border bg-ayu-surface px-4 py-2 text-sm text-white"
		role="status"
	>
		{form.message}
	</p>
{/if}

{#if tab === 'winners'}
	<div class="mb-4 flex items-center justify-between text-xs">
		<span class="text-ayu-muted">
			{winnersByCat.size} of {data.categoryCount} announced · tap a nominee to mark it, tap again to undo
		</span>
		<label class="flex items-center gap-1.5 text-zinc-400">
			<input type="checkbox" bind:checked={hideAnnounced} class="rounded bg-ayu-bg text-ayu-gold" />
			Hide done
		</label>
	</div>
	{#if !data.locked}
		<p
			class="mb-4 rounded-lg border border-ayu-purple/30 bg-ayu-purple/10 px-4 py-2 text-xs text-ayu-purple"
		>
			Ballots aren't locked yet. Marking a winner now is fine for testing, but players can still
			change picks.
		</p>
	{/if}
	<div class="space-y-4">
		{#each ordered as cat (cat.id)}
			{@const winners = winnersByCat.get(cat.id)}
			{#if !(hideAnnounced && winners)}
				{@const isNext = cat.id === data.upNextId}
				<div
					class="rounded-xl border bg-ayu-surface p-4 {isNext
						? 'border-ayu-gold ring-2 ring-ayu-gold/40'
						: winners
							? 'border-ayu-gold/40'
							: 'border-ayu-border'}"
				>
					<div class="mb-3 flex items-center justify-between gap-2">
						{#if isNext}
							<span class="text-xs font-bold tracking-widest text-ayu-gold uppercase"
								>{data.upNextIsOverride ? '🎤 Presenting now' : '⏭ Up next (guess)'}</span
							>
							{#if data.upNextIsOverride}
								<form method="POST" action="?/setUpNext" use:enhance={busyEnhance('next')}>
									<input type="hidden" name="category_id" value="" />
									<button class="text-xs text-ayu-muted hover:text-white">clear</button>
								</form>
							{/if}
						{:else if !winners}
							<span></span>
							<form method="POST" action="?/setUpNext" use:enhance={busyEnhance('next')}>
								<input type="hidden" name="category_id" value={cat.id} />
								<button
									disabled={busy !== null}
									class="rounded-sm border border-ayu-border px-2.5 py-0.5 text-xs text-ayu-muted hover:border-ayu-gold hover:text-ayu-gold"
									>🎤 Presenting now</button
								>
							</form>
						{/if}
					</div>
					<p class="mb-3 font-semibold text-white">
						{cat.name}
						<span class="text-xs font-normal text-ayu-muted"
							>{cat.points_first}/{cat.points_second}</span
						>
					</p>
					<div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
						{#each cat.nominees as n (n.id)}
							{@const won = winners?.has(n.id)}
							{@const c = data.counts[n.id]}
							<form
								method="POST"
								action="?/toggleWinner"
								use:enhance={({ cancel }) => {
									const others = cat.nominees.filter((x) => winners?.has(x.id) && x.id !== n.id);
									if (won && !confirm(`Un-mark ${n.name} as the ${cat.name} winner?`))
										return cancel();
									if (
										!won &&
										others.length &&
										!confirm(
											`${cat.name} already has a winner: ${others.map((x) => x.name).join(', ')}.\n\nMark ${n.name} as a TIE (both score)?\n\nIf the first one was a mis-tap, cancel and tap it to un-mark it.`
										)
									)
										return cancel();
									return busyEnhance(`w${n.id}`)();
								}}
							>
								<input type="hidden" name="category_id" value={cat.id} />
								<input type="hidden" name="nominee_id" value={n.id} />
								<button
									disabled={busy !== null}
									class="w-full rounded-lg border px-3 py-3 text-left transition disabled:opacity-60 {won
										? 'border-ayu-gold bg-ayu-gold text-ayu-bg'
										: 'border-ayu-border bg-ayu-bg text-white hover:border-ayu-gold'}"
								>
									<span class="block text-sm font-semibold">{won ? '🏆 ' : ''}{n.name}</span>
									<span class="block text-xs opacity-70">
										{n.detail ?? ''}{n.detail ? ' · ' : ''}{c?.first ?? 0}× 1st · {c?.second ?? 0}×
										2nd · ♥{c?.fave ?? 0}
									</span>
								</button>
							</form>
						{/each}
					</div>
				</div>
			{/if}
		{/each}
	</div>
{:else if tab === 'settings'}
	<div class="space-y-5">
		<form
			method="POST"
			action="?/settings"
			use:enhance={busyEnhance('settings')}
			class="rounded-xl border border-ayu-border bg-ayu-surface p-5"
		>
			<label class="mb-4 block">
				<span class="mb-1 block text-xs font-semibold text-ayu-muted">Title</span>
				<input
					name="ceremony_title"
					value={data.settings.ceremony_title}
					class="w-full rounded-lg border border-ayu-border bg-ayu-bg px-3 py-2 text-sm text-white focus:border-ayu-gold focus:outline-none"
				/>
			</label>
			<label class="mb-4 block">
				<span class="mb-1 block text-xs font-semibold text-ayu-muted"
					>Ballots lock at (your time zone)</span
				>
				<input
					type="datetime-local"
					bind:value={lockLocal}
					class="w-full rounded-lg border border-ayu-border bg-ayu-bg px-3 py-2 text-sm text-white focus:border-ayu-gold focus:outline-none"
				/>
				<input type="hidden" name="lock_at" value={lockIso} />
				<span class="mt-1 block text-xs text-ayu-muted"
					>Leave empty to keep ballots open until you lock them by hand.</span
				>
			</label>
			<button
				disabled={busy !== null}
				class="rounded-lg bg-ayu-gold px-4 py-2 text-sm font-bold text-ayu-bg disabled:opacity-50"
				>Save</button
			>
		</form>

		<div class="flex gap-3">
			<form method="POST" action="?/lockNow" use:enhance={busyEnhance('lock')} class="flex-1">
				<button
					disabled={busy !== null || data.locked}
					class="w-full rounded-lg border border-ayu-purple/40 bg-ayu-purple/10 py-3 text-sm font-semibold text-ayu-purple disabled:opacity-40"
				>
					🔒 Lock now
				</button>
			</form>
			<form method="POST" action="?/unlock" use:enhance={busyEnhance('unlock')} class="flex-1">
				<button
					disabled={busy !== null || !data.settings.lock_at}
					class="w-full rounded-lg border border-ayu-border py-3 text-sm text-zinc-300 disabled:opacity-40"
				>
					🔓 Reopen
				</button>
			</form>
		</div>
		<p class="text-xs text-ayu-muted">
			Status: {data.locked
				? 'locked'
				: data.settings.lock_at
					? `open, locks ${new Date(data.settings.lock_at).toLocaleString()}`
					: 'open, no lock time'}
		</p>
	</div>
{:else}
	<div class="overflow-hidden rounded-xl border border-ayu-border bg-ayu-surface">
		{#each data.players as p (p.id)}
			<div class="flex items-center gap-2 border-b border-ayu-border/50 px-4 py-3 last:border-0">
				<div class="min-w-0 flex-1">
					<p class="truncate text-sm text-white">
						{p.name}
						{#if p.is_admin}<span class="ml-1 text-xs text-ayu-gold">host</span>{/if}
					</p>
					<p
						class="text-xs {p.filled === data.categoryCount ? 'text-ayu-green' : 'text-ayu-muted'}"
					>
						{p.filled}/{data.categoryCount} categories
					</p>
				</div>
				<form method="POST" action="?/resetPin" use:enhance={busyEnhance('pin')}>
					<input type="hidden" name="player_id" value={p.id} />
					<button
						class="rounded-lg border border-ayu-border px-2 py-1 text-xs text-zinc-300 hover:text-white"
						>PIN</button
					>
				</form>
				<form method="POST" action="?/toggleAdmin" use:enhance={busyEnhance('admin')}>
					<input type="hidden" name="player_id" value={p.id} />
					<button
						class="rounded-lg border border-ayu-border px-2 py-1 text-xs text-zinc-300 hover:text-white"
					>
						{p.is_admin ? '−host' : '+host'}
					</button>
				</form>
				{#if p.id !== data.player?.id}
					<form
						method="POST"
						action="?/removePlayer"
						use:enhance={({ cancel }) => {
							if (!confirm(`Remove ${p.name} and all their picks?`)) return cancel();
							return busyEnhance('rm')();
						}}
					>
						<input type="hidden" name="player_id" value={p.id} />
						<button class="rounded-lg border border-ayu-red/30 px-2 py-1 text-xs text-ayu-red"
							>✕</button
						>
					</form>
				{/if}
			</div>
		{/each}
	</div>
	<p class="mt-3 text-xs text-ayu-muted">
		Hosts set by ADMIN_NAMES in the environment are always hosts, whatever this toggle says.
	</p>
{/if}
