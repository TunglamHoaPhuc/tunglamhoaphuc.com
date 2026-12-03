# Trang Trí Tuệ Phật Pháp: dựng lại theo khối Bexon, sửa được từ admin

Bản thiết kế chờ chủ dự án duyệt (28/11/2026). Chưa có dòng mã nào được viết.

## 1. Mục đích

Trang `/tri-tue-phat-phap` hiện là một lưới 158 bài trộn lẫn bốn loại (Sách, Bài viết, Pháp âm, Video). Chủ dự án muốn:

- một trang chính trình bày bốn loại rõ ràng, có thứ tự, theo các khối của theme Bexon;
- các bài nhiều phần (ví dụ "Giảng Giải Kinh Dược Sư" phần I–IV) được gom thành bộ;
- tự sửa nội dung từng khối trong admin, không cần lập trình viên, và việc sửa không ảnh hưởng mục khác;
- mọi thứ lên bản thử `v3.` trước, duyệt xong mới lên `www`.

**Không làm trong đợt này:** đổi giao diện các trang khác; đổi trang chi tiết bài (chỉ thêm khối "Các phần khác trong bộ"); đổi cách nhập bài hiện có; trình dựng trang kéo thả tự do.

**Coi là thất bại nếu:** một màn admin đang dùng đổi cách chạy; trang công khai trống hoặc lỗi khi admin chưa nhập gì; www đổi trước khi chủ dự án duyệt trên v3.

## 2. Hiện trạng

- www, tên miền gốc và `v3.` cùng gắn vào **một** Worker `tlhp-v3` (repo `E:\tung-lam-hoa-phuc-v3`, nhánh deploy `feat/v3-ux-all`, Tailwind). Deploy V3 hôm nay là lên www ngay.
- Admin ở `quantri.` (Worker `tlhp-web`, repo này, nhánh `main` trên GitHub). V3 chỉ đọc D1/R2.
- Loại của bài do chuyên mục và ô riêng theo chuyên mục (`post.extra`: âm thanh, YouTube, sách) quyết định. Chưa có khái niệm "bộ".
- Màn Trang chủ của admin là mẫu sẵn có: mỗi khối một khóa `setting`, có bản nháp `<khóa>.draft`, schema zod dùng chung với V3 (`homeSettings.ts`, có test đối chiếu).

## 3. Các cách đã cân nhắc

| Cách | Nội dung | Vì sao chọn / bỏ |
|---|---|---|
| **A (chọn)** | Dựng khối Bexon trong V3, CSS giới hạn trong `.tt-root` | Menu, chân trang, tên miền không đổi; đã làm kiểu này với trang Văn hóa Việt Nam |
| B | Cho riêng đường dẫn này chạy bằng mã Bexon (`tlhp-web`) | Một tên miền hai Worker, đầu và chân trang lệch nhau, dễ hỏng khi deploy |
| C | Chỉ mượn bố cục, giữ màu nâu của V3 | Không ra theme Bexon |

Quyết định của em (chủ dự án sửa nếu không đúng ý): trang dùng nền sáng của Bexon, màu nhấn lấy từ bộ màu của chùa (`design-system/tokens.css`).

## 4. Trang công khai

### 4.1 Trang chính `/tri-tue-phat-phap`

Thứ tự khối mặc định (admin đổi được thứ tự và bật tắt, trừ khối 1 và 2):

