import { redirect, type Handle } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { SESSION_COOKIE, clearSession, isAdminName, readSession } from '$lib/server/auth';

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.player = null;

	const id = readSession(event.cookies.get(SESSION_COOKIE));
	if (id) {
		// Looked up every request so a removed player is signed out at once and
		// an admin flag flipped in the database takes effect without re-login.
		const { data } = await db()
			.from('oscars_players')
			.select('id, name, is_admin, ballot_complete_at')
			.eq('id', id)
			.maybeSingle();
		if (data) {
			event.locals.player = {
				id: data.id,
				name: data.name,
				isAdmin: data.is_admin || isAdminName(data.name),
				submitted: data.ballot_complete_at != null
			};
		} else {
			clearSession(event.cookies);
		}
	}

	// The host gate: covers the admin page and every one of its form actions.
	if (event.url.pathname.startsWith('/admin') && !event.locals.player?.isAdmin) {
		redirect(303, '/');
	}

	return resolve(event);
};
