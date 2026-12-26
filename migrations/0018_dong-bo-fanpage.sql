-- Đồng bộ Fanpage về bản nháp (RV-20.8). CHỈ THÊM: hai bảng mới và quyền của module mới; không sửa dòng nào đang có.
-- facebook_post: mỗi bài #web đã gặp là một dòng, khóa chính là mã bài Facebook, nên hai lượt chạy chồng nhau không thể sinh hai bản nháp.
CREATE TABLE `facebook_post` (
	`fb_id` text PRIMARY KEY NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`permalink` text DEFAULT '' NOT NULL,
	`published_at` text,
	`status` text NOT NULL,
	`post_id` text,
	`media` text DEFAULT '[]' NOT NULL,
	`gallery_pending` integer DEFAULT false NOT NULL,
	`image_error` text DEFAULT '' NOT NULL,
	`error` text DEFAULT '' NOT NULL,
	`run_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `facebook_post_status` ON `facebook_post` (`status`,`published_at`);--> statement-breakpoint
CREATE INDEX `facebook_post_post` ON `facebook_post` (`post_id`);--> statement-breakpoint
CREATE TABLE `facebook_run` (
	`id` text PRIMARY KEY NOT NULL,
	`mode` text NOT NULL,
	`status` text NOT NULL,
	`reason` text DEFAULT '' NOT NULL,
	`scanned` integer DEFAULT 0 NOT NULL,
	`found` integer DEFAULT 0 NOT NULL,
	`created` integer DEFAULT 0 NOT NULL,
	`existing` integer DEFAULT 0 NOT NULL,
	`failed` integer DEFAULT 0 NOT NULL,
	`message` text DEFAULT '' NOT NULL,
	`started_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`finished_at` text,
	`user_id` text
);
--> statement-breakpoint
-- Khóa lượt chạy: mỗi lúc chỉ có một dòng 'running'; quá expires_at thì lượt sau được thu lại khóa.
CREATE UNIQUE INDEX `facebook_run_one` ON `facebook_run` (`status`) WHERE `status` = 'running';--> statement-breakpoint
CREATE INDEX `facebook_run_started` ON `facebook_run` (`started_at`);--> statement-breakpoint
-- The sample roles that are in the database get the new module at the level they have for "Đồng bộ YouTube" (migration 0014). A role somebody
-- made gets nothing: the owner grants it on the screen Vai trò. Rows only added; running it twice changes nothing.
INSERT OR IGNORE INTO `role_permission` (`role_id`, `module`, `action`, `scope`)
SELECT `role`.`id`, 'facebookSync', `a`.`value`, 'all' FROM `role` JOIN json_each('["view","create","update","delete","publish"]') AS `a`
	WHERE `role`.`id` = 'role-super-admin'
		OR (`role`.`id` IN ('role-admin', 'role-editor') AND `a`.`value` IN ('view', 'create', 'update'))
		OR (`role`.`id` = 'role-author' AND `a`.`value` = 'view');
