# RV-33 — Khóa tu và pháp thoại: Dòng sự kiện → Kỳ (V1)

Nguồn: mục RV-33 trong bảng Q&A (tab Review), trao đổi 22/12/2026, và yêu cầu triển khai của chủ dự án ngày 22/12/2026.

## 1. Mục tiêu

Sau mỗi khóa tu, biên tập viên nhập **một lần ở một màn**: ảnh, tệp MP3 gốc, 5 ý tóm tắt, bản chép lời, lời trích, bài tin. Gửi **một đường dẫn** cho Sư phụ xem trên điện thoại. Bấm **Xuất bản một lần** thì Lịch tu học, Dòng Chảy Hoằng Pháp, Trí Tuệ Phật Pháp và trang dòng thời gian qua các năm cùng có nội dung.

Hai tầng:
- **Dòng sự kiện** (`event_series`): Vu Lan, Phật Đản, Vía A Di Đà…
- **Kỳ** (`event_instance`): Vu Lan 2026. Một kỳ gom đủ ba chặng trước, trong, sau.

## 2. Hướng làm

| Hướng | Được | Mất |
|---|---|---|
| **A. "Túi gom" sinh ra sự kiện và bài viết bằng dịch vụ đang có (chọn)** | Bốn khu vực đang có tự hiện nội dung, không sửa cách chúng đọc. Tắt tính năng thì trang vẫn như cũ | Cần theo dõi bản ghi nào do kỳ sinh ra |
| B. Bốn khu vực đọc thẳng bảng mới | Một nguồn duy nhất | Sửa mã đọc của lịch, Dòng Chảy, Trí Tuệ, tìm kiếm, sitemap: dễ hỏng chức năng cũ |
| C. Chỉ gắn thẻ "dòng sự kiện" cho bài và sự kiện có sẵn | Rất nhỏ | Vẫn phải đăng nhiều nơi, không giải quyết nút thắt |

## 3. Phạm vi V1

Có: hai tầng dữ liệu; màn admin; tải MP3 (dùng bộ tải đang có, tới 200 MB); tóm tắt 5 ý, bản chép lời có mốc giờ, lời trích, clip YouTube; album; bài tin; thẻ và SEO; đường dẫn xem thử 7 ngày; xuất bản một lần; gỡ khỏi trang; gắn sự kiện và bài cũ; trang công khai kỳ, dòng thời gian; tệp `.ics`; nút chia sẻ Facebook và nút chép lời chia sẻ; nút AI gợi ý 5 ý từ bản chép lời.

### Quyết định thêm khi làm
- Bài kỳ sinh ra mà biên tập viên đã ẩn tay hoặc hẹn giờ: xuất bản kỳ không cho hiện lại (`kept_hidden`), gỡ kỳ không hủy hẹn giờ. Bài đã sửa ở màn khác chỉ được cảnh báo, không bị chặn.
- Kỳ đổi tệp âm thanh thì bài Pháp Âm bỏ liên kết tới bản âm thanh cũ trong thư viện (`audioMediaId`); không đổi tệp thì phần sửa tay được giữ.
- Địa chỉ dòng bị khóa khi dòng đã có kỳ từng xuất bản.
- Chỉ gắn được bài thuộc Dòng Chảy Hoằng Pháp và Trí Tuệ Phật Pháp.
- Gỡ kỳ khỏi trang hoặc xóa kỳ làm link xem thử cũ hết hiệu lực. Mã sai hay hết hạn hiện một trang báo, không phải 404.
- Kỳ thiếu địa điểm, thông báo hoặc giờ vẫn xuất bản được, nhưng màn admin nêu phần còn thiếu và hỏi lại ngay trong trang.
- Nút "Thêm vào lịch" chỉ hiện khi kỳ chưa qua.

Để sau: AI bóc băng từ âm thanh (bảng ghi rõ giai đoạn đầu chưa cần); tự đăng lên Fanpage (cần mã quyền Trang, thuộc RV-20.8); nút "duyệt" cho Sư phụ bấm trên trang công khai (V3 chỉ đọc dữ liệu); nút lịch trong hộp sự kiện cũ (RV-07); trang chủ đề theo thẻ (RV-30).

