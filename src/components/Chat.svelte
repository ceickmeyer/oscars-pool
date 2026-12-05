<script lang="ts">
	// Ported from dles SessionChat: floating bubble, unread badge, ||spoiler||
	// tags, sounds. One global room; system lines (joins, ballots in, winners,
	// lock) arrive through the same table and render as divider lines.
	import { onMount, onDestroy, tick } from 'svelte';
	import { supabase } from '$lib/supabase';
	import { sounds } from '$lib/sounds';
	import type { ChatMessage } from '$lib/types';

	let { playerId = null }: { playerId?: string | null } = $props();

	let messages = $state<ChatMessage[]>([]);
	let draft = $state('');
	let open = $state(false);
	let sending = $state(false);
	let sendError = $state('');
	let unread = $state(0);
	let listEl = $state<HTMLElement | null>(null);
	let revealed = $state(new Set<string>());
	let channel: ReturnType<typeof supabase.channel> | null = null;

	const SYSTEM_STYLE: Record<string, { line: string; color: string; bold: boolean }> = {
		winner: { line: 'bg-ayu-gold/40', color: 'var(--color-ayu-gold)', bold: true },
		leader: { line: 'bg-ayu-gold/70', color: 'var(--color-ayu-gold-light)', bold: true },
		lock: { line: 'bg-ayu-purple/40', color: 'var(--color-ayu-purple)', bold: true },
		ballot: { line: 'bg-ayu-green/40', color: 'var(--color-ayu-green)', bold: false },
		undo: { line: 'bg-ayu-border', color: 'var(--color-ayu-muted)', bold: false },
		join: { line: 'bg-ayu-border', color: 'var(--color-ayu-blue)', bold: false }
	};

	function parseContent(content: string) {
		const parts: { type: 'text' | 'spoiler'; value: string }[] = [];
		const re = /\|\|([^|]*)\|\|/g;
		let last = 0;
		let m: RegExpExecArray | null;
		while ((m = re.exec(content)) !== null) {
			if (m.index > last) parts.push({ type: 'text', value: content.slice(last, m.index) });
			parts.push({ type: 'spoiler', value: m[1] });
			last = m.index + m[0].length;
		}
		if (last < content.length) parts.push({ type: 'text', value: content.slice(last) });
		return parts;
	}

	function reveal(key: string) {
		revealed = new Set(revealed).add(key);
	}

	function formatTime(ts: string) {
		return new Date(ts).toLocaleTimeString('en-US', {
			hour: 'numeric',
			minute: '2-digit',
			hour12: true
		});
	}

	async function scrollToBottom() {
		await tick();
		if (listEl) listEl.scrollTop = listEl.scrollHeight;
	}

	async function load() {
		const { data } = await supabase
			.from('oscars_messages')
			.select('id, player_id, player_name, kind, content, created_at')
			.order('created_at', { ascending: false })
			.limit(200);
		messages = ((data ?? []) as ChatMessage[]).reverse();
		scrollToBottom();
	}

	async function send() {
		const content = draft.trim();
		if (!content || !playerId || sending) return;
		sending = true;
		sendError = '';
		draft = '';
		const res = await fetch('/api/chat', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ content })
		});
		if (!res.ok) {
			sendError = 'Failed to send.';
			draft = content;
		} else sounds.positive();
		sending = false;
	}

	function toggle() {
		open = !open;
		if (open) {
			unread = 0;
			scrollToBottom();
		}
	}

	// Catch up on messages missed while the phone slept or the socket dropped.
	let hiddenAt = 0;
	function onVisibility() {
		if (document.hidden) hiddenAt = Date.now();
		else if (hiddenAt && Date.now() - hiddenAt > 3000) load();
	}

	onMount(async () => {
		open = window.innerWidth >= 1024;
		document.addEventListener('visibilitychange', onVisibility);
		await load();
		let subscribedOnce = false;
		channel = supabase
			.channel('oscars-chat')
			.on(
				'postgres_changes',
				{ event: 'INSERT', schema: 'public', table: 'oscars_messages' },
				(payload) => {
					const msg = payload.new as ChatMessage;
					if (messages.some((m) => m.id === msg.id)) return;
					messages = [...messages, msg];
					if (msg.player_id !== playerId && msg.player_id !== null) {
						sounds.positive();
						if (!open) unread++;
					} else if (msg.player_id === null && !open) unread++;
					scrollToBottom();
				}
			)
			.subscribe((status) => {
				if (status !== 'SUBSCRIBED') return;
				if (subscribedOnce) load();
				subscribedOnce = true;
			});
	});

	onDestroy(() => {
		if (typeof document !== 'undefined')
			document.removeEventListener('visibilitychange', onVisibility);
		channel?.unsubscribe();
	});