1. **Đầu trang** (Bexon page header): tiêu đề, mô tả, ảnh nền.
2. **Thanh bốn loại**: tên, biểu tượng, số bài tự đếm; bấm là cuộn tới khối tương ứng.
3. **Nổi bật** (Bexon about/blog nổi bật): 1 mục lớn + 2 mục nhỏ; admin ghim hoặc tự lấy mới nhất.
4. **Sách & Ấn phẩm**: kệ sách, bìa dọc, tác giả, nút Đọc.
5. **Bài viết**: 1 bài lớn có trích đoạn + 4 bài nhỏ.
6. **Pháp âm**: danh sách hàng ngang có nút nghe và thời lượng. Một bộ hiện thành **một hàng** ghi "Bộ 4 phần".
7. **Video**: 1 video lớn + 3 nhỏ, khung 16:9. Bộ video cũng hiện thành một mục.
8. **Phòng đọc** (Bexon features): thẻ sách Đi Qua Khổ Vui Cuộc Đời, thẻ Học Tiếng Tạng.
9. **Lời mời cuối trang** (Bexon CTA) kèm ô tìm trong kho.

Mỗi khối loại có nút "Xem tất cả" dẫn tới trang con.

### 4.2 Bốn trang con

`/tri-tue-phat-phap/<slug chuyên mục>` (ví dụ `/phap-am`), dùng đúng slug chuyên mục đang có trong D1. Mỗi trang: đầu trang nhỏ, danh sách đúng kiểu của loại, sắp xếp (mới nhất, xem nhiều), tìm, phân trang 12 mục. Trang 1 dựng ở máy chủ và được lưu đệm; trang sau, sắp xếp, tìm đi qua `/api/public/tri-tue` (cùng cách với Dòng Chảy, không đọc `searchParams` trong page).

Slug chuyên mục có thể trùng slug bài: tuyến `[slug]` hiện có sẽ thử chuyên mục trước, rồi bộ, rồi bài; test bắt buộc cho trường hợp trùng. Đường dẫn bài hiện có không đổi.

### 4.3 Trang bộ

`/tri-tue-phat-phap/bo/<slug bộ>`: tên bộ, mô tả, ảnh bìa, danh sách các phần theo thứ tự (nghe hoặc xem liên tiếp). Trang chi tiết của một bài thuộc bộ có thêm khối "Các phần khác trong bộ" với nút phần trước, phần sau.

### 4.4 Khi dữ liệu chưa có

Chưa có cài đặt nào → trang dùng mặc định trong mã (chữ như hiện nay, mọi khối bật, tự lấy mới nhất). Chưa có bảng bộ (migration chưa chạy) → lớp đọc coi như không có bộ nào, trang vẫn chạy.

## 5. Gom bài thành bộ

**Dữ liệu (migration `0006`, chỉ thêm):**

- Bảng mới `series`: `id`, `slug` (duy nhất trong section), `section`, `title`, `description`, `cover_media_id`, `position`, `status`, các cột kiểm toán, `version`, `deleted_at`.
- Hai cột mới ở `post`: `series_id` (mặc định NULL), `series_position` (mặc định 0). Bài cũ không đổi gì.

**Cách gom 158 bài hiện có:**

1. Một script chỉ đọc quét tiêu đề (dấu hiệu "Phần I/II/1/2", "Tập", "Kỳ", "Bài 1", cùng thân tiêu đề) và in ra **bảng đề xuất**: tên bộ, các bài, thứ tự.
2. Chủ dự án xem bảng, sửa, duyệt.
3. Sau khi duyệt và migration đã chạy, script ghi vào D1 thật bằng một `batch` có dòng nhật ký, kèm điểm lùi Time Travel. Bước này xin đồng ý riêng.

Về sau admin tự tạo bộ và gán bài trong admin (mục 6.3).

## 6. Admin

### 6.1 Nguyên tắc đứng riêng