### Quyết định em tự chọn, anh sửa được
1. Một kỳ chứa được tới 10 bài pháp thoại (khóa nhiều ngày), mặc định một.
2. **Bản ghi do kỳ sinh ra** (managed) được kỳ cập nhật khi xuất bản lại, và chỉ ghi những trường đã đổi trên màn kỳ; sửa tay ở màn Bài viết không bị đè nếu trường đó không đổi ở kỳ. **Bản ghi gắn sẵn** (linked) không bao giờ bị ghi.
3. Xuất bản được nhiều lần: lần đầu chỉ có thông báo lịch, sau khóa tu thêm âm thanh và ảnh rồi xuất bản lại. Bản nháp và bản đã xuất bản lưu riêng.
4. AI chỉ điền gợi ý vào ô, người biên tập phải đọc và lưu.
5. Địa chỉ công khai `/khoa-tu`, `/khoa-tu/<dòng>`, `/khoa-tu/<dòng>/<kỳ>`. Không tự thêm vào menu; anh thêm ở màn Menu.

## 4. Dữ liệu (migration 0009, chỉ thêm)

- `event_series`: id, slug, title, description, cover_media_id → media, position, status `published|draft` (mặc định `published`), created_at, updated_at, audited(). Chỉ mục duy nhất `slug WHERE deleted_at IS NULL`.
- `event_instance`: id, series_id → event_series (NOT NULL), slug, title, start_date, end_date (ba cột này theo bản nháp, cho danh sách admin), status `draft|published|hidden` (mặc định `draft`), draft_json NOT NULL, published_json NULL, published_at NULL, first_published_at NULL, preview_nonce NOT NULL, publishing_at NULL, created_at, updated_at, audited(). Duy nhất `(series_id, slug) WHERE deleted_at IS NULL`; chỉ mục `(series_id, start_date)`.
- `event_instance_link`: instance_id → event_instance, entity_type `calendar_event|post`, entity_id, role `event|news|talk|linked`, talk_key mặc định '', managed 0/1, synced JSON (giá trị đã đẩy lần cuối), position. Khóa chính `(entity_type, entity_id)`; chỉ mục instance_id.
- `role_permission`: module `eventSeries` chỉ cấp cho 4 vai trò mẫu (Super Admin, Admin, Biên tập viên: đủ quyền; Cộng tác viên: `view`). Vai trò tự tạo không được cấp; chủ dự án cấp ở màn Vai trò.

Tài liệu của kỳ: `src/libs/eventSeries/document.ts` (`EventDoc`). V3 giữ bản chép giống từng byte, có test đối chiếu.

**Trang công khai chỉ đọc `published_json` của kỳ `status='published'`, `deleted_at IS NULL`, thuộc dòng `published` chưa xóa.** Tiêu đề, ngày cho dòng thời gian lấy từ `published_json`, không lấy cột nháp.

## 5. API admin (`/api/quan-tri/v1`)

Mã trong `src/admin/eventSeries/`. Module quyền `eventSeries` ("Dòng sự kiện và khóa tu").

| Cách gọi | Quyền | Việc |
|---|---|---|
| `GET event-series` | view | `{ series: SeriesItem[] }`, kèm số kỳ |
| `POST event-series` | create | `{ title, slug?, description?, coverMediaId? }` |
| `GET event-series/:id` | view | `SeriesItem & { instances: InstanceRow[] }`, mới nhất trước |
| `PUT event-series/:id` | update (đang có kỳ hiện trên trang: cần publish) | `{ version, title?, slug?, description?, coverMediaId?, status? }` |
| `DELETE event-series/:id` | delete | 409 `not_empty` khi còn kỳ chưa xóa |
| `POST event-series/:id/instances` | create | `{ title, startDate, endDate?, slug?, copyFrom? }`; `copyFrom` lấy địa điểm, buổi, loại, dẫn nhập, thẻ của kỳ cũ, không lấy pháp thoại, ảnh, tin |
| `GET event-instances/:id` | view | `InstanceDetail` |
| `PUT event-instances/:id` | update | `{ version, slug?, doc }`; chỉ ghi nháp |
| `POST event-instances/:id/publish` | publish | `{ version }` → `{ instance, targets }` |
| `POST event-instances/:id/unpublish` | publish | `{ version }` → `{ instance, targets }`; bản ghi managed chuyển Tạm ẩn, bản ghi gắn sẵn giữ nguyên |
| `POST event-instances/:id/preview-link` | update | `{ renew?: boolean }` → `{ url, expiresAt }`; `renew` đổi nonce, link cũ hết tác dụng |
| `POST event-instances/:id/suggest-points` | update | `{ transcript }` → `{ points }` |
| `GET event-instances/link-options?type=event\|post&q=` | view | mục gắn được (chưa thuộc kỳ nào) |
| `DELETE event-instances/:id` | delete | 409 `still_live` khi đang hiện trên trang |

