export interface Section {
	id: number;
	title: string;
	description: string | null;
	display_order: number;
}

export interface Category {
	id: number;
	section_id: number;
	name: string;
	description: string | null;
	points_first: number;
	points_second: number;
	display_order: number;
	/** Guessed presentation order on the night. */
	ceremony_order: number;
}

export interface Nominee {
	id: number;
	category_id: number;
	name: string;
	detail: string | null;
	display_order: number;
}

export interface Pick {
	category_id: number;
	first_id: number | null;
	second_id: number | null;
	favorite_id: number | null;
}

export interface Winner {
	category_id: number;
	nominee_id: number;
	announced_at: string;
}

export interface Settings {
	ceremony_title: string;
	lock_at: string | null;
	/** Host's live override of what's being presented next. */
	up_next_category_id: number | null;
}

export interface CategoryWithNominees extends Category {
	nominees: Nominee[];
}

export interface SectionWithCategories extends Section {
	categories: CategoryWithNominees[];
}

export interface Ballot {
	sections: SectionWithCategories[];
	/** Every category in ballot order, flattened out of the sections. */
	categories: CategoryWithNominees[];
}

export interface SessionPlayer {
	id: string;
	name: string;
	isAdmin: boolean;
	/** Pressed "Submit ballot" (ballot_complete_at set). */
	submitted: boolean;
}

export interface Standing {
	player_id: string;
	name: string;
	rank: number;
	score: number;
	/** Score plus the best still possible from unannounced categories. */
	ceiling: number;
	/** Categories where at least one of their picks won. */
	hits: number;
	/** Their "personal pick" won, for fun. */
	favoritesWon: number;
	/** Categories with both a 1st and a 2nd pick. */
	complete: number;
	/** Points from the most recently announced category, or null before any. */
	lastDelta: number | null;
	/** Places gained (+) or lost (-) with the latest winner; null before any. */
	movement: number | null;
	isMe: boolean;
}

export interface ChatMessage {
	id: string;
	player_id: string | null;
	player_name: string;
	kind: string;
	content: string;
	created_at: string;
}
