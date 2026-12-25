// CK-01.1: nhận biểu mẫu đăng ký khóa tu. Route duy nhất của trang công khai ghi vào D1 (qua src/lib/dang-ky/store.ts). Không lưu đệm.
import { submitRegistration } from "@/lib/dang-ky/submit";
import { siteDb } from "@/lib/v3-db";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
	return submitRegistration(request, await siteDb());
}
