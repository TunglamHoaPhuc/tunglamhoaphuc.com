// What the topic screens share, apart from React so it can be tested: the shapes of the API, the search without accents, the groups.
import { bare } from "@/libs/content/normalize";

export type TopicOption = { id: string; title: string; groupName: string; keywords: string[]; status: string };
export type TopicRow = TopicOption & { slug: string; description: string; position: number; itemCount: number; publicCount: number; version: number };
export type TopicEntry = { type: string; id: string; title: string; href: string | null; live: boolean; position: number };
export type TopicDetail = TopicRow & { items: TopicEntry[] };

export const TOPIC_STATUS: Record<string, string> = { published: "Dùng trên trang", draft: "Bản nháp" };
export const ENTRY_LABELS: Record<string, string> = { post: "Bài viết", statue: "Bảo tượng", book: "Sách" };
/** The site opens a topic's page from this many published things on. */
export const MIN_PUBLIC_ITEMS = 3;

/** The topics that hold every typed word, in the name first, then in the related words; without accents ("chua lanh" finds "Chữa lành"). */
export function searchTopics<T extends { title: string; keywords: string[] }>(topics: T[], typed: string): T[] {
	const words = bare(typed).split(" ").filter(Boolean);
	if (!words.length) return topics;
	const inTitle: T[] = [];
	const inWords: T[] = [];
	for (const topic of topics) {
		const title = bare(topic.title);
		if (words.every((word) => title.includes(word))) inTitle.push(topic);
		else {
			const all = `${title} ${bare(topic.keywords.join(" "))}`;
			if (words.every((word) => all.includes(word))) inWords.push(topic);
		}
	}
	return [...inTitle, ...inWords];
}

/** Topics by group, in the order the groups first appear. */
export function byGroup<T extends { groupName: string }>(topics: T[]): { name: string; topics: T[] }[] {
	const groups = new Map<string, T[]>();
	for (const topic of topics) {
		const list = groups.get(topic.groupName);
		if (list) list.push(topic);
		else groups.set(topic.groupName, [topic]);
	}
	return [...groups].map(([name, list]) => ({ name: name || "Chưa có mảng", topics: list }));
}

/** Ticks or unticks a tag. Sorted by id, as the server keeps them: taking a tag off and putting it back is no change. */
export const toggled = (ids: string[], id: string): string[] => (ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]).sort();

/** The words typed in the box, one a line or parted by commas or semicolons. */
export const wordsOf = (typed: string): string[] => [...new Set(typed.split(/[\n;,]/).map((word) => word.trim().replace(/\s+/g, " ")).filter(Boolean))];

/** What the list says about a topic's page. */
export function publicNote(topic: { status: string; publicCount: number }): string {
	if (topic.status !== "published") return "Bản nháp, chưa dùng trên trang";
	if (topic.publicCount >= MIN_PUBLIC_ITEMS) return "Đã mở trang chủ đề";
	return `Còn thiếu ${MIN_PUBLIC_ITEMS - topic.publicCount} mục đã đăng để mở trang`;
}
