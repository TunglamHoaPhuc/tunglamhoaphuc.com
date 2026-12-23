# tunglamhoaphuc.com — hướng dẫn cho người và công cụ làm việc trong repo

Trang web chùa Tùng Lâm Hòa Phúc: trang công khai (Next.js App Router chạy bằng **vinext** trên Cloudflare Workers, giao diện Bexon + Bootstrap/SCSS) và **Admin CMS** tại `/quan-tri`.

## Cấu trúc thư mục

| Đường dẫn | Nội dung |
|---|---|
| `src/app/(home)`, `src/app/(site)` | Trang công khai |
| `src/app/quan-tri/` | Giao diện admin (`(khach)` chưa đăng nhập, `(khung)` có menu và phiên), CSS riêng `admin.css` (lớp `tq-*`) |
| `src/app/api/quan-tri/v1/[...path]/route.ts` | Cổng duy nhất của API admin; nối bindings Worker vào `dispatch` |
| `src/admin/` | Mã máy chủ của admin: `auth/` (mật khẩu, phiên, 2FA, đặt lại mật khẩu), `rbac/` (danh mục quyền, vai trò mẫu), `users/`, `media/`, `content/` (bài viết), `taxonomy/` (chuyên mục, menu, icon), `special/` (lịch, bảo tượng, trang chủ, lời Thầy), `ops/` (nhật ký, thùng rác, SEO, cấu hình, sao lưu), `audit/`, `mail/`, `http/` (bộ định tuyến, lỗi, phân trang) |
| `src/components/admin/` | Component giao diện admin |
| `src/libs/siteData.ts` | Trang công khai đọc cấu hình và menu do admin sửa (có dự phòng `src/config/site.ts`) |
| `src/db/schema.ts`, `migrations/` | Schema D1 và migration (0000 khởi tạo; 0001–0004 cho admin) |
| `scripts/` | `dev-db.ts` (D1 cục bộ), `import.ts` (nhập snapshot), `backfill-admin.ts`, … |
| `docs/admin-architecture.md` | Thiết kế admin đã duyệt; `docs/site-inventory.md` kiểm kê trang; `docs/van-hanh/` vận hành |
| `tests/unit`, `tests/e2e` | Vitest và Playwright |

## Biến môi trường và bí mật của admin

Chỉ tên biến, không bao giờ ghi giá trị vào repo. Cục bộ nằm trong `.dev.vars` (đã git-ignore).

| Biến | Việc |
|---|---|
| `ADMIN_JWT_SECRET` | Ký token truy cập (≥ 32 byte ngẫu nhiên) |
| `ADMIN_ENC_KEY` | Khóa AES-256 (base64 của 32 byte): mã hóa bí mật 2FA và mật khẩu SMTP |
| `ADMIN_BASE_URL` | Địa chỉ duy nhất mà admin trả lời, hiện là `https://quantri.tunglamhoaphuc.com`; ở tên miền khác admin trả 404 |
| `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD` | Chỉ dùng khi tạo Super Admin đầu tiên (`--seed`); tài khoản đó bị buộc đổi mật khẩu ở lần đăng nhập đầu |

`cloudflare.config.ts` chỉ khai báo các biến trên khi chạy `vite dev` hoặc khi build với `TLHP_ADMIN=1`. **Admin chạy ở `quantri.tunglamhoaphuc.com`** (Worker `tlhp-web`, xem `docs/van-hanh/d1.md` mục 7). Từ 23/11/2026 www và tên miền gốc do Worker `tlhp-v3` phục vụ, và `v2.` đã gỡ khỏi `tlhp-web` ngày 25/11/2026, nên **mọi lần deploy `tlhp-web` phải giữ cả hai biến**, từ một worktree sạch: `TLHP_ADMIN=1 ADMIN_BASE_URL=https://quantri.tunglamhoaphuc.com npm run deploy:v2`. `npm run deploy:v2` dừng ngay khi có `TLHP_ADMIN=1` mà `ADMIN_BASE_URL` trống, không phải https, hoặc trỏ về máy cục bộ (`scripts/deploy-env.mjs`). Thiếu chúng thì `/api/quan-tri` trả `503` ("thiếu: ADMIN_BASE_URL") và không đăng nhập được (đã xảy ra sau một lần deploy 22/11). Mật khẩu băm Argon2id tốn 236–605 ms CPU mỗi lần, nên admin cần gói Workers Paid, đang có hiệu lực; không đổi gói cước.

