-- Chủ đề (tag) dùng chung cho bài viết, bảo tượng, sách (RV-30) và chùa của bài viết (RV-28.1). Chỉ thêm: hai bảng mới và một cột có giá trị mặc định.
CREATE TABLE `topic` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`title` text NOT NULL,
	`group_name` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`keywords` text DEFAULT '[]' NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`merged_into` text,
	`created_at` text,
	`updated_at` text,
	`created_by` text,
	`updated_by` text,
	`deleted_at` text,
	`deleted_by` text,
	`version` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `topic_slug` ON `topic` (`slug`) WHERE `deleted_at` IS NULL;--> statement-breakpoint
CREATE INDEX `topic_group` ON `topic` (`group_name`,`position`);--> statement-breakpoint
CREATE TABLE `topic_item` (
	`topic_id` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`topic_id`, `entity_type`, `entity_id`),
	FOREIGN KEY (`topic_id`) REFERENCES `topic`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `topic_item_entity` ON `topic_item` (`entity_type`,`entity_id`);--> statement-breakpoint
ALTER TABLE `post` ADD `temple` text DEFAULT '' NOT NULL;--> statement-breakpoint
-- The sample roles that are in the database get the new module at the level the code gives them (src/admin/rbac/catalog.ts): Super Admin,
-- Admin and Editor everything, Author only looks. A role somebody made gets nothing: the owner grants it on the screen Vai trò. Rows only
-- added; running it twice changes nothing.
INSERT OR IGNORE INTO `role_permission` (`role_id`, `module`, `action`, `scope`)
SELECT `role`.`id`, 'topics', `a`.`value`, 'all' FROM `role` JOIN json_each('["view","create","update","delete","publish"]') AS `a`
	WHERE `role`.`id` = 'role-super-admin' OR (`role`.`id` IN ('role-admin', 'role-editor') AND `a`.`value` != 'publish') OR (`role`.`id` = 'role-author' AND `a`.`value` = 'view');
