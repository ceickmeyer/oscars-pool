<script lang="ts">
	import './layout.css';
	import { onMount, onDestroy } from 'svelte';
	import { page } from '$app/state';
	import { invalidateAll } from '$app/navigation';
	import { supabase } from '$lib/supabase';
	import { sounds } from '$lib/sounds';
	import { fireConfetti } from '$lib/confetti';
	import { pickScore } from '$lib/scoring';
	import SignIn from '$components/SignIn.svelte';
	import Chat from '$components/Chat.svelte';

	let { data, children } = $props();

	let menuOpen = $state(false);

	// ── Countdown to lock (dles nav timer) ───────────────────────────────────
	let timeLeft = $state('');
	let timer: ReturnType<typeof setInterval> | null = null;
	let lockReloaded = false;

	function tickClock() {
		const lockAt = data.settings.lock_at ? new Date(data.settings.lock_at).getTime() : null;
		if (!lockAt || data.locked) {
			timeLeft = '';
			return;
		}
		const diff = Math.max(0, Math.floor((lockAt - Date.now()) / 1000));
		if (diff === 0) {
			timeLeft = '';
			// The lock moment passed with this tab open: pull fresh data so the
			// ballot goes read-only and friends' picks appear.
			if (!lockReloaded) {
				lockReloaded = true;
				invalidateAll();
			}
			return;
		}
		lockReloaded = false;
		const d = Math.floor(diff / 86400);
		const h = Math.floor((diff % 86400) / 3600);
		const m = Math.floor((diff % 3600) / 60);
		const s = diff % 60;
		timeLeft =
			d > 0
				? `${d}d ${h}h`
				: h > 0
					? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
					: `${m}:${String(s).padStart(2, '0')}`;
	}

	$effect(() => {
		void data.settings.lock_at;
		void data.locked;
		tickClock();
		timer = setInterval(tickClock, 1000);
		return () => {
			if (timer) clearInterval(timer);
		};
	});

	// ── Live updates ─────────────────────────────────────────────────────────
	interface Toast {
		id: number;
		title: string;
		body: string;
		good: boolean;
	}
	let toasts = $state<Toast[]>([]);
	let toastId = 0;

	function pushToast(t: Omit<Toast, 'id'>) {
		const id = ++toastId;
		toasts = [...toasts, { ...t, id }];
		setTimeout(() => (toasts = toasts.filter((x) => x.id !== id)), 7000);
	}

	function announce(categoryId: number, nomineeId: number) {
		const cat = data.ballot.categories.find((c) => c.id === categoryId);
		const nom = cat?.nominees.find((n) => n.id === nomineeId);
		if (!cat || !nom) return;
		const pick = data.myPicks.find((p) => p.category_id === categoryId);
		const pts = data.player ? pickScore(cat, pick, new Set([nomineeId])) : 0;
		const fave = pick?.favorite_id === nomineeId;
		pushToast({
			title: `🏆 ${cat.name}`,
			body:
				`${nom.name}${nom.detail ? ` (${nom.detail})` : ''}` +
				(data.player ? (pts > 0 ? ` · +${pts} for you!` : ' · no points for you') : '') +
				(fave ? ' · ❤️ your favorite!' : ''),
			good: pts > 0
		});
		if (pts > 0) {
			sounds.gold();
			fireConfetti();
		} else sounds.others();
	}

	let channel: ReturnType<typeof supabase.channel> | null = null;

	// A phone that sleeps mid-broadcast drops its realtime socket, and events
	// missed while it was down are never replayed: so refetch on wake and on
	// every reconnect.
	let hiddenAt = 0;
	function onVisibility() {
		if (document.hidden) hiddenAt = Date.now();
		else if (hiddenAt && Date.now() - hiddenAt > 3000) invalidateAll();
	}

	onMount(() => {
		document.addEventListener('visibilitychange', onVisibility);
		let subscribedOnce = false;
		channel = supabase
			.channel('oscars-live')
			.on(
				'postgres_changes',
				{ event: 'INSERT', schema: 'public', table: 'oscars_winners' },
				(payload) => {
					const w = payload.new as { category_id: number; nominee_id: number };
					announce(w.category_id, w.nominee_id);
					invalidateAll();
				}
			)
			.on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'oscars_winners' }, () =>
				invalidateAll()
			)
			.on('postgres_changes', { event: '*', schema: 'public', table: 'oscars_settings' }, () =>
				invalidateAll()
			)
			.on(
				'postgres_changes',
				{ event: 'INSERT', schema: 'public', table: 'oscars_messages', filter: 'kind=neq.chat' },
				(payload) => {
					// New players and finished ballots change the leaderboard.
					const kind = (payload.new as { kind: string }).kind;
					if (kind === 'join' || kind === 'ballot') invalidateAll();
				}
			)
			.subscribe((status) => {
				if (status !== 'SUBSCRIBED') return;
				if (subscribedOnce) invalidateAll();
				subscribedOnce = true;
			});
		return () => document.removeEventListener('visibilitychange', onVisibility);
	});

	onDestroy(() => {
		if (timer) clearInterval(timer);
		channel?.unsubscribe();
	});

	async function logout() {
		await fetch('/api/auth', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ action: 'logout' })
		});
		menuOpen = false;
		await invalidateAll();
	}

	// ── Light / dark theme (app.html applies the saved one before paint) ─────
	let theme = $state<'dark' | 'light'>('dark');
	onMount(() => {
		theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
	});
	function toggleTheme() {
		theme = theme === 'light' ? 'dark' : 'light';
		const root = document.documentElement;
		if (theme === 'light') root.dataset.theme = 'light';
		else delete root.dataset.theme;
		document
			.querySelector('meta[name=theme-color]')
			?.setAttribute('content', theme === 'light' ? '#f6f2e8' : '#000000');
		try {
			localStorage.setItem('theme', theme);
		} catch {
			// private mode: the choice just won't stick
		}
	}

	// Until your ballot is submitted (or ballots lock) the ballot is all there is.
	const boardOpen = $derived(!!data.player && (data.player.submitted || data.locked));
	const links = $derived([
		...(boardOpen
			? [
					{ href: '/leaderboard', label: 'Leaderboard' },
					{ href: '/ballot', label: data.locked ? 'My ballot' : 'Ballot' }
				]
			: []),
		...(data.player?.isAdmin ? [{ href: '/admin', label: 'Host' }] : [])
	]);