```ts
type SeriesItem = { id; slug; title; description; coverMediaId: string|null; coverUrl; status: "published"|"draft"; position: number; instanceCount: number; liveCount: number; version: number; publicPath: string };
type InstanceRow = { id; slug; title; startDate; endDate; status: "draft"|"published"|"hidden"; hasChanges: boolean; updatedAt: string|null };
type Target = { target: "event"|"news"|"talk"|"linked"; label: string; title: string; action: "created"|"updated"|"unchanged"|"linked"|"hidden"; adminPath: string; publicPath: string|null };
type InstanceDetail = InstanceRow & {
  series: { id; slug; title }; doc: EventDoc; version: number; publishedAt: string|null; slugLocked: boolean;
  media: Record<string, { url: string; thumbUrl: string }>;      // mọi mediaId trong doc
  linkedItems: { type: "event"|"post"; id: string; title: string; date: string; adminPath: string }[];
  targets: Target[];                                               // bản ghi đang nối
  publicPath: string; publicUrl: string;                          // địa chỉ www
  rights: { update: boolean; publish: boolean; delete: boolean }; aiAvailable: boolean;
};
```

`publicUrl` dùng gốc `https://www.tunglamhoaphuc.com`.

### Xuất bản
1. Kiểm trước khi ghi bất kỳ thứ gì: `version`; `eventDocSchema`; quyền `eventSeries.publish`, và theo việc phải làm `events.create/update/publish`, `posts.create/update/publish`, `postGallery.update`; ảnh còn trong thư viện; mục gắn sẵn còn tồn tại, chưa thuộc kỳ khác; chuyên mục.
2. Giữ chỗ bằng `publishing_at` (UPDATE có điều kiện version, hết hạn sau 2 phút) để hai người bấm cùng lúc không sinh trùng bài.
3. Lịch: không có sự kiện gắn sẵn thì tạo hoặc cập nhật `calendar_event` qua `createEvent`/`updateEvent`; `times[]` dạng `{label, time: "08:00 – 10:30"}`, thêm ngày vào nhãn khi kỳ nhiều ngày.
4. Tin: có `newsHtml` hoặc album thì tạo hay cập nhật bài `dong-chay-hoang-phap` qua `createItem`/`updateItem`, rồi `saveGallery`, rồi `changeStatus publish`. `newsHtml` trống thì thân bài là mô tả.
5. Pháp thoại: mỗi bài có `audioUrl` thành một bài `tri-tue-phat-phap`, chuyên mục `phap-am`, `extra {audioUrl, duration}`, `author` là người giảng; thân bài gồm 5 ý, lời trích, bản chép lời (mọi chữ thoát HTML). Không có âm thanh thì chỉ hiện ở trang kỳ.
6. `publishedDate` của bài sinh ra: ngày kết thúc kỳ, không quá hôm nay.
7. Phần đã sinh mà nay để trống: chuyển Tạm ẩn, không xóa.
8. Ghi dòng nối ngay sau khi tạo mỗi bản ghi; lỗi giữa chừng thì báo phần đã xong, bấm lại chạy tiếp, không sinh trùng.
9. Cuối cùng một `db.batch`: `published_json = draft_json`, trạng thái, version, revision, nhật ký, media_usage.

Bản ghi managed đã bị người khác xóa vào thùng rác: báo 409 rõ ràng, không tự tạo lại.
Không sửa hàm, schema, handler của module khác; chỉ gọi hàm đã export.

### Mã xem thử
`base64url(JSON["event-instance", id, nonce, hạn]) + "." + base64url(HMAC-SHA256("preview:" + phần đầu, PREVIEW_SECRET))`. Hạn 7 ngày. Không gắn version: Sư phụ mở lại luôn thấy nháp mới nhất. `nonce` khác cột `preview_nonce` thì từ chối. Địa chỉ: `<PUBLIC_PREVIEW_ORIGIN>/khoa-tu/xem-thu?ma=<mã>`. Thiếu khóa trả 503 `preview_off`. Dùng lại `previewOrigin` đã export.