## Lệnh

```powershell
npm run dev                         # trang + admin ở http://localhost:3001
npm run dev:db -- --init --seed     # (dừng npm run dev trước) áp migration vào D1 CỤC BỘ, tạo .dev.vars, tạo Super Admin đầu tiên
npm run dev:db                      # chỉ áp migration mới vào D1 cục bộ
npm run db:generate                 # sinh migration từ src/db/schema.ts (phần dữ liệu thêm tay vào tệp SQL)
npm run import -- --from=snapshot --db=<tệp.sqlite> --migrate   # nhập snapshot vào một tệp SQLite
npm run backfill:admin              # ghi nhận ảnh nằm trong nội dung bài vào media_usage (D1 cục bộ)
npm run typecheck && npm run lint && npm test
npm run test:e2e                    # Playwright
```

Tài khoản đăng nhập thử cục bộ nằm trong `.dev.vars` (`ADMIN_SEED_*`); sau khi đổi mật khẩu trên giao diện, cập nhật lại dòng đó nếu cần.

## Quy ước làm việc

- Admin chỉ thêm migration mới, không sửa `0000`. Migration chạy được trên dữ liệu thật: thử bằng cách nhập `data/snapshot` vào một tệp SQLite rồi áp migration.
- Mọi thao tác ghi của admin là một `db.batch` gồm thay đổi + dòng nhật ký (+ bản phiên bản nếu là nội dung); sửa đồng thời được chặn bằng cột `version`.
- Kiểm quyền ở máy chủ (`needs` của route, và quyền "của mình" kiểm trong handler); giao diện chỉ ẩn nút.
- Không bao giờ chạy migration, seed hay deploy lên D1/Worker thật mà chưa được chủ dự án đồng ý; không đổi gói cước Cloudflare.
- Chỉ stage tệp theo từng đường dẫn khi commit (cây làm việc có thể chứa việc dở của người khác).
- Nội dung chữ trong giao diện là tiếng Việt có dấu đầy đủ; không dùng cửa sổ bật, toast hay `window.confirm` (phản hồi là khối nằm trong luồng trang).

## Thử trên v3. trước, duyệt rồi mới lên www (quy tắc từ 28/11/2026)

Áp dụng cho mọi việc đổi trang công khai, kể từ 28/11/2026:

1. Làm và kiểm ở máy cục bộ (typecheck, lint, test, bản build).
2. Đưa lên **bản thử `v3.tunglamhoaphuc.com`**; chủ dự án xem ở đó.
3. Chỉ khi chủ dự án nói đồng ý mới đưa lên `www` (và tên miền gốc). Mỗi lần lên www là một lần xin đồng ý riêng.

Trang công khai của www chạy bằng bản V3 (Worker `tlhp-v3`, repo `E:\tung-lam-hoa-phuc-v3`, nhánh deploy `feat/v3-ux-all`); repo này (Worker `tlhp-web`) chỉ còn phục vụ admin ở `quantri.` và `v2.`. **Hai Worker (từ 28/11/2026):** `tlhp-v3` phục vụ `www` và tên miền gốc (trang thật); `tlhp-v3-thu` phục vụ riêng `v3.` (bản thử, noindex theo host), cùng đọc D1 và R2. Deploy V3 luôn nói rõ đích: `TLHP_WORKER=thu npm run deploy` (v3.) hoặc `TLHP_WORKER=www npm run deploy` (trang thật, chỉ sau khi chủ dự án duyệt trên v3.); thiếu biến thì script dừng. Deploy từ thư mục sạch và hồ sơ `cf` `tlhp` (xem `docs/van-hanh/d1.md`).

