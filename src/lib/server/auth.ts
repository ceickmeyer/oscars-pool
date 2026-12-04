// Name + 4-digit PIN sign-in, no Supabase Auth. The session is a signed,
// http-only cookie holding the player id; PINs are stored as scrypt hashes.
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';

export const SESSION_COOKIE = 'oscars_session';
const MAX_AGE = 60 * 60 * 24 * 90; // 90 days: sign in once, well past Oscars night

function secret() {
	const s = env.SESSION_SECRET || env.SUPABASE_SERVICE_ROLE_KEY;
	if (!s) throw new Error('SESSION_SECRET is not set');
	return s;
}

function mac(payload: string) {
	return createHmac('sha256', secret()).update(payload).digest('base64url');
}

export function readSession(value: string | undefined): string | null {
	if (!value) return null;
	const i = value.lastIndexOf('.');
	if (i < 0) return null;
	const payload = value.slice(0, i);
	const given = Buffer.from(value.slice(i + 1));
	const expected = Buffer.from(mac(payload));
	if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
	return payload;
}

export function setSession(cookies: Cookies, playerId: string) {
	cookies.set(SESSION_COOKIE, `${playerId}.${mac(playerId)}`, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: !dev,
		maxAge: MAX_AGE
	});
}

export function clearSession(cookies: Cookies) {
	cookies.delete(SESSION_COOKIE, { path: '/' });
}

export function hashPin(pin: string) {
	const salt = randomBytes(16);
	return `scrypt$${salt.toString('hex')}$${scryptSync(pin, salt, 32).toString('hex')}`;
}

export function checkPin(pin: string, stored: string) {
	const [kind, saltHex, hashHex] = stored.split('$');
	if (kind !== 'scrypt' || !saltHex || !hashHex) return false;
	const got = scryptSync(pin, Buffer.from(saltHex, 'hex'), 32);
	const want = Buffer.from(hashHex, 'hex');
	return got.length === want.length && timingSafeEqual(got, want);
}

export function cleanName(name: string) {
	return name.trim().replace(/\s+/g, ' ');
}

export function nameKey(name: string) {
	return cleanName(name).toLowerCase();
}

/** ADMIN_NAMES="Cody, Someone Else": these players are hosts without touching the database. */
export function isAdminName(name: string) {
	return (env.ADMIN_NAMES ?? '')
		.split(',')
		.map((n) => nameKey(n))
		.filter(Boolean)
		.includes(nameKey(name));
}
