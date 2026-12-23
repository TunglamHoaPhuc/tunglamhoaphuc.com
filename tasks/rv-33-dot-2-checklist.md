# RV-33 đợt 2: checklist bổ sung theo sơ đồ quy trình

Lập ngày 23/12/2026. Nền: admin `bd0848d` (nhánh `main`), trang công khai `1128995` (nhánh `v3`).
Nhánh làm việc: `feat/rv-33-dot2-admin`, `feat/rv-33-dot2-v3`. Chỉ ở máy cục bộ; chưa deploy, chưa đụng dữ liệu thật.

## Sơ đồ yêu cầu và phần còn thiếu

| Bước trong sơ đồ | Trước đợt này | Việc của đợt này |
|---|---|---|
| 1. Tệp gốc lên Google Drive | Làm ngoài admin | Giữ nguyên |
| 2. Hậu kỳ CapCut/Descript, AI | Làm ngoài admin; admin nhận MP3, bản chép lời, 5 ý, ảnh | Giữ nguyên |
| 3. Sư phụ duyệt một chỗ | Có link xem thử 7 ngày | D: ghi rõ hai lượt duyệt ngay tại nút lấy link |
| YouTube: video dài | Chỉ có clip ngắn | A: ô video dài cho từng bài |
| YouTube: phụ đề CC | Không có | B: tải tệp `.srt` từ bản chép lời có mốc giờ |
| Website: MP3, bản chép lời, tóm tắt, ảnh | Đã có | Giữ nguyên |
| Website: tag | Lưu trong admin, chưa hiện | C: hiện ở trang của kỳ |
| Facebook: đoạn dẫn, ảnh, link | Đã có | Giữ nguyên |

## 0. Hợp đồng dữ liệu (làm trước, một người)

- [x] `EventTalk.videoId`: mã YouTube 11 ký tự, mặc định rỗng. Tài liệu cũ không có trường này đọc ra rỗng.
- [x] Không có migration: trường nằm trong JSON của kỳ.
- [x] Chép nguyên tệp sang V3, đổi mã `CONTRACT` trong test đối chiếu.

## A. Video dài trên YouTube

Admin (agent Admin)
- [x] A1. Ô "Video cả bài trên YouTube" ở từng bài pháp thoại, dán link nào của YouTube cũng nhận; lưu mã 11 ký tự.
- [x] A2. Link sai thì báo ngay tại ô, giữ nguyên chữ đã dán; không được lặng lẽ lưu rỗng.
- [x] A3. Có video thì hiện link mở YouTube và nút bỏ video.
- [x] A4. Bài chỉ có video không bị coi là bài trống khi lưu; lỗi từ máy chủ dẫn đúng về ô này.

Trang công khai (agent V3)
- [x] A5. Trang của kỳ hiện video ở đầu bài, chỉ nạp khung YouTube sau khi bấm.
- [x] A6. Bài chỉ có video vẫn hiện và được đếm ở danh sách; nút đầu trang ghi đúng "Xem pháp thoại" khi không có âm thanh.
- [x] A7. Bấm phát video thì âm thanh đang phát dừng lại.
- [x] A8. Dữ liệu có cấu trúc: `VideoObject` cho bài có video.

## B. Phụ đề `.srt` cho YouTube (agent Admin)

- [x] B1. Hàm thuần tạo SRT từ bản chép lời: đoạn dài cắt thành câu ngắn, tối đa hai dòng; thời gian chia theo độ dài chữ; hết đoạn là mốc kế tiếp, đoạn cuối là thời lượng bài.
- [x] B2. Các dòng phụ đề không chồng nhau, thời gian luôn tăng.
- [x] B3. Nút "Tải phụ đề .srt" trong phần Bản chép lời; tệp UTF-8, tên theo tên bài.
- [x] B4. Chưa có mốc giờ hoặc mốc đi lùi: nói rõ lý do và cách sửa, không cho tải tệp sai.

## C. Tag trên trang (agent V3, một dòng chữ ở admin)

