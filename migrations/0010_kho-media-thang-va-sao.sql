-- Kho Media (RV-22.1, RV-22.6): tháng của ảnh và dấu ★ "ảnh đẹp". CHỈ THÊM hai cột và một chỉ mục vào `media`; không sửa dòng nào.
-- Tháng của ảnh cũ KHÔNG điền ở đây: scripts/media-photo-month.ts sinh tệp SQL riêng để chủ dự án duyệt riêng.
-- Đối chiếu bảng d1_migrations của D1 thật trước khi áp; số 0010 phải còn trống.
ALTER TABLE `media` ADD `photo_month` text;--> statement-breakpoint
ALTER TABLE `media` ADD `starred` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `media_photo_month` ON `media` (`photo_month`,`id`);
