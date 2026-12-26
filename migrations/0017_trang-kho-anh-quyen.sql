-- Quyền cho màn "Trang Kho Ảnh Tư Liệu" (module pageKhoAnh). Vai trò đã có trong CSDL được cấp đúng mức đang có với
-- Trang chủ (xem, sửa, xuất bản), như 0006 đã làm cho pageTriTue. Chỉ thêm dòng, không sửa dòng cũ.
INSERT OR IGNORE INTO `role_permission` (`role_id`, `module`, `action`, `scope`)
SELECT `role_id`, 'pageKhoAnh', `action`, `scope` FROM `role_permission` WHERE `module` = 'home' AND `action` IN ('view', 'update', 'publish');