Thứ tự khi một việc cần cả admin lẫn trang công khai: migration chỉ thêm (chủ đồng ý) → admin `quantri.` → bản thử `v3.` → chủ duyệt → `www`. Trang công khai phải chạy đúng cả khi dữ liệu mới chưa có (dùng nội dung mặc định).

## Tính năng admin mới phải đứng riêng (quy tắc từ 28/11/2026)

Chủ dự án sửa trực tiếp trên admin đang chạy, nên một màn mới không được làm đổi cách chạy của các mục đã có:

- **Dữ liệu riêng:** khóa `setting` có tiền tố riêng của trang (ví dụ `page.tri-tue.*`) hoặc bảng mới; không dùng lại khóa hay cột của mục khác cho nghĩa mới. Migration chỉ thêm (bảng mới, cột mới có giá trị mặc định), không đổi tên, không xóa, không sửa dữ liệu cũ.
- **Mã riêng:** tệp dịch vụ và tệp route riêng trong `src/admin/`, thư mục component riêng trong `src/components/admin/`, lớp CSS `tq-*` có tiền tố riêng. Tệp dùng chung chỉ được **thêm dòng** (đăng ký route, mục menu, mục quyền, một ô mới trong biểu mẫu); không sửa hàm, schema hay handler của mục khác.
- **Quyền riêng:** module quyền mới trong `src/admin/rbac/catalog.ts`; không nới quyền của module cũ.
- **Trang công khai đọc khoan dung:** giá trị thiếu hoặc sai thì dùng mặc định trong mã, không bao giờ làm trang trống hay lỗi. Schema dùng chung giữa www và V3 phải có test đối chiếu (như `v3-home-settings-parity`).
- **Lưu nháp rồi xuất bản:** sửa xong lưu nháp, trang công khai chỉ đọc bản đã xuất bản; mỗi lần ghi có dòng nhật ký.
- **Bằng chứng không ảnh hưởng:** toàn bộ test đã có (unit và e2e admin) phải xanh mà không sửa test cũ; nếu buộc phải sửa một test cũ thì dừng lại hỏi chủ dự án.

## Vận hành admin

Xem `docs/admin-architecture.md` (thiết kế), `docs/van-hanh/` (D1, ảnh, sao lưu, chuyển www). Các tài khoản, vai trò và quyền quản lý tại `/quan-tri/tai-khoan` và `/quan-tri/vai-tro`; nhật ký tại `/quan-tri/nhat-ky`; thùng rác tại `/quan-tri/thung-rac`.

## Trình soạn thảo bài viết (nhánh feat/admin-editor-optimization)

