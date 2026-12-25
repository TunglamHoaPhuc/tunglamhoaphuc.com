-- Đồng bộ YouTube về bản nháp (RV-20.1, RV-20.5, RV-20.6). CHỈ THÊM: hai bảng mới và quyền của module mới; không sửa dòng nào đang có.
-- youtube_video: mỗi video đã gặp là một dòng, khóa chính là mã video, nên hai lượt chạy chồng nhau không thể sinh hai bản nháp.
CREATE TABLE `youtube_video` (
	`video_id` text PRIMARY KEY NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`published_at` text,
	`is_short` integer DEFAULT false NOT NULL,
	`status` text NOT NULL,
	`post_id` text,
	`cover_media_id` text,
	`cover_error` text DEFAULT '' NOT NULL,
	`error` text DEFAULT '' NOT NULL,
	`hashtags` text DEFAULT '[]' NOT NULL,
	`playlists` text DEFAULT '[]' NOT NULL,
	`reviewed_at` text,
	`reviewed_by` text,
	`run_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `youtube_video_status` ON `youtube_video` (`status`,`published_at`);--> statement-breakpoint
CREATE INDEX `youtube_video_post` ON `youtube_video` (`post_id`);--> statement-breakpoint
CREATE TABLE `youtube_run` (
	`id` text PRIMARY KEY NOT NULL,
	`mode` text NOT NULL,
	`status` text NOT NULL,
	`found` integer DEFAULT 0 NOT NULL,
	`created` integer DEFAULT 0 NOT NULL,
	`existing` integer DEFAULT 0 NOT NULL,
	`skipped` integer DEFAULT 0 NOT NULL,
	`failed` integer DEFAULT 0 NOT NULL,
	`message` text DEFAULT '' NOT NULL,
	`started_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`finished_at` text,
	`user_id` text
);
--> statement-breakpoint
-- Khóa lượt chạy: mỗi lúc chỉ có một dòng 'running'; quá expires_at thì lượt sau được thu lại khóa.
CREATE UNIQUE INDEX `youtube_run_one` ON `youtube_run` (`status`) WHERE `status` = 'running';--> statement-breakpoint
CREATE INDEX `youtube_run_started` ON `youtube_run` (`started_at`);--> statement-breakpoint
-- The sample roles that are in the database get the new module at the level the code gives them (src/admin/rbac/catalog.ts): Super Admin
-- everything, Admin and Editor look, run and change, Author only looks. A role somebody made gets nothing: the owner grants it on the
-- screen Vai trò. Rows only added; running it twice changes nothing.
INSERT OR IGNORE INTO `role_permission` (`role_id`, `module`, `action`, `scope`)
SELECT `role`.`id`, 'youtubeSync', `a`.`value`, 'all' FROM `role` JOIN json_each('["view","create","update","delete","publish"]') AS `a`
	WHERE `role`.`id` = 'role-super-admin'
		OR (`role`.`id` IN ('role-admin', 'role-editor') AND `a`.`value` IN ('view', 'create', 'update'))
		OR (`role`.`id` = 'role-author' AND `a`.`value` = 'view');
