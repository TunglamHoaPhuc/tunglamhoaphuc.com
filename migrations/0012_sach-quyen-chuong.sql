CREATE TABLE `book` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`title` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`draft_json` text NOT NULL,
	`published_json` text,
	`published_at` text,
	`first_published_at` text,
	`created_at` text,
	`updated_at` text,
	`created_by` text,
	`updated_by` text,
	`deleted_at` text,
	`deleted_by` text,
	`version` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `book_slug` ON `book` (`slug`) WHERE `deleted_at` IS NULL;--> statement-breakpoint
CREATE TABLE `book_volume` (
	`id` text PRIMARY KEY NOT NULL,
	`book_id` text NOT NULL,
	`title` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`created_at` text,
	`updated_at` text,
	`created_by` text,
	`updated_by` text,
	`deleted_at` text,
	`deleted_by` text,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `book_volume_book` ON `book_volume` (`book_id`,`position`);--> statement-breakpoint
CREATE TABLE `book_chapter` (
	`id` text PRIMARY KEY NOT NULL,
	`book_id` text NOT NULL,
	`volume_id` text NOT NULL,
	`slug` text NOT NULL,
	`title` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`body_html` text DEFAULT '' NOT NULL,
	`published_html` text,
	`audio_url` text DEFAULT '' NOT NULL,
	`audio_duration` text DEFAULT '' NOT NULL,
	`created_at` text,
	`updated_at` text,
	`created_by` text,
	`updated_by` text,
	`deleted_at` text,
	`deleted_by` text,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`volume_id`) REFERENCES `book_volume`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `book_chapter_slug` ON `book_chapter` (`book_id`,`slug`) WHERE `deleted_at` IS NULL;--> statement-breakpoint
CREATE INDEX `book_chapter_volume` ON `book_chapter` (`volume_id`,`position`);--> statement-breakpoint
-- The sample roles that are in the database get the new module at the level the code gives them (src/admin/rbac/catalog.ts): Super Admin,
-- Admin and Editor everything, Author only looks. A role somebody made gets nothing: the owner grants it on the screen Vai trò. Rows only
-- added; running it twice changes nothing.
INSERT OR IGNORE INTO `role_permission` (`role_id`, `module`, `action`, `scope`)
SELECT `role`.`id`, 'books', `a`.`value`, 'all' FROM `role` JOIN json_each('["view","create","update","delete","publish"]') AS `a`
	WHERE `role`.`id` IN ('role-super-admin', 'role-admin', 'role-editor') OR (`role`.`id` = 'role-author' AND `a`.`value` = 'view');
