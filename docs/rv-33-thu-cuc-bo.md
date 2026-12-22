# RV-33: xem thử các trang /khoa-tu ở máy cục bộ

Dựng D1 và R2 mô phỏng bằng miniflare trong `.cloudflare/state` (git không theo dõi). Không đụng D1, R2 hay Worker thật.
Luôn dùng `vite.e2e.config.ts` (có `remoteBindings: false`); không dùng `vite.config.ts` cho việc này.

## Cần có

- Một tệp SQLite có dữ liệu thật và đủ migration 0000 đến 0008. Tạo ở repo admin: `npm run import -- --from=snapshot --db=<tệp.sqlite> --migrate`.
- Migration `0009_dong-su-kien-khoa-tu.sql` của repo admin.

## Các bước

Chạy trong thư mục gốc của repo V3 (Git Bash).

1. Tạo khóa ký mã xem thử cho máy cục bộ. Tệp `.dev.vars` đã được git bỏ qua:

   ```bash
   [ -f .dev.vars ] || node -e "require('fs').writeFileSync('.dev.vars','PREVIEW_SECRET='+require('crypto').randomBytes(32).toString('hex')+'\n')"
   ```

2. Build, rồi bật máy chủ một lần để miniflare tạo tệp D1:

   ```bash
   TLHP_CONTENT_SOURCE=d1 npx vite build --config vite.e2e.config.ts
   TLHP_CONTENT_SOURCE=d1 npx vite preview --config vite.e2e.config.ts --port 3012
   ```

   Mở `http://localhost:3012/khoa-tu` (lúc này trả 404, đúng khi chưa có bảng), rồi tắt máy chủ.

3. Chép dữ liệu và thêm dữ liệu mẫu. Tệp nguồn chỉ được chép ra, không bị sửa:

   ```bash
   node scripts/rv33-thu-cuc-bo.mjs <tệp.sqlite> <repo admin>/migrations/0009_dong-su-kien-khoa-tu.sql
   ```

4. Bật lại máy chủ bằng lệnh `vite preview` ở bước 2 và mở:

   - `/khoa-tu`, `/khoa-tu/vu-lan`
   - `/khoa-tu/vu-lan/vu-lan-2026` (đủ ba chặng, có tiếng), `/khoa-tu/vu-lan/vu-lan-2026/lich.ics`
   - `/khoa-tu/phat-dan/phat-dan-2027` (kỳ sắp tới, có nút Thêm vào lịch)
   - Khối "Thuộc khóa tu": `/dong-chay-hoang-phap/dai-le-vu-lan-bao-hieu-2025-phan-2`, `/lich-tu-hoc/cong-tu-phap-hoi-niem-phat-thang-10-binh-ngo-ngay-2`

5. Trang xem thử cần một mã đã ký. Lệnh này in ra địa chỉ dùng được 7 ngày trên máy này:

   ```bash
   node -e "const c=require('crypto'),k=require('fs').readFileSync('.dev.vars','utf8').match(/PREVIEW_SECRET=(\S+)/)[1],p=Buffer.from(JSON.stringify(['event-instance','mau-vl26','mau-mau-vl26',Date.now()+6048e5])).toString('base64url');console.log('http://localhost:3012/khoa-tu/xem-thu?ma='+p+'.'+c.createHmac('sha256',k).update('preview:'+p).digest('base64url'))"
   ```

## Lưu ý

- Mọi chữ của các kỳ mẫu đều ghi là nội dung mẫu. Không đưa dữ liệu này lên D1 thật.
- Tệp tiếng mẫu dài 10 phút, mỗi phút cao hơn phút trước, để nghe là biết đã tua đúng chỗ.
- R2 cục bộ chỉ có tệp tiếng. Ảnh lấy từ kho công khai cũ qua đường dự phòng của `/anh-goc`, nên một vài ảnh bài rất cũ có thể trả 404.
