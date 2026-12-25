'use client';

import { useEffect, useRef } from 'react';

const STOPS = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), iframe, video[controls], audio[controls], [tabindex]:not([tabindex="-1"])';

/** Các lớp phủ đang mở, lớp mở sau cùng ở cuối: chỉ lớp trên cùng nhận phím. */
const layers: HTMLElement[] = [];

/** Vị trí phải đưa tiêu điểm tới khi bấm Tab; `null` thì để trình duyệt tự đi. `at` là -1 khi tiêu điểm chưa nằm trên điểm dừng nào. */
export function tabTarget(count: number, at: number, back: boolean): number | null {
  if (count === 0) return null;
  if (at === -1) return back ? count - 1 : 0;
  if (back) return at === 0 ? count - 1 : null;
  return at === count - 1 ? 0 : null;
}

/**
 * Bàn phím cho lớp phủ không dùng <dialog>: đặt làm con đầu tiên của khung phủ.
 * Mở: đưa tiêu điểm vào lớp phủ. Đang mở: Tab không ra ngoài, Escape gọi `onClose`. Đóng: trả tiêu điểm về nút đã mở.
 * Lớp phủ đã tự nghe Escape thì bỏ `onClose`.
 */
export function BanPhimLopPhu({ onClose }: { onClose?: () => void }) {
  const mark = useRef<HTMLSpanElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const layer = mark.current?.parentElement;
    if (!layer) return;
    const cameFrom = document.activeElement;
    layers.push(layer);

    if (!layer.hasAttribute('role')) {
      layer.setAttribute('role', 'dialog');
      layer.setAttribute('aria-modal', 'true');
    }
    if (!layer.hasAttribute('aria-label') && !layer.hasAttribute('aria-labelledby')) {
      layer.setAttribute('aria-label', layer.querySelector('h1, h2, h3, h4')?.textContent?.trim() || 'Khung xem chi tiết');
    }
    layer.tabIndex = -1;
    layer.style.outline = 'none';
    if (!layer.contains(cameFrom)) layer.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (layers[layers.length - 1] !== layer) return;
      if (event.key === 'Escape') close.current?.();
      if (event.key !== 'Tab') return;
      const stops = [...layer.querySelectorAll<HTMLElement>(STOPS)].filter((el) => el.getClientRects().length > 0);
      const to = tabTarget(stops.length, stops.indexOf(document.activeElement as HTMLElement), event.shiftKey);
      if (to === null && stops.length) return;
      event.preventDefault();
      if (to !== null) stops[to].focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      layers.splice(layers.lastIndexOf(layer), 1);
      if (cameFrom instanceof HTMLElement && cameFrom.isConnected) cameFrom.focus({ preventScroll: true });
    };
  }, []);

  return <span ref={mark} hidden />;
}
