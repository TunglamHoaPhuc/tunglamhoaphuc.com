# Đồng bộ Fanpage về bản nháp (RV-20.8)

Màn: **Nội dung › Đồng bộ Fanpage** (`/quan-tri/dong-bo-fanpage`). Tính năng tắt sẵn cho tới khi có mã Trang và mã truy cập.

## Khi bật, hệ thống làm gì

- Đọc 200 bài mới nhất của Trang. Chỉ bài có hashtag `#web` được lấy (`#WEB` cũng được, `#website` thì không).
- Mỗi bài thành một **bản nháp** trong Dòng Chảy Hoằng Pháp, chưa có chuyên mục. Biên tập viên mở bài, chọn chuyên mục, sửa tiêu đề rồi mới xuất bản.
- Tiêu đề là dòng đầu của bài. Ảnh vào Thư viện Media: ảnh đầu làm ảnh bìa, bài nhiều ảnh thì vào thư viện ảnh của bài, tối đa 20 ảnh.
- Mỗi lượt tạo tối đa 5 bản nháp; còn lại lượt sau lấy tiếp. Bài đã lấy không lấy lại, kể cả khi bản nháp đã bị xóa.
- Ảnh tải lỗi vẫn có bản nháp. Lượt chạy ghi "Xong, có lỗi", bài đó nằm trong mục "Có lỗi"; thêm ảnh bằng tay trong bài, lượt sau không tải lại.
- Không lấy video, ảnh của liên kết được chia sẻ và bình luận.
- Máy chủ không nén được ảnh. Trình duyệt của người bấm "Đồng bộ ngay" nén ảnh sang WebP ngay sau lượt chạy, nên giữ trang mở tới khi xong. Sau lượt tự động, mở màn này rồi bấm "Nén … ảnh sang WebP".

## Nhà chùa cần có gì

1. Một tài khoản Facebook đang quản lý Fanpage của chùa.
2. Một ứng dụng (app) trên <https://developers.facebook.com/apps>. Tài khoản ở mục 1 phải có vai trò trong ứng dụng đó. Khi đó mức truy cập Standard là đủ, không cần Meta duyệt ứng dụng.
3. Ba quyền: `pages_show_list`, `pages_read_engagement`, `pages_read_user_content`. Đây đều là quyền đọc; không cấp quyền đăng bài.
4. Trong cài đặt nâng cao của ứng dụng, mục "Require App Secret" phải tắt, vì hệ thống không giữ App Secret.

## Lấy mã

1. Mở <https://developers.facebook.com/tools/explorer>, chọn ứng dụng, chọn ba quyền trên, bấm tạo mã và cho phép đúng Fanpage của chùa. Mã vừa nhận là mã ngắn hạn của người dùng.
2. Đổi mã đó sang mã dài hạn theo hướng dẫn của Meta: <https://developers.facebook.com/docs/facebook-login/guides/access-tokens/get-long-lived/>. Bước này cần App ID và App Secret; người giữ ứng dụng tự làm.
3. Dùng mã dài hạn gọi `/me/accounts`. Trong kết quả, `id` là **mã Trang**, `access_token` là **mã truy cập Trang**. Mã Trang lấy theo cách này không có ngày hết hạn cố định.

Bỏ qua bước 2 thì mã Trang cũng chỉ là mã ngắn hạn, hệ thống sẽ sớm báo mất quyền.

Không gửi mã qua Zalo, email hay ghi vào tài liệu. Chỉ dán thẳng vào màn quản trị.

## Nhập ở đâu

1. Mở **Đồng bộ Fanpage**, kéo xuống phần **Cấu hình**, nhập mã Trang và mã truy cập, bấm **Lưu cấu hình**.
2. Lên phần **Trạng thái**, bấm **Bật đồng bộ**, rồi **Đồng bộ ngay**.
3. Muốn chạy mỗi giờ thì đánh dấu **Tự động đồng bộ mỗi giờ** và lưu. Bản nháp ghi tên người bật.

Mã được mã hóa bằng `ADMIN_ENC_KEY`, không hiện lại, không vào nhật ký và bản sao lưu. Khôi phục từ bản sao lưu hoặc đổi `ADMIN_ENC_KEY` thì phải dán lại mã. Vai trò Super Admin, Admin và Editor được cấu hình và chạy; Author chỉ xem.

## Khi hiện "Mất quyền đọc Trang"

Lượt chạy đã dừng, cấu hình và bản nháp còn nguyên, chế độ tự động tạm ngừng.

| Thông báo | Việc cần làm |
|---|---|
| Mã đã hết hạn hoặc bị thu hồi (mã lỗi 190) | Lấy mã mới, dán vào Cấu hình. Thường do đổi mật khẩu Facebook hoặc gỡ ứng dụng. |
| Không còn quyền đọc bài (mã lỗi 10, 200–299) | Cấp lại ba quyền cho ứng dụng, lấy mã mới. |
| Không tìm thấy Trang (mã lỗi 100/33) | Kiểm tra mã Trang và mã truy cập có cùng một Trang không. |

## Cho người vận hành

- Cần migration `0018_dong-bo-fanpage` trên D1 (hai bảng `facebook_post`, `facebook_run` và quyền `facebookSync`). Áp migration trước, deploy sau. Thiếu bảng thì chỉ màn này báo lỗi.
- Dùng Graph API v27.0. Địa chỉ tài liệu và phiên bản nằm ở đầu `src/admin/facebook/graph.ts`; khi Meta công bố ngày ngừng v27.0 thì đổi `GRAPH_VERSION`.
- Lượt mỗi giờ dùng chung lịch `0 * * * *` đã khai trong `cloudflare.config.ts`.