- [x] C1. Hiện các tag ở cuối nội dung trang của kỳ; không có tag thì không hiện khối.
- [x] C2. Đưa tag vào `keywords` của dữ liệu có cấu trúc.
- [x] C3. Sửa câu hướng dẫn ở ô tag trong admin: tag hiện trên trang và thành hashtag Facebook.

## D. Duyệt hai lượt (agent Admin)

- [x] D1. Ở "Gửi Sư phụ xem thử": lượt 1 sửa chữ trên Google Docs, lượt 2 xem trang thật bằng link xem thử trước khi xuất bản.

## E. Kiểm và nghiệm thu

- [x] E1. Test mới cho từng mục; không sửa test cũ (trừ mã `CONTRACT`). Còn 2 ca đỏ có sẵn trên `main`: xem Kết quả.
- [x] E2. Kiểm kiểu và eslint sạch ở cả hai kho.
- [x] E3. Rà soát độc lập: mã nguồn và khả năng tiếp cận.
- [x] E4. Chạy thật trọn luồng ở máy cục bộ: nhập trong admin, lưu nháp, xem thử, xuất bản, xem trang công khai.
- [x] E5. Ảnh nghiệm thu ở 1440 và 390 px.

## Không làm trong đợt này

- Nối Google Drive, CapCut, Gemini hoặc tự đăng YouTube, Facebook: cần tài khoản và quyền riêng.
- Trang lọc theo tag. Tag chỉ hiện chữ, chưa bấm được.
- Bài Pháp Âm sinh tự động vẫn chỉ dành cho bài có âm thanh, chưa kèm video dài.

## Phân công

| Người làm | Phạm vi | Kho |
|---|---|---|
| Điều phối | Mục 0, ghép, E1, E2, E4, E5 | cả hai |
| Agent Admin | A1 đến A4, B, C3, D | `rv33b-admin` |
| Agent V3 | A5 đến A8, C1, C2 | `rv33b-v3` |
| Agent rà soát mã, agent tiếp cận | E3, chỉ đọc | cả hai |

## Kết quả (23/12/2026, máy cục bộ)

Chưa deploy. Ảnh ở `tasks/nghiem-thu/rv-33-dot-2/`, chụp với nội dung mẫu; ảnh album trên trang công khai được chọn thẳng trong dữ liệu cục bộ.

| Phép kiểm | Kết quả |
|---|---|
| Vitest admin | 1539 đạt, 1 bỏ qua, 1 đỏ có sẵn (`tests/unit/content/contract.test.ts`) |
| E2e admin trên bản build | 88 đạt; 1 đỏ có sẵn (`media.spec.ts`); 1 đỏ là kịch bản chụp ảnh tạm thiếu biến `DEMO`, chạy riêng thì đạt, đã xóa |
| Test V3, có dữ liệu thật và mã admin | 771 trên 771 đạt |
| Kiểm kiểu | Sạch ở hai kho |
| ESLint | Không lỗi ở tệp của đợt này; V3 còn 6 lỗi có sẵn trong `v3-www-admin-home-roundtrip.test.ts` |
| Trang công khai ở 1440, 390, 320 px | Không cuộn ngang, không lỗi trang, không gọi YouTube trước khi bấm |
| Video và âm thanh | Mở video thì âm thanh dừng; bấm mốc 00:30 thì đóng video và nghe từ mốc đó |

Chưa kiểm: điện thoại thật, trình đọc màn hình, video YouTube thật (khung YouTube được giả lập khi kiểm), nạp tệp `.srt` lên YouTube.

Điểm cần biết:

- Kỳ chỉ có video, không có MP3, vẫn báo thiếu "Tải tệp âm thanh", vì sơ đồ yêu cầu MP3 trên website.
- Giờ từng câu phụ đề trong một đoạn là ước lượng theo độ dài chữ. Càng nhiều mốc giờ thì phụ đề càng khớp.
- `uploadDate` của video trong dữ liệu có cấu trúc là ngày xuất bản kỳ, không phải ngày đăng YouTube.
