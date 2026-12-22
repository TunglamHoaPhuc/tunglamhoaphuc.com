CREATE TABLE `event_instance` (
	`id` text PRIMARY KEY NOT NULL,
	`series_id` text NOT NULL,
	`slug` text NOT NULL,
	`title` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`draft_json` text NOT NULL,
	`published_json` text,
	`published_at` text,
	`first_published_at` text,
	`preview_nonce` text NOT NULL,
	`publishing_at` text,
	`created_at` text,
	`updated_at` text,
	`created_by` text,
	`updated_by` text,
	`deleted_at` text,
	`deleted_by` text,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`series_id`) REFERENCES `event_series`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `event_instance_slug` ON `event_instance` (`series_id`,`slug`) WHERE `deleted_at` IS NULL;--> statement-breakpoint
CREATE INDEX `event_instance_dates` ON `event_instance` (`series_id`,`start_date`);--> statement-breakpoint
CREATE TABLE `event_instance_link` (
	`instance_id` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`role` text NOT NULL,
	`talk_key` text DEFAULT '' NOT NULL,
	`managed` integer DEFAULT false NOT NULL,
	`synced` text DEFAULT '{}' NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`entity_type`, `entity_id`),
	FOREIGN KEY (`instance_id`) REFERENCES `event_instance`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `event_instance_link_instance` ON `event_instance_link` (`instance_id`);--> statement-breakpoint
CREATE TABLE `event_series` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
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
CREATE UNIQUE INDEX `event_series_slug` ON `event_series` (`slug`) WHERE `deleted_at` IS NULL;--> statement-breakpoint
-- The sample roles that are in the database get the new module at the level the code gives them (src/admin/rbac/catalog.ts): Super Admin,
-- Admin and Editor everything, Author only looks. A role somebody made gets nothing: the owner grants it on the screen Vai trò. Rows only
-- added; running it twice changes nothing.
INSERT OR IGNORE INTO `role_permission` (`role_id`, `module`, `action`, `scope`)
SELECT `role`.`id`, 'eventSeries', `a`.`value`, 'all' FROM `role` JOIN json_each('["view","create","update","delete","publish"]') AS `a`
	WHERE `role`.`id` IN ('role-super-admin', 'role-admin', 'role-editor') OR (`role`.`id` = 'role-author' AND `a`.`value` = 'view');
