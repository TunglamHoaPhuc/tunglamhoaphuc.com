// RV-13.2: trang Liên hệ ở một bản dịch. Địa chỉ, giờ mở cửa, vai trò… chưa có bản dịch đã duyệt thì để trống (thẻ đó không hiện), như chân trang.
import { type ContactPageData, contactPageFrom } from "@/lib/v3-contact";
import type { Strings } from "./giao-dien";
import { settingsIn } from "./khung";

export function contactIn(settings: Record<string, unknown>, failed: boolean, strings: Strings): ContactPageData {
	const data = contactPageFrom(failed ? {} : settingsIn(settings, strings), failed);
	return {
		...data,
		// Tên đứng một mình: chữ "Chùa" đứng trước tên là cách viết tiếng Việt.
		title: data.name,
		// Bản đồ tìm theo địa chỉ thì tìm bằng địa chỉ gốc, không phải bản dịch của nó.
		mapEmbedUrl: contactPageFrom(settings, failed).mapEmbedUrl,
	};
}
