CREATE TABLE `translation` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`ref_id` text NOT NULL,
	`lang` text NOT NULL,
	`draft` text NOT NULL,
	`approved` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`source_hash` text DEFAULT '' NOT NULL,
	`approved_source_hash` text,
	`translators` text DEFAULT '[]' NOT NULL,
	`translated_by` text,
	`translated_at` text,
	`approved_by` text,
	`approved_at` text,
	`external_reviewer` text DEFAULT '' NOT NULL,
	`created_at` text,
	`updated_at` text,
	`created_by` text,
	`updated_by` text,
	`version` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `translation_item` ON `translation` (`kind`,`ref_id`,`lang`);--> statement-breakpoint
CREATE TABLE `translation_term` (
	`id` text PRIMARY KEY NOT NULL,
	`vi` text NOT NULL,
	`en` text DEFAULT '' NOT NULL,
	`zh` text DEFAULT '' NOT NULL,
	`ja` text DEFAULT '' NOT NULL,
	`bo` text DEFAULT '' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`reviewer` text DEFAULT '' NOT NULL,
	`created_at` text,
	`updated_at` text,
	`created_by` text,
	`updated_by` text,
	`version` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `translation_term_vi` ON `translation_term` (`vi`);--> statement-breakpoint
-- Quyền module "translations": Super Admin, Admin đủ quyền; Editor dịch và duyệt; Author chỉ dịch (lưu nháp), không duyệt. Vai trò tự tạo không được thêm quyền nào.
INSERT OR IGNORE INTO `role_permission` (`role_id`, `module`, `action`, `scope`)
SELECT `role`.`id`, 'translations', `a`.`value`, 'all' FROM `role` JOIN json_each('["view","create","update","delete","publish"]') AS `a`
	WHERE `role`.`id` IN ('role-super-admin', 'role-admin', 'role-editor') OR (`role`.`id` = 'role-author' AND `a`.`value` IN ('view', 'update'));
