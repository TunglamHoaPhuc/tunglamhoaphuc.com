CREATE TABLE `series` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`section` text NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`cover_media_id` text,
	`position` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'published' NOT NULL,
	`created_at` text,
	`updated_at` text,
	`created_by` text,
	`updated_by` text,
	`deleted_at` text,
	`deleted_by` text,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`cover_media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `series_section_slug` ON `series` (`section`,`slug`) WHERE `deleted_at` IS NULL;--> statement-breakpoint
ALTER TABLE `post` ADD `series_id` text REFERENCES series(id);--> statement-breakpoint
ALTER TABLE `post` ADD `series_position` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `post_series` ON `post` (`series_id`,`series_position`);--> statement-breakpoint
-- Roles that already exist in the database get the new rights at the level they have on the home page (for the page)
-- and on posts (for series); "own" scope on posts is not carried over, as series have no owner check, and the sample
-- role Author only looks at series (it may create posts, but not series). Rows only added.
INSERT OR IGNORE INTO `role_permission` (`role_id`, `module`, `action`, `scope`)
SELECT `role_id`, 'pageTriTue', `action`, `scope` FROM `role_permission` WHERE `module` = 'home' AND `action` IN ('view', 'update', 'publish');--> statement-breakpoint
INSERT OR IGNORE INTO `role_permission` (`role_id`, `module`, `action`, `scope`)
SELECT `role_id`, 'series', `action`, 'all' FROM `role_permission` WHERE `module` = 'posts' AND `scope` = 'all' AND `action` IN ('view', 'create', 'update', 'delete')
	AND (`role_id` != 'role-author' OR `action` = 'view');
