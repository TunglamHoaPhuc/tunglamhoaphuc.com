// What the admin API answers for RV-33 (docs/superpowers/specs/2026-12-22-rv-33-khoa-tu-design.md, section 5). Types only: the admin screens
// import this file, so nothing of the server may be imported here.
import type { EventDoc } from "@/libs/eventSeries/document";

export type SeriesStatus = "published" | "draft";
export type InstanceStatus = "draft" | "published" | "hidden";

export type SeriesItem = {
	id: string;
	slug: string;
	title: string;
	description: string;
	coverMediaId: string | null;
	coverUrl: string | null;
	status: SeriesStatus;
	position: number;
	/** Holdings that are not in the trash. */
	instanceCount: number;
	/** Of those, how many are published. */
	liveCount: number;
	/** A holding of it was public once (even one taken off or in the trash since): its address no longer changes. */
	slugLocked: boolean;
	version: number;
	publicPath: string;
};

export type InstanceRow = {
	id: string;
	slug: string;
	title: string;
	startDate: string;
	endDate: string;
	status: InstanceStatus;
	/** The draft differs from what was last published; a holding never published always has changes. */
	hasChanges: boolean;
	updatedAt: string | null;
};

export type SeriesDetail = SeriesItem & { instances: InstanceRow[] };

export type Target = {
	target: "event" | "news" | "talk" | "linked";
	/** Where it shows, in words: "Lịch tu học", "Dòng Chảy Hoằng Pháp", "Trí Tuệ Phật Pháp"… */
	label: string;
	title: string;
	/**
	 * What a publish or unpublish did with it; in InstanceDetail.targets, how it stands now ("unchanged": on the site).
	 * "hidden": the holding itself hid it (or never showed it yet), so the next publish shows it.
	 * "kept_hidden": somebody took it off by hand (hidden, back to draft, or scheduled for later): publishing writes the changed fields but
	 * leaves it off the site.
	 */
	action: "created" | "updated" | "unchanged" | "linked" | "hidden" | "kept_hidden";
	/**
	 * True when the record was edited by hand after the holding hid it. In InstanceDetail.targets (action "hidden") it warns that the next
	 * publish shows those edits; in the answer of that publish it says it did. Absent otherwise.
	 */
	editedElsewhere?: boolean;
	adminPath: string;
	/** Null while the public cannot open it. */
	publicPath: string | null;
};

export type LinkedItem = { type: "event" | "post"; id: string; title: string; date: string; adminPath: string };

export type InstanceDetail = InstanceRow & {
	series: { id: string; slug: string; title: string };
	doc: EventDoc;
	version: number;
	publishedAt: string | null;
	/** The address was public once: it no longer changes. */
	slugLocked: boolean;
	/** Every mediaId of the document that is still in the library. */
	media: Record<string, { url: string; thumbUrl: string }>;
	linkedItems: LinkedItem[];
	/** The records tied to this holding now. */
	targets: Target[];
	publicPath: string;
	/** On www. */
	publicUrl: string;
	rights: { update: boolean; publish: boolean; delete: boolean };
	aiAvailable: boolean;
};

export type PublishResult = { instance: InstanceDetail; targets: Target[] };
export type PreviewLink = { url: string; expiresAt: string };
export type SuggestedPoints = { points: string[] };
/** GET event-instances/link-options?type=event|post&q=&instance=: with `instance`, what that holding already has attached is offered too. */
export type LinkOptions = { items: LinkedItem[] };
/** In the error of a publish or unpublish that stopped midway: what was finished (`error.targets`); pressing again carries on. */
export type PublishErrorExtra = { targets?: Target[] };
