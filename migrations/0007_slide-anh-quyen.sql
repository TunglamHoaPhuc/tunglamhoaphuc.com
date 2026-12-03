-- Quyền cho mục "Slide ảnh Lịch tu học" (module quoteImages). Vai trò đã có trong CSDL chưa có dòng quyền nào cho module mới
-- nên bị chặn ("Bạn không có quyền xem mục này"). Cấp đúng mức của vai trò mẫu trong catalog.ts; chỉ thêm dòng, không sửa dòng cũ.
INSERT OR IGNORE INTO `role_permission` (`role_id`, `module`, `action`, `scope`)
SELECT r.`id`, 'quoteImages', a.`action`, 'all'
FROM `role` r
JOIN (SELECT 'view' AS `action` UNION ALL SELECT 'create' UNION ALL SELECT 'update' UNION ALL SELECT 'delete') a
WHERE r.`id` IN ('role-super-admin', 'role-admin', 'role-editor');--> statement-breakpoint
INSERT OR IGNORE INTO `role_permission` (`role_id`, `module`, `action`, `scope`)
SELECT `id`, 'quoteImages', 'view', 'all' FROM `role` WHERE `id` = 'role-author';