- `src/components/admin/content/RichEditor.tsx` + `editorExtensions.ts`: TipTap với phông (3 phông cố định), cỡ chữ, màu chữ, tô sáng, căn lề, thụt lề, giãn dòng, sub/sup, bảng (gộp/tách ô), ảnh có độ rộng và căn lề, liên kết nofollow, dán sạch từ Word/Docs (`cleanPastedHtml`), đếm từ, mục lục tiêu đề.
- Định dạng được lưu là `style` nội tuyến, và **chỉ** những thuộc tính trong `safeStyle` (`src/admin/content/html.ts`) được máy chủ giữ; thêm một kiểu định dạng mới phải thêm ở đó kèm test (`tests/unit/admin/content-style.test.ts`). Trang V3 là repo riêng, hiển thị các style này qua HTML đã lọc.
- `localDraft.ts`: bản nháp thân bài trên trình duyệt (3 giây sau khi ngừng gõ), không bao giờ tự gửi lên máy chủ.
- Danh sách bài có chọn nhiều và xuất bản/xóa hàng loạt; chạy từng bài qua endpoint đơn nên quyền và phiên bản kiểm từng bài.
- e2e: `tests/e2e/admin/editor-format.spec.ts`. Chạy trên bản build (`TLHP_ADMIN=1 TLHP_CONTENT_SOURCE=d1 ADMIN_BASE_URL=http://localhost:3021 npx vite build --config vite.e2e.config.ts`, rồi `vite preview --config vite.e2e.config.ts --port 3021`, `.dev.vars` cùng địa chỉ). Dev server không dùng được cho e2e admin.
- Checklist (TaskList/TaskItem) đã có; HTML lưu `ul[data-type=taskList] > li[data-type=taskItem][data-checked]`, trang công khai và V3 cần CSS riêng để vẽ ô tích. Thư viện Media đã tải lười, bộ chọn chỉ dựng khi mở.
- Giao diện admin thu nhỏ 7% bằng `--tq-zoom: 0.93` (admin.css; mọi `100vh` chia cho biến này). Thanh lọc `role="search"` là lưới chia đều; danh sách bài thêm `tq-toolbar--row` để nằm một hàng từ 1100px.
- Chưa làm: mục lục tự động trên trang công khai (mã trang công khai và V3 do phiên khác giữ).

## Ảnh mờ: kiểm tệp nguồn trước, đừng chỉ chỉnh `sizes` (lỗi đã lặp lại, ghi ngày 23/12/2026)

- **Nguyên nhân gốc:** album nhập từ WordPress trỏ tới **ảnh thu nhỏ** (đuôi `-668x444`, `-444x668`…), không phải ảnh gốc. Ngày 23/12/2026 có 18.627 trên 21.574 dòng `media` như vậy. Ví dụ bài `post-29089`: 67 ảnh album là 668×444 hoặc 444×668, ảnh gốc là 1500×998 hoặc 998×1500.
- **Lần sửa trước (`da60023`, 22/12/2026)** chỉ nới `sizes` của lưới V3. Trình duyệt xin bản lớn hơn nhưng nguồn chỉ rộng 668 px nên ảnh vẫn mờ.
- **Khi có báo ảnh mờ:** đo kích thước thật của tệp đang hiện, so với khung hiển thị nhân tỉ lệ màn hình. Tệp nhỏ hơn khung hoặc tên có đuôi `-<rộng>x<cao>` thì sửa **nguồn**, không chỉ sửa `sizes` hay CSS.
- **Phần lớn ảnh gốc chỉ có trên B2, chưa có trong R2.** Địa chỉ `/anh-goc/…` vẫn trả 200 vì route rơi về B2, nên mã 200 không chứng minh ảnh đã ở R2 hay đã có biến thể.
- **Thứ tự bắt buộc** (`scripts/media-originals.ts`, chi tiết ở `docs/van-hanh/anh.md`): `copy` (B2 sang R2), `plan`, dựng biến thể (`scripts/media-variants.mjs`), `sql`, áp vào D1, `check`. Đổi nguồn khi chưa có biến thể làm mỗi ô ảnh tải cả tệp gốc 200 đến 400 KB.
- **Sau mỗi lần nhập dữ liệu:** chạy `npx tsx scripts/media-originals.ts check --max=1 --max-missing=0`; ảnh mới nhập vẫn mang địa chỉ thu nhỏ.
- **Không để `src/db/import.ts` ghi đè `r2_key`, `url`, `filename` của dòng `media` đã có** (danh sách `KEPT`): nó sẽ đưa ảnh mờ trở lại và phá ảnh đã "Thay ảnh".
- Hai dòng `media` có thể dùng chung một tệp gốc: chỉ xóa tệp R2 khi không còn dòng nào khác dùng nó (`fileIsShared`).
- Áp dữ liệu vào D1 thật hoặc deploy phải được chủ dự án đồng ý từng lần.
