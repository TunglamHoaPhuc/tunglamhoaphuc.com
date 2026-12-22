# RV-33: kế hoạch và phân công

Đặc tả: `docs/superpowers/specs/2026-12-22-rv-33-khoa-tu-design.md`. Hợp đồng dữ liệu: `src/libs/eventSeries/document.ts`.
Worktree admin `.claude/worktrees/rv33-admin` (nhánh `feat/rv-33-khoa-tu-admin`, từ `origin/main` 8f696d8); V3 `.claude/worktrees/rv33-v3` (nhánh `feat/rv-33-khoa-tu-v3`, từ `origin/v3` 91f93f2).

| # | Việc | Người làm | Tệp được đụng | Xong khi |
|---|---|---|---|---|
| 0 | Đặc tả, hợp đồng, đo mốc test | Điều phối | docs, `src/libs/eventSeries` | Có số test ban đầu |
| 1 | Migration, dịch vụ, API, quyền, test | Agent máy chủ | `src/admin/eventSeries/**`, `src/db/schema.ts`, `migrations/**`, thêm dòng ở `src/admin/routes.ts`, `rbac/catalog.ts`, `http/publicEffect.ts` | Điều kiện 1–6 xanh ở unit |
| 2 | Màn admin | Agent giao diện admin | `src/app/quan-tri/(khung)/khoa-tu/**`, `src/components/admin/event-series/**`, thêm dòng ở `nav.ts`, `admin.css` | Soạn, xem thử, xuất bản được trên 390 và 1440px |
| 3 | Lớp đọc, mã xem thử, `.ics`, trang công khai | Agent V3 | `src/lib/event-series/**`, `src/features/khoa-tu/**`, `src/app/(public)/khoa-tu/**`, thêm dòng ở ba trang chi tiết, sitemap, next.config | Điều kiện 5, 7, 8, 9 |
| 4 | Ghép, chạy thật cục bộ, sửa lỗi | Điều phối | cả hai | Đủ luồng từ admin sang trang công khai |
| 5 | Review mã, bảo mật, giao diện và trợ năng | Ba agent review độc lập | chỉ đọc | Không còn lỗi mức cao |
| 6 | Hồi quy toàn bộ và ảnh nghiệm thu | Điều phối | `tasks/nghiem-thu/rv-33/` | Điều kiện 10, 11 |

Việc 1, 2, 3 chạy song song vì đã có hợp đồng. Hai agent admin chung worktree nhưng không chung tệp.

## Rủi ro
| Rủi ro | Mức | Cách chặn |
|---|---|---|
| Xuất bản dở dang sinh bài trùng | Cao | Giữ chỗ, ghi dòng nối ngay, test lỗi giữa chừng |
| Ghi đè bài biên tập viên đã sửa tay | Cao | Chỉ ghi trường đổi so với `synced`; bài gắn sẵn không bao giờ ghi |
| Lộ nháp | Cao | Trang công khai chỉ đọc `published_json`; test không rò chữ nháp |
| V3 lên trước migration | Cao | Đọc khoan dung, test không có bảng |
| Hỏng chức năng cũ | Cao | So test trước và sau; chỉ thêm dòng ở tệp chung |
