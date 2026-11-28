# Hợp đồng dữ liệu: trang Trí Tuệ Phật Pháp

Mọi agent bám tệp này và `tasks/trang-tri-tue-thiet-ke.md` (bản thiết kế đã duyệt 28/11/2026). Không tự đổi hợp đồng: nếu cần đổi, ghi vào mục "Đề nghị đổi hợp đồng" ở cuối tệp của agent mình và báo lại.

## Hai repo, hai nhánh (mỗi agent một worktree con của chúng, KHÔNG làm trong thư mục gốc)

| Repo | Nhánh | Thư mục chung | Ghi chú |
|---|---|---|---|
| Admin (`tlhp-web`) | `feat/trang-tri-tue` (từ origin/main) | `E:\tlhp-tt-admin` | node_modules là junction tới checkout chính; tạo worktree với `git -c core.autocrlf=false` |
| V3 (`tlhp-v3`) | `feat/v3-trang-tri-tue` (từ feat/v3-ux-all) | `E:\tlhp-tt-v3` | node_modules là junction |

Mỗi agent chỉ sửa tệp trong mục "Sở hữu" của mình (thiết kế mục 7). Commit chỉ stage từng đường dẫn. Không push, không deploy, không chạy migration lên D1/R2 thật. D1 chỉ cục bộ (`npm run dev:db`). Không sửa test cũ.

## Cài đặt trang (đã viết sẵn)

`src/libs/triTueSettings.ts` (admin) là nguồn sự thật: schema zod, mặc định `TRI_TUE_DEFAULTS`, hàm đọc khoan dung `readHeader/readLayout/readFeatured/readKindBlock/readReading/readInvite`. V3 chép nguyên văn sang `src/lib/tlhp-site/triTueSettings.ts` (agent 3), có test đối chiếu như `v3-home-settings-parity`.

Khóa `setting`: `page.tri-tue.<khối>`; nháp `page.tri-tue.<khối>.draft`. Khối: header, layout, featured, book, article, audio, video, reading, invite. Trang công khai chỉ đọc khóa không có `.draft`, trừ khi có mã xem thử hợp lệ.

## Migration `0006_trang-tri-tue-bo-bai.sql` (agent 1 viết, chỉ thêm)

```sql
CREATE TABLE `series` (
  `id` text PRIMARY KEY NOT NULL,
  `slug` text NOT NULL,
  `section` text NOT NULL,            -- 'tri-tue-phat-phap'
  `title` text NOT NULL,
  `description` text NOT NULL DEFAULT '',
  `cover_media_id` text REFERENCES media(id),
  `position` integer NOT NULL DEFAULT 0,
  `status` text NOT NULL DEFAULT 'published',   -- 'published' | 'draft'
  `version` integer NOT NULL DEFAULT 1,
  `created_at` text, `updated_at` text, `created_by` text, `updated_by` text, `deleted_at` text, `deleted_by` text
);
CREATE UNIQUE INDEX `series_section_slug` ON `series` (`section`, `slug`) WHERE `deleted_at` IS NULL;
ALTER TABLE `post` ADD `series_id` text REFERENCES series(id);
ALTER TABLE `post` ADD `series_position` integer NOT NULL DEFAULT 0;
CREATE INDEX `post_series` ON `post` (`series_id`, `series_position`);
```

Cột kiểm toán của `series` theo đúng kiểu `audited()` trong `src/db/schema.ts` (agent 1 đối chiếu và sửa SQL cho khớp, vẫn chỉ thêm). Migration phải chạy được trên bản nhập `data/snapshot`.

## Quyền (agent 1, `src/admin/rbac/catalog.ts`, chỉ thêm)

- Module `pageTriTue` "Trang Trí Tuệ Phật Pháp": view, update, publish.
- Module `series` "Bộ bài": view, create, update, delete.
- Vai trò mẫu: Super Admin và Admin có đủ; Editor: `pageTriTue` view/update/publish, `series` view/create/update/delete; Author: chỉ view cả hai.
- Vai trò đã có trong D1 thật: cấp bằng câu lệnh trong migration `0006` theo đúng mức họ đang có ở `home` (cho `pageTriTue`) và ở `posts` (cho `series`). Chỉ thêm dòng `role_permission`.

## API admin (agent 1 viết, agent 2 gọi; tiền tố `/api/quan-tri/v1`)