### AI gợi ý
Binding `AI` đang có của `tlhp-web`, cùng model khóa Tiếng Tạng. Chỉ dựa vào bản chép lời; giới hạn 20 lần mỗi người mỗi giờ; tối đa 90.000 ký tự mỗi lần; không có binding hoặc lỗi thì 503 `ai_off` / 502 `ai_failed`. Lời chép là dữ liệu, không phải chỉ dẫn.

## 6. Màn admin

Menu nhóm "Tu học và bảo tượng": **Dòng sự kiện và khóa tu** `/quan-tri/khoa-tu`. Trang: danh sách dòng; `/quan-tri/khoa-tu/<id>` một dòng và các kỳ; `/quan-tri/khoa-tu/ky/<id>` màn soạn kỳ.
Màn soạn: phần đầu (tên, ngày, trạng thái), ba khối **Trước khóa tu**, **Trong khóa tu**, **Sau khóa tu**, khối gắn mục có sẵn, và khối **Duyệt và xuất bản** (lưu nháp, tạo link xem thử, xuất bản, kết quả từng nơi, chia sẻ Facebook, gỡ khỏi trang). Dùng được trên điện thoại 390px. Không hộp bật, toast hay `window.confirm`. CSS `tq-kt-*`. Dùng lại `AudioUpload`, `MediaPicker`, `RichEditor`, `useLeaveGuard`.

## 7. Trang công khai (V3)

- `/khoa-tu`: các dòng có kỳ đang hiện.
- `/khoa-tu/<dòng>`: dòng thời gian theo năm, mới nhất trước.
- `/khoa-tu/<dòng>/<kỳ>`: ba chặng; trình phát âm thanh, bấm mốc giờ thì tua; album; tin; bài gắn sẵn; kỳ trước, kỳ sau. Chặng chưa có nội dung thì không hiện.
- `/khoa-tu/<dòng>/<kỳ>/lich.ics`: giờ Việt Nam, nhắc trước 1 ngày và 2 giờ; không có buổi thì sự kiện cả ngày.
- `/khoa-tu/xem-thu?ma=`: nháp, không lưu đệm, noindex, có dải "Bản xem thử".
- Khối nhỏ "Thuộc khóa tu …" ở trang chi tiết lịch, Dòng Chảy, Trí Tuệ khi bài thuộc một kỳ đang hiện.
- Sitemap, metadata, OG, JSON-LD.
- **Chưa có bảng 0009 thì mọi trang cũ chạy y như trước**, `/khoa-tu` trả 404. V3 không ghi D1.

## 8. Điều kiện nghiệm thu

1. Migration 0009 áp được lên D1 nhập từ `data/snapshot`; số dòng mọi bảng cũ (trừ `role_permission`) không đổi.
2. Một lần Xuất bản sinh đúng một sự kiện, một bài Dòng Chảy có album, một bài Pháp Âm có âm thanh; bấm lại không sinh thêm.
3. Lỗi giữa chừng rồi bấm lại: không trùng, đủ phần.
4. Lưu nháp không đổi gì trên trang công khai.
5. Link xem thử mở được khi chưa đăng nhập; sai, hết hạn, đã thu hồi thì không thấy nháp.
6. Bài gắn sẵn không đổi một byte sau xuất bản và gỡ.
7. Dòng thời gian hiện nhiều năm đúng thứ tự.
8. `.ics` đúng chuẩn, đúng giờ Việt Nam.
9. 390px và 1440px không tràn ngang; dùng được bằng bàn phím.
10. Toàn bộ test cũ của hai repo xanh, không sửa test cũ (bắt buộc phải thêm dòng thì dừng, hỏi chủ dự án).
11. Ảnh bằng chứng trong `tasks/nghiem-thu/rv-33/`.

## 9. Ranh giới

- Luôn làm: test trước rồi mã; một `db.batch` cho mỗi thao tác ghi; stage từng tệp.
- Hỏi trước: migration thật, deploy, push, PR, sửa test cũ, thêm thư viện.
- Không bao giờ: ghi D1/R2 thật khi thử, sửa 0000–0008, ghi bí mật vào repo.

## 10. Thứ tự đưa lên (mỗi bước chờ anh đồng ý)
Sao lưu và ghi điểm khôi phục → migration 0009 → admin `quantri.` → bản thử `v3.` → anh và nhà chùa xem → `www`.
