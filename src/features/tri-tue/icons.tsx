// Biểu tượng của trang Trí Tuệ Phật Pháp: SVG nét đơn, thừa hưởng màu chữ (currentColor), trang trí nên ẩn khỏi trình đọc màn hình.
import type { ReactNode, SVGProps } from "react";
import type { Kind } from "@/lib/tlhp-site/triTueSettings";

const Svg = ({ children, ...rest }: SVGProps<SVGSVGElement> & { children: ReactNode }) => (
	<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...rest}>
		{children}
	</svg>
);

export const ArrowIcon = () => (
	<Svg>
		<path d="M7 17 17 7M8 7h9v9" />
	</Svg>
);
export const PlayIcon = () => (
	<Svg fill="currentColor" stroke="none">
		<path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />
	</Svg>
);
export const BookIcon = () => (
	<Svg>
		<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5v-16ZM4 21.5A2.5 2.5 0 0 1 6.5 19H20M9 7.5h6" />
	</Svg>
);
export const ArticleIcon = () => (
	<Svg>
		<path d="M6 3h9l4 4v14H6V3ZM14 3v5h5M9 12h7M9 16h7" />
	</Svg>
);
export const AudioIcon = () => (
	<Svg>
		<path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H5a1 1 0 0 1-1-1v-5ZM20 14h-3v6h2a1 1 0 0 0 1-1v-5Z" />
	</Svg>
);
export const VideoIcon = () => (
	<Svg>
		<rect x="3" y="5" width="18" height="14" rx="3" />
		<path d="m10.5 9.5 4 2.5-4 2.5v-5Z" fill="currentColor" />
	</Svg>
);
export const LayersIcon = () => (
	<Svg>
		<path d="m12 3 9 4.5-9 4.5-9-4.5L12 3ZM3 12l9 4.5 9-4.5M3 16.5 12 21l9-4.5" />
	</Svg>
);
export const SearchIcon = () => (
	<Svg>
		<circle cx="11" cy="11" r="6.5" />
		<path d="m16 16 4.5 4.5" />
	</Svg>
);
export const ChevronIcon = () => (
	<Svg>
		<path d="m9 6 6 6-6 6" />
	</Svg>
);

export const KIND_ICON: Record<Kind, () => ReactNode> = { book: BookIcon, article: ArticleIcon, audio: AudioIcon, video: VideoIcon };