| Phương thức, đường dẫn | Quyền | Việc |
|---|---|---|
| GET `tri-tue` | pageTriTue.view | Trả `{ blocks: [{block,key,label,live,draft,hasDraft}], media: {id→url}, defaults, counts: {book,article,audio,video}, pinTitles: {"post:<id>"|"series:<id>" → tên}, warnings: [{block,message}] }` (warnings: mục ghim trỏ tới thứ đã xóa/ẩn) |
| PUT `tri-tue/:block` | pageTriTue.update (publish: .publish) | Body `{ value, publish? }`, như `home/:block` |
| POST `tri-tue/:block/publish` | pageTriTue.publish | Xuất bản bản nháp |
| DELETE `tri-tue/:block/draft` | pageTriTue.update | Bỏ nháp |
| GET `tri-tue/pin-options?q=&type=post\|series` | pageTriTue.view | Tìm bài/bộ để ghim. Trả `{ items: [{type,id,title,kind,date}] }` (≤20) |
| GET `series?q=` | series.view | Trả `{ series: [{id,slug,title,description,section,coverMediaId,coverUrl,status,position,partCount,version,updatedAt}] }` |
| POST `series` | series.create | Tạo: `{title, slug?, description?, coverMediaId?, status?}` (section cố định `tri-tue-phat-phap`); trả bộ như `GET series/:id` |
| GET `series/:id` | series.view | Một bộ + các phần (`posts: [{id,title,position,kind,date}]`) + `version` |
| PUT `series/:id` | series.update | Sửa bộ (có `version`) |
| PUT `series/:id/parts` | series.update | Đặt lại danh sách phần: `{ version, postIds: string[] }` (thứ tự = vị trí; bài không còn trong danh sách bị gỡ khỏi bộ) |
| DELETE `series/:id` | series.delete | Vào thùng rác; các bài về không thuộc bộ nào. Trả 204 |
| GET `series/options?q=` | posts.view | Cho ô "Thuộc bộ" trong biểu mẫu bài. Trả `{ items: [{id,title,slug,status,partCount}] }` (≤20) |
| POST `tri-tue/preview-token` | pageTriTue.update | Mã xem thử có hạn 30 phút cho cả trang (`signPreview` với `{kind:"tri-tue", id:"trang", version:0}`). Trả `{ token, expiresAt, path: "/tri-tue-phat-phap?xem-thu=<token>" }` |

Mọi ghi là một `db.batch` (thay đổi + nhật ký + ghi nhận ảnh dùng); sửa đồng thời chặn bằng `version`. Trường mới của bài (lưu qua `PATCH posts/:id` và `POST posts`, có trong dữ liệu trả về): `seriesId?: string | null`, `seriesPosition?: number` — chỉ thêm vào schema lưu bài (tùy chọn); thiếu trường thì không đổi giá trị đang có. Gán bài vào bộ qua biểu mẫu bài cũng phải đi qua cùng kiểm tra bộ tồn tại, cùng section.

## Lớp đọc (agent 3; admin `src/libs/content`, V3 `src/lib/tlhp-content`)

Thêm vào `ContentRepository` (và cả ba nguồn nó có: D1, snapshot, B2; snapshot/B2 trả rỗng):

```ts
type SeriesSummary = { id: string; slug: string; title: string; description: string; coverUrl: string | null; partCount: number; kind: "audio" | "video" | "article" | "book"; latestDate: string; viewsTotal: number };
type SeriesDetail = SeriesSummary & { parts: PostSummary[] };           // parts theo series_position, chỉ bài đang hiển thị
listSeries(section: string): Promise<SeriesSummary[]>;                   // bộ published, còn ≥1 phần hiển thị
getSeries(section: string, slug: string): Promise<SeriesDetail | null>;
getTriTueSettings(opts?: { draft?: boolean }): Promise<Partial<Record<TriTueBlock, unknown>>>;   // giá trị thô; trang dùng read* của triTueSettings
```

- `PostSummary` thêm tùy chọn `series?: { id: string; slug: string; title: string; position: number; count: number } | null`.
- `PostQuery` thêm tùy chọn `kind?: Kind` (lọc theo loại như `mediaTypeOf`) và `excludeSeriesParts?: boolean` (mặc định false; khi true chỉ trả bài không thuộc bộ nào). Trang chính và trang con dùng `excludeSeriesParts: true` rồi ghép thêm bộ từ `listSeries`, để một bộ hiện thành một mục.
- Đọc khoan dung: bảng `series` chưa có (migration chưa chạy) → `listSeries` trả `[]`, `getSeries` trả `null`, `series` của bài là `null`, không ném lỗi; `getTriTueSettings` thiếu khóa → `{}`.
- Loại của bài (`kind`): giữ đúng quy tắc `mediaTypeOf` của V3 (`src/lib/wisdom.ts`): âm thanh → audio, video/YouTube → video, `sourceBook` → book, slug chuyên mục chứa `video`/`phap-am`/`an-pham-sach`, còn lại article. Admin và V3 dùng chung một hàm (chép nguyên văn, có test đối chiếu).

## Trang công khai V3 (agent 4, 5)

