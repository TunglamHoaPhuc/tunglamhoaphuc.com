// RV-30.7: bốn trụ cột ở cuối trang chi tiết. Chưa có tài liệu nào của chùa định nghĩa bốn trụ cột này: đây là bốn mục nội dung của trang
// có trang chi tiết, dùng làm mặc định cho tới khi chủ dự án xác nhận. Đổi ở đây là đổi ở mọi trang.
export const PILLARS = [
	{ path: "/tong-chi-tu-hoc", title: "Tông Chỉ Tu Học", icon: "/images/icons/icon-tong-chi-tu-hoc-256.webp" },
	{ path: "/dong-chay-hoang-phap", title: "Dòng Chảy Hoằng Pháp", icon: "/images/icons/icon-dong-chay-hoang-phap-128.webp" },
	{ path: "/vu-tru-phat-giao", title: "Vũ Trụ Phật Giáo", icon: "/images/icons/icon-cac-khu-vuc-noi-bat-160.webp" },
	{ path: "/tri-tue-phat-phap", title: "Trí Tuệ Phật Pháp", icon: "/images/icons/icon-tri-tue-phat-phap-128.webp" },
] as const;

export type PillarPath = (typeof PILLARS)[number]["path"];
