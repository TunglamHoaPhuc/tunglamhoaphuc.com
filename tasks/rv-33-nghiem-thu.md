# RV-33: biên bản kiểm trước khi gửi PR

Ngày 22/12/2026, ở máy cục bộ (D1 và R2 mô phỏng, bản chép dữ liệu mẫu thật: 632 bài, 15 sự kiện, 21.452 ảnh). Chưa đụng D1, R2 hay Worker thật.
Đặc tả: `docs/superpowers/specs/2026-12-22-rv-33-khoa-tu-design.md`.

## Trọn luồng admin và trang công khai (42 điểm kiểm, đều đạt trên mã chốt)

| Bước | Kết quả |
|---|---|
| Lưu nháp | Không sinh bản ghi, không đổi dữ liệu cũ; trang kỳ vẫn 404 |
| Link xem thử | Link do admin ký mở được trên V3, `no-store`, `no-referrer` |
| Xuất bản một lần | 1 sự kiện lịch, 1 bài Dòng Chảy có album, 1 bài Pháp Âm; bài gắn sẵn giữ nguyên |
| Trang công khai | Trang kỳ, trang qua các năm, `/khoa-tu`, lịch ở trang chủ, `.ics`, sitemap (thêm đúng 6 địa chỉ) |
| Bấm mốc giờ | Trình phát tua tới đúng giây và phát |
| Bấm Xuất bản lại | Không trùng, không ghi gì vào bảng cũ |
| Sửa địa điểm rồi xuất bản | Chỉ mục Lịch đổi |
| Gỡ khỏi trang | Các trang về 404, link xem thử cũ hết hiệu lực, bài gắn sẵn còn nguyên |
| Gỡ rồi xuất bản lại | Ba mục hiện lại, không trùng |

12 bảng nội dung cũ được so băm trước và sau khi xuất bản, khi gỡ: không dòng nào đổi.

## Hồi quy

| Bộ kiểm | Kết quả |
|---|---|
| Vitest admin | 1517 xanh, 1 bỏ qua, 1 đỏ có sẵn trên `main`: `tests/unit/content/contract.test.ts` ("gives every post whole…") |
| Test V3 (đủ dữ liệu thật và mã admin) | 759/759 |
| E2e admin trên bản build | 88 ca: 87 xanh (`page-access` chạy lại riêng 7/7, xem dưới), 1 đỏ có sẵn trên `main`: `media.spec.ts` (địa chỉ ảnh cũ còn trả 200) |
| Kiểm kiểu, eslint admin | Sạch (0 lỗi) |
| Trang admin cũ | Tải thêm khoảng 8,5 KB JS và 10 KB CSS trước khi nén, cùng số lượt gọi |

Trong lượt chạy đủ 88 ca, bước chuẩn bị của `page-access` vượt giới hạn 30 giây. Chạy riêng trên D1 sạch, giữ nguyên giới hạn: 7/7, giống `main`.
Hai ca đỏ có sẵn được xác nhận bằng cách chạy cùng ca trên `main` (`8f696d8`).

Hai tệp test cũ được thêm dòng, chủ dự án đã đồng ý ngày 22/12/2026: `tests/unit/helpers/permissionTable.ts`, `tests/e2e/admin/page-access.spec.ts`.

## Chưa kiểm được

- Điện thoại iOS và Android thật, trình đọc màn hình.
- MP3 bài giảng thật, tệp trên 100 MB, album khoảng 300 ảnh trong giao diện.
- AI gợi ý 5 ý với model thật (mới thử bằng câu trả lời giả lập).
- D1, R2 và bộ nhớ đệm biên thật: sau khi gỡ, lượt xem đầu có thể còn bản cũ. Thử trên `v3.`.

## Ảnh

`tasks/nghiem-thu/rv-33/tron-luong/` (trọn luồng), `tasks/nghiem-thu/rv-33/admin/` (màn admin ở 1440 và 390 px).
