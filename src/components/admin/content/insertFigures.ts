// Several library pictures put into the article at once: one transaction, so one "Hoàn tác" takes all of them out.
import type { Editor } from "@tiptap/react";
import { closeHistory } from "@tiptap/pm/history";
import { NodeSelection } from "@tiptap/pm/state";
import type { FigureAttrs } from "./editorExtensions";

type Picture = { id: string; url: string; alt: string; caption: string };
export type FigureContent = { type: "figureImage"; attrs: FigureAttrs };

/** The figures in the order the pictures were picked, with the description and the caption the library holds. */
export const figuresFrom = (items: readonly Picture[]): FigureContent[] =>
	items.map((item) => ({ type: "figureImage", attrs: { src: item.url, mediaId: item.id, alt: (item.alt ?? "").trim(), caption: (item.caption ?? "").trim(), width: null, align: null } }));

export function insertFigures(editor: Editor, figures: FigureContent[]): boolean {
	if (!figures.length) return false;
	return editor
		.chain()
		.focus()
		.command(({ tr }) => {
			// The history joins changes made within half a second: without this, undoing the pictures could also take back the words typed just before.
			closeHistory(tr);
			return true;
		})
		.command(({ state, commands }) => {
			const { selection } = state;
			// A picture that is selected stays: the new ones go after it.
			const at = selection instanceof NodeSelection ? selection.to : { from: selection.from, to: selection.to };
			return commands.insertContentAt(at, figures);
		})
		.run();
}
