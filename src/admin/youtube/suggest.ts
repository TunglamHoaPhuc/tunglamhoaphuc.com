// What a video's hashtags, playlists and title say about its bộ bài and its topics (RV-20.6). Suggestions only: nothing here writes, and
// the screen ticks none of them beforehand.
import { bare } from "../../libs/content/normalize";
import { partOf, squash } from "./feed";

export type SeriesChoice = { id: string; title: string; /** The highest part number it has. */ last: number };
export type TopicChoice = { id: string; slug: string; title: string; keywords: string[]; draft: boolean };
export type SeriesSuggestion = { id: string; title: string; reason: string; part: number };
export type TopicSuggestion = { id: string; title: string; draft: boolean; reason: string };
export type VideoFacts = { title: string; hashtags: string[]; playlists: { title: string }[] };

/** The temple's own name is on nearly every video: it says nothing about which series one belongs to. */
const EVERYWHERE = new Set(["tunglamhoaphuc", "chuahoaphuc"]);
const MIN_TAG = 6;

/** The name of a series without its subtitle and its speaker: "Giảng Giải Kinh Dược Sư: Đức Tin… – Đại Đức…" is "giang giai kinh duoc su". */
const headOf = (title: string): string => bare(title.split(/\s[–—|-]\s|:/)[0]);
const holds = (text: string, words: string): boolean => words.includes(" ") && ` ${text} `.includes(` ${words} `);

export function suggestSeries(video: VideoFacts, all: SeriesChoice[]): SeriesSuggestion[] {
	const title = bare(video.title);
	const found: (SeriesSuggestion & { rank: number })[] = [];
	for (const series of all) {
		const head = headOf(series.title);
		const joined = head.replace(/ /g, "");
		if (!joined) continue;
		const list = video.playlists.find((playlist) => {
			const name = bare(playlist.title);
			return name && (name === head || name === bare(series.title) || holds(name, head) || holds(head, name));
		});
		const tag = video.hashtags.find((item) => {
			const word = squash(item);
			return word.length >= MIN_TAG && !EVERYWHERE.has(word) && joined.includes(word);
		});
		const reason = list ? `Playlist “${list.title}”` : tag ? `Hashtag #${tag}` : holds(title, head) ? "Tên bộ có trong tiêu đề video" : "";
		if (reason) found.push({ id: series.id, title: series.title, reason, part: partOf(video.title) || series.last + 1, rank: list ? 0 : tag ? 1 : 2 });
	}
	return found
		.sort((a, b) => a.rank - b.rank)
		.slice(0, 5)
		.map(({ id, title: name, reason, part }) => ({ id, title: name, reason, part }));
}

/** Topics whose name, address or related word is one of the hashtags (or a playlist's name), and the hashtags no topic has. */
export function suggestTopics(video: VideoFacts, all: TopicChoice[]): { topics: TopicSuggestion[]; unmatched: string[] } {
	const byWord = new Map<string, TopicChoice>();
	// The name first: a related word never takes the place of another topic's own name.
	for (const words of [(topic: TopicChoice) => [topic.title, topic.slug], (topic: TopicChoice) => topic.keywords])
		for (const topic of all) for (const word of words(topic).map(squash)) if (word && !byWord.has(word)) byWord.set(word, topic);
	const topics = new Map<string, TopicSuggestion>();
	const unmatched: string[] = [];
	const add = (word: string, reason: string): boolean => {
		const topic = byWord.get(squash(word));
		if (topic && !topics.has(topic.id)) topics.set(topic.id, { id: topic.id, title: topic.title, draft: topic.draft, reason });
		return !!topic;
	};
	for (const tag of video.hashtags) if (!add(tag, `Hashtag #${tag}`)) unmatched.push(tag);
	for (const playlist of video.playlists) add(playlist.title, `Playlist “${playlist.title}”`);
	return { topics: [...topics.values()], unmatched };
}