- `/tri-tue-phat-phap`: các khối theo thiết kế mục 4.1, đọc cài đặt qua `getTriTueSettings` + `read*`; revalidate 60 giây; không đọc `searchParams` (để giữ cache).
- Xem thử bản nháp: `?xem-thu=<mã>` đi qua cơ chế mã xem thử có hạn của bài viết hiện có (agent 3 tìm cách dùng lại, không tạo cơ chế mới); trang xem thử không lưu đệm và noindex.
- `/tri-tue-phat-phap/<slug chuyên mục>` (4 trang con): slug lấy từ chuyên mục có trong D1 của section; `/tri-tue-phat-phap/bo/<slug bộ>` (trang bộ). Thứ tự giải tuyến ở `[slug]`: trang cố định có sẵn (`hoc-tieng-tang`, `di-qua-kho-vui-cuoc-doi`) → `bo` → chuyên mục → bài (như hiện nay). Không đổi địa chỉ bài.
- API công khai `/api/public/tri-tue?kind=&sap-xep=&q=&trang=` trả `{ items, total, pageCount }` (12 mục/trang), cùng cách làm của `/api/public/dong-chay`.
- CSS Bexon: lớp `tt-*` trong `.tt-root`, tệp riêng; không đổi `globals.css` ngoài một dòng import. Không ảnh ngoài; ảnh qua `fitImage`/`imageSrcSet`; mọi ảnh có width/height (CLS 0). Chữ tiếng Việt có dấu đầy đủ. Mặc định khi chưa có dữ liệu: `TRI_TUE_DEFAULTS`.

## Việc kiểm của mỗi agent trước khi báo xong

Chạy `npm run typecheck`, `npm run lint`, test của phần mình, và toàn bộ test sẵn có của repo (admin: `npm test`; V3: `npm test` với `TLHP_WWW_SRC`). Test cũ phải xanh không sửa. Báo lại: tệp đã thêm/sửa, lệnh đã chạy và kết quả thật, điều chưa làm được.

## Đề nghị đổi hợp đồng

(trống)

### Agent 1 (máy chủ admin), 28/11/2026: hình dạng phản hồi và hai chỗ lệch nhỏ

Không đổi đường dẫn, quyền hay SQL; chỉ nói rõ những gì hợp đồng để ngỏ để agent 2 gọi đúng:

- `GET series` trả `{ series: [{id,slug,title,description,coverMediaId,coverUrl,status,position,partCount,version,updatedAt,section}] }` (làm theo `areas`), nhận thêm `?q=` lọc theo tên.
- `GET series/options?q=` trả `{ items: [{id,title,slug,status,partCount}] }` (tối đa 20, cả bộ ẩn); `GET tri-tue/pin-options` trả `{ items: [{type,id,title,kind,date}] }`.
- `GET series/:id`, `POST series`, `PUT series/:id`, `PUT series/:id/parts` đều trả cùng một dạng: bộ + `posts: [{id,title,position,kind,date}]` + `version`. `DELETE series/:id` trả 204. Body `POST series` không có `section` (cố định `tri-tue-phat-phap`).
- Bài lưu qua `PATCH posts/:id` (không phải PUT): thêm `seriesId`, `seriesPosition` vào cả body và dữ liệu trả về. Gỡ `seriesId` (null) thì `seriesPosition` tự về 0; nhân bản bài không giữ bộ.
- `counts` của `GET tri-tue` đếm bài đã xuất bản (không đếm nháp, đã xóa) của section, mỗi bài một lần (bài trong bộ vẫn được đếm), loại theo cùng quy tắc `mediaTypeOf`; chép tạm vào `src/admin/content/postKind.ts` cho tới khi agent 3 đưa hàm chung vào `src/libs/content`.
- Mục ghim: lưu bị từ chối (400, trường `pins.N`) chỉ khi id chưa từng có hoặc bài ở section khác; trỏ tới thứ đã xóa, ẩn, chưa xuất bản hay sai loại thì vẫn lưu và hiện trong `warnings`.
- Migration `0006`: vai trò Author thật chỉ nhận `series.view` (không nhận create/update/delete dù có ở `posts`), cho khớp vai trò mẫu "Author: chỉ view"; quyền `own` ở `posts` không được chép sang `series` vì bộ không có kiểm chủ sở hữu.
- Thùng rác: loại `series` có `isLive: () => false` (bộ không có quyền xuất bản riêng, và chỉ hiện khi còn phần hiển thị); khôi phục bộ không gắn lại các bài đã được thả ra.
- Cần thêm vào `tests/unit/helpers/permissionTable.ts` (tệp trợ giúp, không phải test cũ) các dòng tuyến và quyền mới, vì test ma trận quyền buộc mọi tuyến mới phải có mặt ở đó.

### Ghép admin, 28/11/2026: chốt hình dạng