| Lớp | Cái mới | Cái cũ bị đụng |
|---|---|---|
| Dữ liệu | Khóa `page.tri-tue.<khối>` và `.draft`; bảng `series`; 2 cột mới ở `post` | Không khóa, bảng, cột cũ nào đổi nghĩa |
| Máy chủ | `src/admin/special/triTue.ts`, `triTueRoutes.ts`; `src/admin/content/series.ts`, `seriesRoutes.ts` | Thêm 2 dòng import đăng ký route; thêm 2 trường tùy chọn vào schema lưu bài |
| Quyền | Module `page_tri_tue` (xem, sửa, xuất bản) và `series` (xem, tạo, sửa, xóa) | Thêm vào vai trò mẫu; vai trò đang có trong D1 được cấp bằng migration theo đúng mức họ đang có ở `home` và `post` |
| Giao diện | `/quan-tri/trang-tri-tue`, `/quan-tri/bo-bai`; `src/components/admin/tri-tue/`; lớp CSS `tq-tt-*` | Thêm 2 mục menu; thêm ô "Thuộc bộ" trong biểu mẫu bài |
| Schema chung | `src/libs/triTueSettings.ts` (chép sang V3, có test đối chiếu) | `homeSettings.ts` không đổi |

Toàn bộ test hiện có phải xanh mà không sửa test cũ.

### 6.2 Màn "Trang Trí Tuệ Phật Pháp" (`/quan-tri/trang-tri-tue`)

Một trang, mỗi khối là một thẻ biểu mẫu riêng, lưu riêng:

| Thẻ | Trường |
|---|---|
| Đầu trang | Tiêu đề (≤120), mô tả (≤300), ảnh nền (chọn từ thư viện), vị trí ảnh |
| Bố cục | Thứ tự các khối 3–9 (nút lên, xuống), bật tắt từng khối |
| Nổi bật | Chế độ: tự động / ghim; tối đa 3 mục ghim (tìm chọn bài hoặc bộ) |
| Sách, Bài viết, Pháp âm, Video (4 thẻ) | Tiêu đề khối, câu dẫn, số mục hiện (3–8), tối đa 4 mục ghim lên đầu, chữ của nút "Xem tất cả" |
| Phòng đọc | Mỗi thẻ: bật tắt, tiêu đề, mô tả, ảnh, chữ nút, đường dẫn (chỉ `/…` hoặc `https://`) |
| Cuối trang | Tiêu đề, câu chữ, chữ nút, đường dẫn |

Mỗi thẻ có ba nút: **Lưu nháp**, **Xuất bản**, **Bỏ nháp**, và nhãn "Đang có bản nháp chưa xuất bản". Có nút **Xem thử bản nháp** mở trang công khai với bản nháp (dùng mã xem thử có hạn như bài viết). Trang công khai chỉ đọc bản đã xuất bản. Mục ghim trỏ tới bài đã xóa hoặc đã ẩn thì trang công khai bỏ qua mục đó; admin hiện cảnh báo trong thẻ. Mỗi lần lưu là một `db.batch` gồm giá trị, ghi nhận ảnh đang dùng, dòng nhật ký. Phản hồi là khối trong trang, không dùng cửa sổ bật.

Tên, biểu tượng, thứ tự bốn loại: vẫn sửa ở màn Chuyên mục, màn này chỉ dẫn link sang.

### 6.3 Màn "Bộ bài" (`/quan-tri/bo-bai`)

- Danh sách bộ: tên, số phần, trạng thái.
- Tạo, sửa bộ: tên, slug (tự sinh, sửa được), mô tả, ảnh bìa, trạng thái hiện/ẩn.
- Trong một bộ: thêm bài (tìm theo tên trong Trí Tuệ Phật Pháp), sắp thứ tự, gỡ bài. Gỡ bài khỏi bộ không xóa bài.
- Xóa bộ: vào thùng rác; các bài trở về không thuộc bộ nào.
- Trong biểu mẫu bài viết: ô "Thuộc bộ" (chọn) và "Phần số". Để trống thì bài lưu y như trước.
- Sửa đồng thời chặn bằng `version`, mọi lần ghi có nhật ký.

## 7. Chia việc cho nhóm agent