</script>

<svelte:head>
	<title>{data.settings.ceremony_title}</title>
	<meta name="apple-mobile-web-app-capable" content="yes" />
	<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
	<meta property="og:title" content={data.settings.ceremony_title} />
	<meta property="og:description" content="Make your picks. Watch the board move live." />
	<link
		rel="icon"
		href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🏆</text></svg>"
	/>
</svelte:head>

<div class="min-h-screen bg-ayu-bg text-ayu-text">
	<nav
		class="sticky top-0 z-40 border-b border-ayu-border bg-ayu-surface/90 px-4 py-3 backdrop-blur-sm"
	>
		<div class="mx-auto flex max-w-3xl items-center gap-3">
			<a href="/" class="shrink-0 text-xl" aria-label="Home">🏆</a>
			<div class="min-w-0 flex-1">
				<a
					href="/"
					class="text-gold-gradient block truncate text-sm font-medium tracking-[0.18em] uppercase transition hover:brightness-125"
					>{data.settings.ceremony_title}</a
				>
				{#if data.locked}
					<p class="truncate text-xs font-semibold text-ayu-purple">🔒 Ballots locked</p>
				{:else if timeLeft}
					<p class="truncate text-xs text-ayu-muted">
						Locks in <span class="font-mono text-ayu-gold">{timeLeft}</span>
					</p>
				{/if}
			</div>
			<div class="flex shrink-0 items-center gap-1.5">
				<button
					onclick={toggleTheme}
					class="flex h-7 w-7 items-center justify-center rounded-sm border border-ayu-border text-ayu-muted transition hover:border-ayu-gold/50 hover:text-ayu-gold"
					aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
					title={theme === 'light' ? 'Dark theme' : 'Light theme'}
				>
					{#if theme === 'light'}
						<!-- moon -->
						<svg
							viewBox="0 0 24 24"
							class="h-4 w-4"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg
						>
					{:else}
						<!-- sun -->
						<svg
							viewBox="0 0 24 24"
							class="h-4 w-4"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							><circle cx="12" cy="12" r="4" /><path
								d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
							/></svg
						>
					{/if}
				</button>
				{#each links as l (l.href)}
					<a
						href={l.href}
						class="rounded-sm border px-3 py-1 text-xs font-medium transition {page.url.pathname.startsWith(
							l.href
						)
							? 'border-ayu-blue/60 bg-ayu-blue/20 text-white'
							: 'border-ayu-blue/30 bg-ayu-blue/10 text-ayu-blue hover:bg-ayu-blue/20'}"
						>{l.label}</a
					>
				{/each}
				{#if data.player}
					<div class="relative">
						<button
							onclick={() => (menuOpen = !menuOpen)}
							class="max-w-24 truncate rounded-sm border border-ayu-gold/30 bg-ayu-gold/10 px-3 py-1 text-xs font-medium text-ayu-gold transition hover:bg-ayu-gold/20"
						>
							{data.player.name}
						</button>
						{#if menuOpen}
							<div
								class="absolute top-full right-0 z-50 mt-2 w-48 overflow-hidden rounded-xl border border-ayu-border bg-ayu-surface shadow-2xl"
							>
								{#if boardOpen}
									<a
										href="/players/{data.player.id}"
										onclick={() => (menuOpen = false)}
										class="block px-4 py-2.5 text-xs text-zinc-300 hover:bg-ayu-surface2 hover:text-white"
										>My picks</a
									>
									<a
										href="/friends"
										onclick={() => (menuOpen = false)}
										class="block px-4 py-2.5 text-xs text-zinc-300 hover:bg-ayu-surface2 hover:text-white"
										>Pick friends</a
									>
								{/if}
								<button
									onclick={logout}
									class="w-full px-4 {boardOpen
										? 'border-t border-ayu-border'
										: ''} py-2.5 text-left text-xs text-ayu-muted hover:bg-ayu-surface2 hover:text-ayu-red"
									>Log out</button
								>
							</div>
						{/if}
					</div>
				{/if}
			</div>
		</div>
	</nav>

	<main class="mx-auto max-w-3xl px-4 pt-6 pb-28">
		{@render children()}
	</main>
</div>

<!-- Winner toasts -->
<div
	class="pointer-events-none fixed top-16 right-0 left-0 z-[55] flex flex-col items-center gap-2 px-4"
>
	{#each toasts as t (t.id)}
		<div
			class="pointer-events-auto w-full max-w-sm rounded-xl border px-4 py-3 shadow-2xl {t.good
				? 'border-ayu-gold bg-ayu-surface2'
				: 'border-ayu-border bg-ayu-surface'}"
			style="animation: toast-in 0.3s ease-out"
		>
			<p class="text-sm font-bold text-white">{t.title}</p>
			<p class="text-xs {t.good ? 'text-ayu-gold' : 'text-zinc-300'}">{t.body}</p>
		</div>
	{/each}
</div>

{#if data.player}
	<Chat playerId={data.player.id} />
{:else}
	<SignIn names={data.playerNames} />
{/if}