</script>

<div class="fixed right-4 bottom-4 z-50 flex flex-col items-end gap-2">
	{#if open}
		<div
			class="flex w-80 flex-col overflow-hidden rounded-xl border border-ayu-border bg-zinc-950 shadow-2xl"
			style="max-height: min(460px, calc(100dvh - 6rem))"
		>
			<div
				class="flex items-center justify-between border-b border-ayu-border bg-ayu-surface px-4 py-3"
			>
				<p class="text-sm font-semibold text-white">💬 Chat</p>
				<button
					onclick={toggle}
					aria-label="Close chat"
					class="text-lg leading-none text-ayu-muted transition hover:text-white">×</button
				>
			</div>

			<div bind:this={listEl} class="min-h-[140px] flex-1 space-y-3 overflow-y-auto px-4 py-3">
				{#if messages.length === 0}
					<p class="pt-8 text-center text-xs text-ayu-muted">No messages yet. Talk some trash!</p>
				{:else}
					{#each messages as msg (msg.id)}
						{#if msg.player_id === null}
							{@const st = SYSTEM_STYLE[msg.kind] ?? SYSTEM_STYLE.join}
							<div class="flex items-center gap-2 py-0.5">
								<div class="h-px flex-1 {st.line}"></div>
								<span
									class="px-1 text-center text-xs {st.bold ? 'font-semibold' : ''}"
									style="color:{st.color}">{msg.content}</span
								>
								<div class="h-px flex-1 {st.line}"></div>
							</div>
						{:else}
							{@const mine = msg.player_id === playerId}
							<div class="flex flex-col {mine ? 'items-end' : 'items-start'}">
								<div class="mb-0.5 flex items-baseline gap-1.5">
									<span class="text-xs font-semibold {mine ? 'text-zinc-400' : 'text-ayu-gold'}">
										{mine ? 'You' : msg.player_name}
									</span>
									<span class="text-xs text-zinc-600">{formatTime(msg.created_at)}</span>
								</div>
								<div
									class="max-w-[85%] rounded-2xl px-3 py-2 text-sm wrap-break-word {mine
										? 'rounded-br-sm bg-ayu-gold text-black'
										: 'rounded-bl-sm bg-ayu-surface2 text-white'}"
								>
									{#each parseContent(msg.content) as seg, si (si)}
										{#if seg.type === 'text'}
											{seg.value}
										{:else}
											{@const key = `${msg.id}-${si}`}
											{#if revealed.has(key)}
												<span class="rounded bg-black/15 px-0.5">{seg.value}</span>
											{:else}
												<button
													onclick={() => reveal(key)}
													aria-label="Spoiler, tap to reveal"
													class="inline cursor-pointer rounded bg-zinc-600 px-0.5 text-transparent select-none hover:bg-zinc-500"
													>{seg.value}</button
												>
											{/if}
										{/if}
									{/each}
								</div>
							</div>
						{/if}
					{/each}
				{/if}
			</div>

			<div class="border-t border-ayu-border bg-ayu-surface px-3 py-2">
				{#if sendError}
					<p class="mb-1 text-xs text-ayu-red">{sendError}</p>
				{/if}
				{#if playerId}
					<form
						onsubmit={(e) => {
							e.preventDefault();
							send();
						}}
						class="flex gap-2"
					>
						<input
							bind:value={draft}
							aria-label="Chat message"
							placeholder="Say something… ||spoiler||"
							maxlength={500}
							autocomplete="off"
							disabled={sending}
							class="min-w-0 flex-1 rounded-lg border border-ayu-border bg-ayu-bg px-3 py-1.5 text-sm text-white placeholder-ayu-muted focus:border-ayu-gold focus:outline-none disabled:opacity-50"
						/>
						<button
							type="submit"
							disabled={!draft.trim() || sending}
							aria-label="Send"
							class="rounded-lg bg-ayu-gold px-3 py-1.5 text-sm font-bold text-black transition hover:brightness-110 disabled:opacity-40"
							>↑</button
						>
					</form>
				{:else}
					<p class="py-1 text-center text-xs text-ayu-muted">Sign in to chat</p>
				{/if}
			</div>
		</div>
	{/if}

	<button
		onclick={toggle}
		class="relative flex h-12 w-12 items-center justify-center rounded-full bg-ayu-gold text-black shadow-lg transition hover:brightness-110"
		aria-label="Toggle chat"
	>
		<span class="text-xl">{open ? '×' : '💬'}</span>
		{#if !open && unread > 0}
			<span
				class="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-ayu-red text-xs font-bold text-[#fff]"
			>
				{unread > 9 ? '9+' : unread}
			</span>
		{/if}
	</button>
</div>
