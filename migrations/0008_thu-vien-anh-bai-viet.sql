-- Quyền cho module "Thư viện ảnh bài viết" (postGallery). Số 0008 là TẠM: đối chiếu bảng d1_migrations của D1 thật
-- trước khi áp, đổi số nếu đã có migration khác chiếm chỗ. CHỈ THÊM dòng, không sửa dòng cũ.
-- Vai trò đã có và đang có posts.view / posts.update nhận postGallery.view / postGallery.update, scope 'all':
-- route không khai own, bài của ai do dịch vụ kiểm (posts.update:own), nên scope 'own' sẽ bị chặn ở cổng.
INSERT OR IGNORE INTO `role_permission` (`role_id`, `module`, `action`, `scope`)
SELECT DISTINCT `role_id`, 'postGallery', `action`, 'all' FROM `role_permission` WHERE `module` = 'posts' AND `action` IN ('view', 'update');
