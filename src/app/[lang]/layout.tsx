// RV-13.2: khung của một bản dịch. Menu, chân trang và chữ trong mã đổi sang bộ chữ ĐÃ DUYỆT của ngôn ngữ đó. Đoạn đầu không phải ngôn ngữ
// đang mở thì khung này không làm gì: chính trang bên trong trả 404 hoặc chuyển hướng.
import type { ReactNode } from "react";
import { LangProvider } from "@/components/public/ngon-ngu/NgonNgu";
import { SiteChromeProvider } from "@/components/public/SiteChrome";
import { chromeIn } from "@/lib/ngon-ngu/khung";
import { opened } from "@/lib/ngon-ngu/trang";
import { loadSiteChrome } from "@/lib/v3-chrome";

// Phông chữ Tạng: chỉ trang tiếng Tạng xin (như trang tự học Tiếng Tạng). Chữ Hán, chữ Nhật dùng phông có sẵn của máy người đọc.
const TIBETAN_FONT = "https://fonts.googleapis.com/css2?family=Noto+Serif+Tibetan:wght@400;700&display=swap";

export default async function LangLayout({ children, params }: { children: ReactNode; params: Promise<{ lang: string }> }) {
	const at = await opened((await params).lang);
	if (!at) return children;
	const { lang, strings } = at;
	const chrome = await chromeIn(await loadSiteChrome(), lang, strings);
	const page = (
		<LangProvider lang={lang} strings={strings}>
			<SiteChromeProvider value={chrome}>{children}</SiteChromeProvider>
		</LangProvider>
	);
	if (lang !== "bo") return page;
	return (
		<div className="tlhp-chu-tang">
			<link rel="stylesheet" href={TIBETAN_FONT} precedence="default" />
			{page}
		</div>
	);
}
