-- CK-01: đăng ký khóa tu trên trang công khai, màn quản lý trong admin và thư nhắc. Chỉ thêm: cột mới của `registration` đều có giá trị mặc
-- định, ba bảng mới, và dòng quyền của module `registrations`. Không sửa, không xóa dữ liệu đang có.
--
-- `phone_key`: số điện thoại đã chuẩn hóa (0xxxxxxxxx), để cùng một người gửi hai lần cho cùng một khóa không thành hai dòng.
-- `consent_at`: lúc người đăng ký đồng ý cho dùng dữ liệu; `retention_days`: số ngày lưu đã hứa với họ trên biểu mẫu lúc đó.
-- `confirm_hash`: SHA-256 của mã mở trang xác nhận (mã gốc không lưu ở đâu).
ALTER TABLE `registration` ADD `phone_key` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `registration` ADD `consent_at` text;--> statement-breakpoint
ALTER TABLE `registration` ADD `retention_days` integer;--> statement-breakpoint
ALTER TABLE `registration` ADD `confirm_hash` text;--> statement-breakpoint
ALTER TABLE `registration` ADD `updated_at` text;--> statement-breakpoint
ALTER TABLE `registration` ADD `version` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `registration_event_phone` ON `registration` (`event_id`, `phone_key`) WHERE `phone_key` <> '' AND `status` <> 'cancelled';--> statement-breakpoint
CREATE UNIQUE INDEX `registration_confirm` ON `registration` (`confirm_hash`) WHERE `confirm_hash` IS NOT NULL;--> statement-breakpoint
-- Mỗi đăng ký có nhiều nhất một thư nhắc: khóa chính là chính đăng ký đó, nên tác vụ chạy lại hay chạy chồng không gửi lần hai.
CREATE TABLE `registration_reminder` (
	`registration_id` integer PRIMARY KEY NOT NULL,
	`event_date` text NOT NULL,
	`status` text DEFAULT 'claimed' NOT NULL,
	`claimed_at` text NOT NULL,
	`sent_at` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`error` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`registration_id`) REFERENCES `registration`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
-- Muối ngẫu nhiên của từng ngày: băm địa chỉ mạng khi đếm lượt gửi và ký biểu mẫu. Xóa muối cũ là không ai lần ngược được nữa.
CREATE TABLE `registration_salt` (
	`day` text PRIMARY KEY NOT NULL,
	`salt` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `registration_throttle` (
	`key` text PRIMARY KEY NOT NULL,
	`day` text NOT NULL,
	`count` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `registration_throttle_day` ON `registration_throttle` (`day`);--> statement-breakpoint
-- Dữ liệu cá nhân: chỉ Super Admin và Admin được cấp sẵn. Vai trò khác không có quyền nào; chủ dự án cấp ở màn Vai trò khi cần. Chạy lại không đổi gì.
INSERT OR IGNORE INTO `role_permission` (`role_id`, `module`, `action`, `scope`)
SELECT `role`.`id`, 'registrations', `a`.`value`, 'all' FROM `role` JOIN json_each('["view","create","update","delete","publish"]') AS `a`
	WHERE `role`.`id` IN ('role-super-admin', 'role-admin');