**Bước 0 (em làm trước, một mình, để mọi agent cùng bám):** viết hợp đồng dữ liệu gồm `triTueSettings.ts` (schema và mặc định), kiểu `Series`, chữ ký các hàm đọc mới, SQL của migration `0006`. Tạo hai nhánh: `feat/trang-tri-tue` ở repo admin (cắt từ `origin/main`) và `feat/v3-trang-tri-tue` ở V3 (cắt từ `feat/v3-ux-all`), mỗi agent một worktree riêng (tạo với `core.autocrlf=false`).

**Bước 1 (chạy đồng thời, mỗi agent chỉ sở hữu tệp của mình):**

| Agent | Repo | Sở hữu | Xong khi |
|---|---|---|---|
| 1. Máy chủ admin | admin | migration `0006`, `schema.ts`, `src/admin/special/triTue*`, `src/admin/content/series*`, `rbac/catalog.ts` | Unit test mới xanh; migration chạy được trên bản nhập `data/snapshot` |
| 2. Giao diện admin | admin | `src/app/quan-tri/(khung)/trang-tri-tue`, `bo-bai`, `src/components/admin/tri-tue/`, ô "Thuộc bộ", menu | e2e admin mới xanh trên D1 cục bộ |
| 3. Lớp đọc | admin + V3 | `src/libs/content` (hàm đọc bộ, loại của bài, cài đặt trang) và bản chép sang V3 `src/lib/tlhp-content`, `tlhp-site` | Test đối chiếu www–V3 xanh; đọc được khi chưa có bảng `series` |
| 4. Trang chính V3 | V3 | CSS Bexon trong `.tt-root`, các khối 1–9, `page.tsx` | Dựng đúng với dữ liệu mặc định và dữ liệu mẫu; CLS 0; không ảnh ngoài |
| 5. Trang con và trang bộ V3 | V3 | 4 trang con, trang bộ, `/api/public/tri-tue`, khối "Các phần khác" | Phân trang, tìm, sắp xếp chạy; slug trùng xử lý đúng |
| 6. Đề xuất gom bộ | admin | `scripts/de-xuat-bo.ts` (chỉ đọc) | In ra bảng đề xuất cho 158 bài để chủ dự án duyệt |

Agent 2 chờ hợp đồng API của agent 1 (đã có ở bước 0); agent 4 và 5 chờ chữ ký hàm đọc của agent 3 (đã có ở bước 0) và dùng dữ liệu mẫu cho tới khi ghép.

**Bước 2 (em ghép):** gộp các nhánh, chạy typecheck, lint, toàn bộ unit và e2e ở cả hai repo; agent rà soát mã và agent rà soát bảo mật đọc phần admin; sửa những gì họ tìm ra; kiểm trang bằng trình duyệt ở máy tính và điện thoại trên bản build cục bộ.

**Bước 3 (đưa lên, mỗi bước xin đồng ý riêng):**

1. Tách `v3.` sang Worker thử riêng (đọc cùng D1/R2, noindex).
2. Chạy migration `0006` trên D1 thật (ghi điểm lùi Time Travel).
3. Deploy admin `quantri.`.
4. Deploy bản thử lên `v3.`; chủ dự án xem, sửa thử trong admin.
5. Chủ dự án duyệt bảng gom bộ → ghi vào D1.
6. Chủ dự án duyệt → deploy `www`, kiểm `/van-hoa-viet-nam` và các trang chính còn 200.

**Lùi lại:** trang công khai lùi bằng phiên bản Worker trước. Admin lùi bằng phiên bản `tlhp-web` trước. Migration chỉ thêm nên mã cũ chạy bình thường trên D1 mới.

## 8. Việc chủ dự án cần quyết

1. Đồng ý tách `v3.` thành Worker thử riêng (đổi trên Cloudflare). Không tách thì không có chỗ thử trước khi lên www.
2. Duyệt cấu trúc trang (mục 4) và các màn admin (mục 6).
3. Sau này: duyệt migration trên D1 thật, bảng gom bộ, và lần lên www.
