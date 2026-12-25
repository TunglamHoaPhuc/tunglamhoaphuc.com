// CSS nạp ở các page.tsx (như khoa-tu). /chu-de (mọi chủ đề đang mở, theo nhóm) và /chu-de/<chủ đề> (lộ trình đọc theo thứ tự admin xếp). Dựng ở máy chủ, không có JavaScript.
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { imageSources } from "@/lib/image-sources";
import { ROOT_PATH, type OpenTopic, type TopicDetail, type TopicEntry } from "@/lib/topics/read";
import { ROOT_LEAD, ROOT_TITLE } from "@/lib/topics/seo";
import { dmy } from "@/lib/wisdom";

const DEFAULT_IMAGE = "/images/hero/toan-canh-chua-1280.webp";

const Crumbs = ({ current }: { current?: string }) => (
	<nav className="tt-sub-crumb" aria-label="Đường dẫn">
		<Link href="/">Trang chủ</Link>
		<span aria-hidden="true">/</span>
		{current ? (
			<>
				<Link href={ROOT_PATH}>{ROOT_TITLE}</Link>
				<span aria-hidden="true">/</span>
			</>
		) : null}
		<span aria-current="page">{current ?? ROOT_TITLE}</span>
	</nav>
);

export function TopicsPage({ topics }: { topics: OpenTopic[] }) {
	const groups = new Map<string, OpenTopic[]>();
	for (const topic of topics) groups.set(topic.group, [...(groups.get(topic.group) ?? []), topic]);
	return (
		<div className="tt-root tt-sub">
			<header className="tt-sub-head">
				<div className="tt-sub-wrap">
					<Crumbs />
					<h1 className="tt-sub-title">{ROOT_TITLE}</h1>
					<p className="tt-sub-lead">{ROOT_LEAD}</p>
				</div>
			</header>
			<div className="tt-sub-wrap cd-body">
				{[...groups].map(([name, list]) => (
					<section key={name} className="cd-group">
						<h2>{name || "Chủ đề khác"}</h2>
						<ul className="cd-topics">
							{list.map((topic) => (
								<li key={topic.slug}>
									<Link href={topic.path} prefetch={false}>
										<span>{topic.title}</span>
										<small>{topic.items} mục</small>
									</Link>
								</li>
							))}
						</ul>
					</section>
				))}
			</div>
		</div>
	);
}

function Step({ entry, i }: { entry: TopicEntry; i: number }) {
	return (
		<li>
			<Link href={entry.href} className="tt-sub-row" prefetch={false}>
				<span className="tt-sub-row-num" aria-hidden="true">{i + 1}</span>
				<span className="tt-sub-row-media">
					{/* eslint-disable-next-line @next/next/no-img-element -- srcset và kích thước do imageSources tính sẵn */}
					<img {...imageSources(entry.image?.src ?? DEFAULT_IMAGE, 360, [160, 360], "88px")} className={`tt-sub-img${entry.image ? "" : " is-default"}`} width={176} height={176} alt="" loading={i < 4 ? "eager" : "lazy"} decoding="async" style={{ objectPosition: entry.image?.position || "center 20%" }} />
				</span>
				<div className="tt-sub-row-body">
					<h3 className="tt-sub-name">{entry.title}</h3>
					{entry.summary ? <p className="tt-sub-excerpt">{entry.summary}</p> : null}
					<div className="tt-sub-info">
						<span className="cd-kind">{entry.kind}</span>
						{entry.date ? <time dateTime={entry.date}>{dmy(entry.date)}</time> : null}
					</div>
				</div>
				<span className="tt-sub-row-go" aria-hidden="true"><ChevronRight /></span>
			</Link>
		</li>
	);
}

export function TopicPage({ topic }: { topic: TopicDetail }) {
	return (
		<div className="tt-root tt-sub">
			<header className="tt-sub-head">
				<div className="tt-sub-wrap">
					<Crumbs current={topic.title} />
					<h1 className="tt-sub-title">{topic.title}</h1>
					{topic.description ? <p className="tt-sub-lead">{topic.description}</p> : null}
					<div className="tt-sub-meta"><span>{topic.items} mục</span></div>
				</div>
			</header>
			<div className="tt-sub-wrap cd-body">
				<div className="cd-path">
					<h2 className="tt-sub-vh">Lộ trình đọc</h2>
					<ol className="tt-sub-rows">
						{topic.entries.map((entry, i) => <Step key={entry.key} entry={entry} i={i} />)}
					</ol>
				</div>
			</div>
		</div>
	);
}
