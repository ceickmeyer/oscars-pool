import type { SessionPlayer } from '$lib/types';

declare global {
	namespace App {
		interface Locals {
			player: SessionPlayer | null;
		}
	}
}

export {};
