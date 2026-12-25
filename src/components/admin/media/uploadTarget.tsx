"use client";

// Which folder the pictures of an article or of a holding go to: Năm / Tháng / Sự kiện. The screen says what is being written
// (UploadSubject); every upload inside it, the library's box of the picture picker included, files its pictures there and says so beforehand.
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { MONTH_KEY, monthOf, type FolderTree } from "@/admin/media/folderTreePath";
import { api } from "../api";
import { vietnamToday } from "../content/time";
import { errorText } from "../ui";
import { useDebounced, useLoader } from "./imageTools";
import type { UploadTarget } from "./uploadPicture";

type Subject = { month: string; name: string; postId: string | null };
const SubjectContext = createContext<Subject | null>(null);

/** `day` (YYYY-MM-DD) is when it takes place, or when it is published; without one, today in Vietnam counts. A post that belongs to a holding is filed with the holding (the server looks). */
export function UploadSubject({ on = true, day, name, postId = null, children }: { /** False: nothing is filed by itself (a page, a teaching). */ on?: boolean; day: string; name: string; postId?: string | null; children: ReactNode }) {
	const month = monthOf(day, vietnamToday());
	const subject = useMemo(() => (on ? { month, name: name.trim().slice(0, 300), postId } : null), [on, month, name, postId]);
	return <SubjectContext value={subject}>{children}</SubjectContext>;
}

const TREE = "media/folders/tree";
const words = (path: string[]) => path.join(" / ");

function FolderLine({ tree }: { tree: FolderTree }) {
	const path = <strong>{words(tree.path)}</strong>;
	if (tree.folderId) return <p className="tq-hint">Ảnh mới vào thư mục {path} của kho Media.</p>;
	if (tree.canCreate) return <p className="tq-hint">Ảnh mới vào thư mục {path} của kho Media. Thư mục được tạo khi bạn tải ảnh.</p>;
	return (
		<p className="tq-hint">
			Kho Media chưa có thư mục {path} và bạn chưa có quyền tạo thư mục, nên ảnh mới chưa thuộc thư mục nào. Ảnh vẫn tải lên được.
		</p>
	);
}

export type UploadPlace = {
	/** False outside an article or a holding: there the person picks the folder. */
	automatic: boolean;
	/** The month of the article or holding, for pictures the person files by hand. */
	month: string;
	/** Says beforehand where the pictures go. */
	line: ReactNode;
	/** Asked once for each upload, not for each picture: makes what is missing. Never fails: pictures without a folder are better than none. */
	ready: () => Promise<UploadTarget & { notice: string }>;
};

/** `enabled` false asks the server nothing (a screen that may not send pictures). */
export function useUploadPlace(enabled: boolean): UploadPlace {
	const subject = useContext(SubjectContext);
	const name = useDebounced(subject?.name ?? "", 600);
	const month = subject?.month ?? "";
	const query = enabled && MONTH_KEY.test(month) ? new URLSearchParams({ month, name, ...(subject?.postId ? { postId: subject.postId } : {}) }).toString() : "";
	const look = useLoader<FolderTree | null>(() => (query ? api<FolderTree>("GET", `${TREE}?${query}`) : Promise.resolve(null)), query);
	return {
		automatic: subject !== null,
		month: look.data?.month || month,
		line: !query ? null : look.error ? <p className="tq-hint">Chưa xem được thư mục của ảnh mới. Ảnh vẫn tải lên được.</p> : look.data ? <FolderLine tree={look.data} /> : null,
		ready: async () => {
			if (!subject) return { folderId: null, photoMonth: "", notice: "" };
			try {
				const made = await api<FolderTree>("POST", TREE, subject);
				look.reload();
				return { folderId: made.folderId, photoMonth: made.month, notice: "" };
			} catch (error) {
				return { folderId: null, photoMonth: subject.month, notice: `Chưa tạo được thư mục cho ảnh, nên ảnh lần này chưa thuộc thư mục nào. ${errorText(error)}` };
			}
		},
	};
}
