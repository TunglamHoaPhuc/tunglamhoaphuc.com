# Hướng dẫn gửi thay đổi giao diện cho web chùa

Dành cho người của Bổn tự muốn tự sửa giao diện trang công khai. Người duyệt là chú Hiếu. Mọi thay đổi lên bản thử `v3.tunglamhoaphuc.com` trước; Bổn tự đồng ý rồi mới lên `www`.

**Kho mã đang công khai.** Không đưa mật khẩu, khóa hay thông tin Phật tử vào mã, ảnh hoặc lời ghi.

## 1. Cài một lần

- Git, Node.js 22 trở lên, VS Code.
- Một tài khoản GitHub riêng của người sửa mã. Không dùng chung tài khoản quản trị của chùa.

Mở PowerShell trong thư mục muốn để mã, chạy lần lượt:

```powershell
git clone -b v3 -c core.autocrlf=input https://github.com/TunglamHoaPhuc/tunglamhoaphuc.com.git tlhp-v3
cd tlhp-v3
npm ci
mkdir data\snapshot
curl.exe -L -o snapshot.tar.gz https://github.com/TunglamHoaPhuc/tunglamhoaphuc.com/releases/download/snapshot-data/snapshot.tar.gz
tar -xzf snapshot.tar.gz -C data\snapshot
```

`data\snapshot` là dữ liệu mẫu để xem trang trên máy. Không cần tài khoản Cloudflare.

## 2. Mỗi việc một nhánh

Không sửa trực tiếp trên `v3` hoặc `main`. Tên nhánh bắt đầu bằng `chua/`, viết không dấu:

```powershell
git switch v3
git pull
git switch -c chua/gian-cach-tieu-de
```

## 3. Chạy thử trên máy

```powershell
npx vite dev --config vite.e2e.config.ts --port 3011
```

Mở http://localhost:3011. Lần đầu chờ khoảng một phút. Nếu báo lỗi, nhấn Ctrl+C rồi chạy lại lệnh. Sửa tệp nào, trang tự đổi theo.

| Muốn sửa | Tìm ở |
|---|---|
| Màu, phông, khoảng cách chung | `src/app/globals.css` |
| Một trang | `src/app/(public)/` |
| Khối giao diện | `src/components/`, `src/features/` |
| Bài viết, ảnh, menu | Trang quản trị, không sửa trong mã |

Xin không sửa: `cloudflare.config.ts`, `package.json`, `package-lock.json`, `scripts/`, `src/lib/`, `.github/`.

## 4. Kiểm và gửi

```powershell
npm run type-check
npm test
git status
git add src/app/globals.css
git commit -m "Giãn cách tiêu đề trang chủ"
git push -u origin chua/gian-cach-tieu-de
```

Lệnh `git add` ghi đúng tên các tệp mình đã sửa (xem ở `git status`), không dùng `git add .`.

Mở trang GitHub của kho, bấm **Compare & pull request**:

1. Đổi ô **base** từ `main` sang `v3`.
2. Ghi: sửa gì, ở trang nào, ảnh trước và ảnh sau ở máy tính và điện thoại.
3. Bấm **Create pull request**. Không bấm **Merge**.

Trong khoảng 10 phút GitHub tự kiểm và hiện dấu xanh hoặc đỏ. Dấu đỏ thì bấm **Details** xem dòng báo lỗi, sửa trên cùng nhánh rồi `git add`, `git commit`, `git push` lại. Chú Hiếu xem, góp ý ngay trong trang đó, rồi đưa lên bản thử.

## 5. Việc của chủ kho: bật bảo vệ nhánh

Chỉ tài khoản GitHub sở hữu kho (tài khoản của chùa) bật được. Chưa bật thì kiểm tra tự động chỉ báo đỏ chứ không chặn được việc gộp hay đẩy thẳng.

Vào **Settings → Rules → Rulesets → New ruleset → New branch ruleset**:

1. **Ruleset name:** `Bảo vệ v3 và main`. **Enforcement status:** Active.
2. **Target branches → Add target → Include by pattern:** thêm `v3`, thêm `main`.
3. Đánh dấu **Restrict deletions**, **Block force pushes**, **Require a pull request before merging**.
4. Bấm **Create**.
5. Tạo thêm một ruleset cho riêng `v3`, đánh dấu **Require status checks to pass** và thêm hai mục: `V3 - kiểu, lint, build` và `V3 - kiểm thử đơn vị`.
6. Tạo thêm một ruleset cho riêng `main` với hai mục: `Lint, types, unit tests, build` và `End-to-end tests (desktop and phone)`.

Thử lại: đẩy thẳng một thay đổi vào `v3` phải bị từ chối.
