import { redirect } from '@sveltejs/kit';

export async function load({ locals }) {
	if (!locals.player) redirect(303, '/');
}