- `GET tri-tue` có thêm `pinTitles` (tên các mục ghim của bản live và nháp); `POST tri-tue/preview-token` trả `{ token, expiresAt, path }`, giao diện dùng `path`.
- Giao diện không còn đọc "cả hai dạng": `series` → `{ series }`, `series/options` và `tri-tue/pin-options` → `{ items }`, `GET series/:id` phẳng kèm `posts` và `coverUrl`.
- Loại bài ở admin dùng đúng một hàm: `kindOfRow` của `src/libs/content/sources/d1.ts` (gọi `mediaTypeOf` của `kind.ts`); `postKind.ts` đã xóa.

### Ghép V3, 28/11/2026 (bản này là bản chép phía V3; bản gốc ở admin không bị sửa)

- API công khai `/api/public/tri-tue?kind=&muc=&sap-xep=moi-nhat|xem-nhieu&q=&trang=` có thêm `muc` (slug chuyên mục; chỉ có nghĩa với `kind=article` khi section có nhiều chuyên mục bài viết, lúc đó không kèm bộ). Trả `{ items, total, pageCount, page }`, 12 mục/trang; tham số bị giới hạn (`normalizeSubQuery`), tìm kiếm có phanh 40 lần/phút.
- Xem thử bản nháp: trang chính KHÔNG đọc `searchParams`. `next.config.ts` rewrite yêu cầu `/tri-tue-phat-phap?xem-thu=<mã>` sang `/tri-tue-phat-phap/xem-thu?ma=<mã>` (trang động, `Cache-Control: private, no-store`, noindex, địa chỉ trên trình duyệt không đổi). Vì vậy `path` admin trả về (`/tri-tue-phat-phap?xem-thu=<token>`) GIỮ NGUYÊN, admin không phải đổi. Mã sai hoặc hết hạn: trang rơi về bản đã xuất bản, không báo lỗi, không biểu ngữ. V3 cần bí mật `ADMIN_JWT_SECRET` (cùng giá trị với www) ở Worker `tlhp-v3`; không có thì xem thử luôn rơi về bản đã xuất bản.
- Lớp đọc: `PostSummary.kind/.media/.series`, `listSeries`, `getSeries`, `getTriTueSettings`, `resolveMediaUrls` ở `ContentRepository` (bản chép nguyên văn của admin, có test đối chiếu). `sources/d1.ts` export thêm `kindOfRow` theo admin.
- CSS: một bộ biến `--tt-*` ở `.tt-root` (src/features/tri-tue/tri-tue.css); trang con và trang bộ chạy trong `.tt-root.tt-sub`. Riêng khối "Các phần khác trong bộ" nằm trong trang bài nền tối nên có biến `--tt-nav-*`.

### Cứng hóa V3, 28/11/2026: khóa xem thử riêng

- Mã xem thử KHÔNG còn ký/kiểm bằng `ADMIN_JWT_SECRET`. Khóa là bí mật riêng `PREVIEW_SECRET`: admin ký (Worker `tlhp-web`), V3 kiểm (Worker `tlhp-v3`, `src/lib/tlhp-site/triTuePreview.ts`). Thiếu `PREVIEW_SECRET` ở V3 thì mọi mã bị từ chối và trang `/tri-tue-phat-phap/xem-thu` chuyển (307) về `/tri-tue-phat-phap` đã xuất bản.
- VIỆC CỦA CHỦ DỰ ÁN trước khi bật xem thử: đặt secret `PREVIEW_SECRET` với CÙNG MỘT giá trị ngẫu nhiên (≥ 32 byte) ở cả hai Worker `tlhp-web` và `tlhp-v3` (ví dụ `wrangler secret put PREVIEW_SECRET`); giá trị không ghi vào repo. Cục bộ: dòng `PREVIEW_SECRET=...` trong `.dev.vars` (đã git-ignore).
- `/tri-tue-phat-phap?xem-thu=<mã>` trả `Cache-Control: private, no-store` (luật header theo query trong `next.config.ts`; Next khớp header theo đường dẫn gốc nên luật cho `/tri-tue-phat-phap/xem-thu` một mình không đủ). noindex do metadata của trang xem thử.
- API `/api/public/tri-tue`: phanh 120 lần/phút/người cho mọi yêu cầu, 40 lần/phút cho tìm kiếm; `muc` không có trong chuyên mục của section thì 400.

## Hai Worker (28/11/2026)

- `tlhp-v3` phục vụ `www` và tên miền gốc (trang thật); `tlhp-v3-thu` phục vụ riêng `v3.` (bản thử, noindex theo host).
- Deploy luôn nói rõ đích: `TLHP_WORKER=thu npm run deploy` hoặc `TLHP_WORKER=www npm run deploy`; thiếu thì dừng. Lên `www` chỉ sau khi chủ dự án duyệt trên `v3.`.
- Cả hai đọc cùng D1 và R2 (chỉ đọc), nên nội dung sửa ở admin hiện ở cả hai.
