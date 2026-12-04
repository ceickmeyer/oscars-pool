<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { onMount } from 'svelte';

	let { names = [] }: { names?: string[] } = $props();

	type Step = 'name' | 'pin-entry' | 'pin-choose';
	let step = $state<Step>('name');
	let name = $state('');
	let pin = $state('');
	let loading = $state(false);
	let error = $state('');
	let suggestionsOpen = $state(false);
	let highlighted = $state(-1);
	let mounted = $state(false);

	onMount(() => (mounted = true));

	const suggestions = $derived.by(() => {
		const q = name.trim().toLowerCase();
		return (q ? names.filter((n) => n.toLowerCase().includes(q)) : names).slice(0, 8);
	});

	$effect(() => {
		void suggestions;
		highlighted = -1;
	});

	function focus(node: HTMLInputElement) {
		node.focus();
	}

	async function call(body: Record<string, string>) {
		const res = await fetch('/api/auth', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body)
		});
		if (!res.ok) {
			const msg = await res.json().catch(() => null);
			throw new Error(msg?.message ?? 'Something went wrong. Try again.');
		}
		return res.json();
	}

	async function submitName() {
		if (!name.trim() || loading) return;
		loading = true;
		error = '';
		try {
			const r = await call({ action: 'check', name });
			name = r.name;
			pin = '';
			step = r.exists ? 'pin-entry' : 'pin-choose';
		} catch (e) {
			error = (e as Error).message;
		}
		loading = false;
	}

	async function submitPin() {
		if (!/^\d{4}$/.test(pin)) {
			error = 'PIN must be exactly 4 digits.';
			return;
		}
		loading = true;
		error = '';
		try {
			const r = await call({ action: step === 'pin-entry' ? 'login' : 'register', name, pin });
			if (!r.ok) error = r.message;
			else await invalidateAll();
		} catch (e) {
			error = (e as Error).message;
		}
		loading = false;
	}

	function pick(n: string) {
		name = n;
		suggestionsOpen = false;
		submitName();
	}

	function onKeydown(e: KeyboardEvent) {
		if (!suggestionsOpen || suggestions.length === 0) return;
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			highlighted = (highlighted + 1) % suggestions.length;
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			highlighted = (highlighted - 1 + suggestions.length) % suggestions.length;
		} else if (e.key === 'Enter' && highlighted >= 0) {
			e.preventDefault();
			pick(suggestions[highlighted]);
		} else if (e.key === 'Escape') suggestionsOpen = false;
	}
</script>

{#if mounted}
	<div
		class="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
	>
		<div class="w-full max-w-sm rounded-2xl border border-ayu-border bg-ayu-surface p-6 shadow-2xl">
			<p class="mb-1 text-center text-4xl">🏆</p>
			{#if step === 'name'}
				<h2 class="mb-1 text-center text-lg font-bold text-white">What's your name?</h2>
				<p class="mb-5 text-center text-xs text-ayu-muted">
					New here? Type a name. Back again? Pick yours.
				</p>
				<form
					onsubmit={(e) => {
						e.preventDefault();
						submitName();
					}}
				>
					<div class="relative">
						<input
							use:focus
							bind:value={name}
							onfocus={() => (suggestionsOpen = true)}
							oninput={() => (suggestionsOpen = true)}
							onblur={() => setTimeout(() => (suggestionsOpen = false), 150)}
							onkeydown={onKeydown}
							maxlength={32}
							autocomplete="off"
							aria-label="Your name"
							placeholder="Your name or a pseudonym"
							class="w-full rounded-lg border border-ayu-border bg-ayu-bg px-4 py-3 text-white placeholder-ayu-muted focus:border-ayu-gold focus:outline-none"
						/>
						{#if suggestionsOpen && suggestions.length > 0}
							<ul
								class="absolute top-full right-0 left-0 z-10 mt-1 max-h-56 overflow-y-auto rounded-lg border border-ayu-border bg-zinc-900 py-1 shadow-xl"
							>
								{#each suggestions as s, i (s)}
									<li>
										<button
											type="button"
											onmousedown={(e) => e.preventDefault()}
											onclick={() => pick(s)}
											class="w-full px-4 py-2 text-left text-sm {i === highlighted
												? 'bg-ayu-surface2 text-white'
												: 'text-zinc-300 hover:bg-ayu-surface2'}">{s}</button
										>
									</li>
								{/each}
							</ul>
						{/if}
					</div>
					<button
						type="submit"
						disabled={!name.trim() || loading}
						class="mt-4 w-full rounded-lg bg-ayu-gold py-3 font-bold text-ayu-bg transition hover:brightness-110 disabled:opacity-40"
					>
						{loading ? '…' : 'Go'}
					</button>
				</form>
			{:else}
				<h2 class="mb-1 text-center text-lg font-bold text-white">
					{step === 'pin-entry' ? `Welcome back, ${name}` : `Hi ${name}! Choose a PIN`}
				</h2>
				<p class="mb-5 text-center text-xs text-ayu-muted">
					{step === 'pin-entry'
						? 'Enter your 4-digit PIN.'
						: '4 digits, so nobody else can sign in as you. You only need it once per device.'}
				</p>
				<form
					onsubmit={(e) => {
						e.preventDefault();
						submitPin();
					}}
				>
					<input
						use:focus
						bind:value={pin}
						inputmode="numeric"
						pattern="[0-9]*"
						maxlength={4}
						autocomplete="off"
						aria-label="PIN"
						placeholder="••••"
						class="w-full rounded-lg border border-ayu-border bg-ayu-bg px-4 py-3 text-center font-mono text-2xl tracking-[0.5em] text-white placeholder-ayu-muted focus:border-ayu-gold focus:outline-none"
					/>
					<button
						type="submit"
						disabled={pin.length !== 4 || loading}
						class="mt-4 w-full rounded-lg bg-ayu-gold py-3 font-bold text-ayu-bg transition hover:brightness-110 disabled:opacity-40"
					>
						{loading ? '…' : step === 'pin-entry' ? 'Sign in' : 'Join the pool'}
					</button>
					<button
						type="button"
						onclick={() => {
							step = 'name';
							error = '';
						}}
						class="mt-2 w-full py-2 text-xs text-ayu-muted hover:text-white"
						>← Different name</button
					>
				</form>
			{/if}
			{#if error}
				<p class="mt-3 text-center text-xs text-ayu-red" role="alert">{error}</p>
			{/if}
		</div>
	</div>
{/if}
