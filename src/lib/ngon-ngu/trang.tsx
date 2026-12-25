// RV-13.2: phần chung của các trang trong app/[lang]. Ngôn ngữ chưa mở (hoặc đoạn đầu không phải mã ngôn ngữ) thì mọi trang ở đây trả 404
// như một địa chỉ không có, sau khi đã hỏi bảng chuyển hướng.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BaiDich } from "@/components/public/ngon-ngu/BaiDich";
import { livePost } from "@/lib/v3-live";
import { notFoundOrMoved } from "@/lib/v3-redirect";
import { pageMetadata } from "@/lib/v3-seo";
import { approvedArticle, languagesOf, openStrings } from "./ban-dich";
import { hrefIn } from "./dia-chi";
import type { Lang, Strings } from "./giao-dien";
import { Hreflang } from "./seo";

export type Opened = { lang: Lang; strings: Strings };

/** Ngôn ngữ đang mở, hoặc `null` (dùng cho metadata và bố cục, không chuyển hướng). */
export async function opened(lang: string): Promise<Opened | null> {
	const strings = await openStrings(lang);
	return strings ? { lang: lang as Lang, strings } : null;
}

/** Ngôn ngữ đang mở; chưa mở thì 404. `path` là phần sau mã ngôn ngữ. */
export async function mustOpen(lang: string, path = ""): Promise<Opened> {
	return (await opened(lang)) ?? notFoundOrMoved(`/${lang}${path}`);
}

const OG_LOCALE: Record<Lang, string> = { en: "en_US", zh: "zh_CN", ja: "ja_JP", bo: "bo_CN" };

/**
 * Metadata của một trang ở ngôn ngữ `lang`. `langs`: các ngôn ngữ có bản dịch của trang này. Trang đang hiện nguyên bài tiếng Việt
 * (`lang` không nằm trong `langs`) lấy canonical là bản tiếng Việt, nên máy tìm kiếm không coi nó là một trang riêng.
 */
export function translatedMetadata({ title, description, image, path, lang, langs }: { title: string; description: string; image?: string | null; path: string; lang: Lang; langs: readonly Lang[] }): Metadata {
	const done = langs.includes(lang);
	const meta = pageMetadata({ title, description, image, path: done ? hrefIn(lang, path) : path });
	return { ...meta, openGraph: { ...meta.openGraph, locale: done ? OG_LOCALE[lang] : "vi_VN" } };
}

type Params = Promise<{ lang: string; slug: string }>;
export type PostSection = "dong-chay-hoang-phap" | "tri-tue-phat-phap";

const decode = (slug: string) => {
	try {
		return decodeURIComponent(slug);
	} catch {
		return slug;
	}
};

export async function postPageMetadata(params: Params, section: PostSection): Promise<Metadata> {
	const { lang: code, slug } = await params;
	const at = await opened(code);
	const post = at && (await livePost(decode(slug), section));
	if (!at || !post) return {};
	const article = await approvedArticle("post", post.id, at.lang);
	return translatedMetadata({
		title: article ? article.seoTitle || article.title : post.title,
		description: article ? article.seoDescription || article.summary : post.summary,
		image: post.bannerUrl || post.thumbnailUrl,
		path: `/${section}/${post.slug}`,
		lang: at.lang,
		langs: await languagesOf("post", post.id),
	});
}

export async function PostPage({ params, section }: { params: Params; section: PostSection }) {
	const { lang: code, slug } = await params;
	const { lang } = await mustOpen(code, `/${section}/${slug}`);
	const post = await livePost(decode(slug), section);
	// Không phải bài đang hiện: trang tiếng Việt biết bài đã chuyển đi đâu, hoặc trả 404.
	if (!post) redirect(`/${section}/${slug}`);
	const article = await approvedArticle("post", post.id, lang);
	return (
		<>
			<Hreflang path={`/${section}/${post.slug}`} item={{ kind: "post", id: post.id }} />
			<BaiDich
				banner={post.bannerUrl || post.thumbnailUrl}
				bannerPosition={post.bannerPosition || post.thumbnailPosition}
				original={`/${section}/${post.slug}`}
				translated={!!article}
				content={article ? { title: article.title, subtitle: article.subtitle, intro: article.intro, html: article.contentHtml } : { title: post.title, subtitle: post.subtitle, intro: post.intro, html: post.contentHtml || post.summary }}
			/>
		</>
	);
}
