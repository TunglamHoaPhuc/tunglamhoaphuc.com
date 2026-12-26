'use client';

// Khung cuộn dọc có dòng thời gian (KC.2, KC.3), dùng cho trang Lịch sử và phần Tiến trình 8 chặng của Bảo Tàng.
// Trang cuộn tự nhiên: ảnh đứng lại bằng CSS sticky, chữ đi qua; không bắt con lăn, không cuộn ngang. Mã phía trình duyệt chỉ
// làm hai việc: đánh dấu mốc đang xem và tải ảnh khung đó cùng 2 khung kế. Tắt JavaScript vẫn đủ chữ, đủ ảnh (noscript).
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { imageSources } from '@/lib/image-sources';
import { khungCanTai, type KhungKeChuyen } from '@/lib/ke-chuyen/khung';
import './ke-chuyen.css';

interface Props {
  id: string;
  tieuDe: string;
  khung: KhungKeChuyen[];
  /** `canh`: ảnh phủ hết bề ngang, chữ nằm trên ảnh. `tuong`: ảnh nguyên hình trong khung, chữ đứng bên cạnh. */
  kieu: 'canh' | 'tuong';
  /** Phần nằm ngay đầu trang: tải ảnh ngay thay vì đợi cuộn gần tới. */
  taiNgay?: boolean;
  /** Nguồn ảnh, gom thành một dòng ở cuối phần. */
  nguonAnh?: string[];
}

const BAC_ANH = [640, 960, 1280, 1920] as const;
// Ảnh cảnh trên điện thoại cao 52svh nên bị cắt hai bên và vẽ rộng hơn màn hình; 108vw đưa máy 3x lên bậc 1280.
const SIZES = { canh: '(min-width: 1024px) 100vw, 108vw', tuong: '(min-width: 1024px) 45vw, 100vw' };

export function KeChuyen({ id, tieuDe, khung, kieu, taiNgay = false, nguonAnh = [] }: Props) {
  const danhSach = useRef<HTMLOListElement>(null);
  const [dangXem, setDangXem] = useState(0);
  const [daTai, setDaTai] = useState(() => khungCanTai(0, khung.length));

  useEffect(() => {
    const cac = Array.from(danhSach.current?.children ?? []);
    // Mốc đang xem là khung cắt ngang giữa màn hình.
    const mat = new IntersectionObserver(
      (muc) => {
        const vao = muc.find((m) => m.isIntersecting);
        if (!vao) return;
        const i = cac.indexOf(vao.target);
        setDangXem(i);
        setDaTai((cu) => {
          const them = khungCanTai(i, cac.length).filter((k) => !cu.includes(k));
          return them.length ? [...cu, ...them] : cu;
        });
      },
      { rootMargin: '-50% 0px -50% 0px' },
    );
    cac.forEach((c) => mat.observe(c));
    return () => mat.disconnect();
  }, [khung.length]);

  const anh = (k: KhungKeChuyen, luoi: boolean, uuTien = false) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      {...imageSources(k.anh.src, 1280, BAC_ANH, SIZES[kieu])}
      alt={k.anh.alt}
      width={1920}
      height={1280}
      loading={luoi ? 'lazy' : 'eager'}
      fetchPriority={uuTien ? 'auto' : 'low'}
      decoding="async"
      onError={(e) => {
        e.currentTarget.style.visibility = 'hidden';
      }}
    />
  );

  return (
    <section id={id} className={`kc kc--${kieu}`} aria-labelledby={`${id}-ten`}>
      <h2 id={`${id}-ten`} className="kc-ten">
        {tieuDe}
      </h2>
      <div className="kc-than">
        <nav className="kc-truc" aria-label="Dòng thời gian">
          <ol>
            {khung.map((k, i) => (
              <li key={k.id}>
                <a href={`#${k.id}`} aria-current={i === dangXem ? 'true' : undefined}>
                  {k.nhan}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <ol className="kc-khungs" ref={danhSach}>
          {khung.map((k, i) => (
            <li key={k.id} id={k.id} className="kc-khung" tabIndex={-1}>
              <div className="kc-anh">{daTai.includes(i) ? anh(k, !taiNgay, i === 0) : <noscript>{anh(k, true)}</noscript>}</div>
              <div className="kc-chu">
                <div className="kc-the">
                  <h3>
                    <span className="kc-nhan">{k.nhan}</span>
                    {k.tieuDe ? <span className="kc-tieu-de">{k.tieuDe}</span> : null}
                  </h3>
                  {k.cau ? <p className="kc-cau">{k.cau}</p> : null}
                  {k.doan.map((d, j) => (
                    <p key={j}>{d}</p>
                  ))}
                  {k.chuThich ? <p className="kc-chu-thich">Ảnh: {k.chuThich}</p> : null}
                  {k.lienKet?.length ? (
                    <ul className="kc-lien-ket">
                      {k.lienKet.map((l) => (
                        <li key={l.href}>
                          <Link href={l.href} prefetch={false}>
                            {l.ten}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </div>
      {nguonAnh.length ? <p className="kc-nguon">Nguồn ảnh. {nguonAnh.join('; ')}.</p> : null}
    </section>
  );
}
