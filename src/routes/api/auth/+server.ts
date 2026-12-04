import { error, json } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { checkPin, cleanName, clearSession, hashPin, nameKey, setSession } from '$lib/server/auth';
import { postSystem } from '$lib/server/pool';

// One endpoint, three steps of the sign-in modal plus log out:
//   check    { name }       → { exists }       decides "enter PIN" vs "choose PIN"
//   login    { name, pin }  → { ok } + cookie
//   register { name, pin }  → { ok } + cookie
//   logout                  → { ok }
export async function POST({ request, cookies }) {
	const body = await request.json().catch(() => ({}));
	const action = String(body.action ?? '');

	if (action === 'logout') {
		clearSession(cookies);
		return json({ ok: true });
	}

	const name = cleanName(String(body.name ?? ''));
	if (!name || name.length > 32) error(400, 'Name must be 1–32 characters.');
	const key = nameKey(name);

	const { data: existing } = await db()
		.from('oscars_players')
		.select('id, name, pin_hash')
		.eq('name_key', key)
		.maybeSingle();

	if (action === 'check') return json({ exists: !!existing, name: existing?.name ?? name });

	const pin = String(body.pin ?? '');
	if (!/^\d{4}$/.test(pin)) error(400, 'PIN must be exactly 4 digits.');

	if (action === 'login') {
		if (!existing || !checkPin(pin, existing.pin_hash)) {
			return json({ ok: false, message: 'Wrong PIN. Try again, or ask the host to reset it.' });
		}
		setSession(cookies, existing.id);
		return json({ ok: true });
	}

	if (action === 'register') {
		if (existing) return json({ ok: false, message: 'That name is taken. Sign in instead.' });
		const { data, error: dbError } = await db()
			.from('oscars_players')
			.insert({ name, name_key: key, pin_hash: hashPin(pin) })
			.select('id')
			.single();
		if (dbError) return json({ ok: false, message: 'Could not save. Try again.' });
		setSession(cookies, data.id);
		await postSystem('join', `🎟️ ${name} joined the pool`);
		return json({ ok: true });
	}

	error(400, 'Unknown action');
}
