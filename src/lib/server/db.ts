import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '$env/dynamic/private';
import { PUBLIC_SUPABASE_URL } from '$env/static/public';

// Service-role client: bypasses RLS. Server-only ($lib/server can't be
// imported from the browser). Created lazily so a build without the secret
// in its environment still succeeds.
let client: SupabaseClient | null = null;

export function db(): SupabaseClient {
	if (!client) {
		const key = env.SUPABASE_SERVICE_ROLE_KEY;
		if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set');
		client = createClient(PUBLIC_SUPABASE_URL, key, {
			auth: { persistSession: false, autoRefreshToken: false }
		});
	}
	return client;
}

/** Unwraps a Supabase result, throwing on error so callers see a 500, not silent empties. */
export function must<T>(res: { data: T | null; error: { message: string } | null }): T {
	if (res.error) throw new Error(res.error.message);
	return res.data as T;
}
