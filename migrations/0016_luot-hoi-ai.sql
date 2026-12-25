-- Trợ lý hỏi đáp (RV-03.5): số câu đã trả lời theo ngày UTC. Trang công khai cộng dồn, admin chỉ đọc.
CREATE TABLE `assistant_usage` (
	`day` text PRIMARY KEY NOT NULL,
	`asked` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
-- The sample roles that are in the database get the new module at the level the code gives them (src/admin/rbac/catalog.ts): Super Admin
-- everything, Admin sees and changes. Editor, Author and a role somebody made get nothing: the owner grants it on the screen Vai trò.
-- Rows only added; running it twice changes nothing.
INSERT OR IGNORE INTO `role_permission` (`role_id`, `module`, `action`, `scope`)
SELECT `role`.`id`, 'assistant', `a`.`value`, 'all' FROM `role` JOIN json_each('["view","create","update","delete","publish"]') AS `a`
	WHERE `role`.`id` = 'role-super-admin' OR (`role`.`id` = 'role-admin' AND `a`.`value` IN ('view', 'update'));
