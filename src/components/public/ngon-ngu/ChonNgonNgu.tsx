'use client';

// Nút chọn ngôn ngữ ở đầu trang. Header chỉ dựng nó khi có ít nhất một ngôn ngữ đã duyệt đủ (chrome.languages).
// Mỗi lựa chọn là một liên kết thường tới đúng trang đang mở ở ngôn ngữ đó. Lựa chọn nhớ trong trình duyệt (localStorage): lần sau mở trang
// chủ thì về ngôn ngữ đã chọn. Việc đó chỉ xảy ra ở trình duyệt của người đã tự chọn; máy tìm kiếm luôn nhận đúng địa chỉ nó hỏi.
import { useEffect, useId, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Check, Languages } from 'lucide-react';
import type { SiteLanguage } from '@/components/public/SiteChrome';
import { LANG_INFO, samePageIn, splitLang } from '@/lib/ngon-ngu/dia-chi';
import { useT } from './NgonNgu';

const KEY = 'tlhp-ngon-ngu';

function remembered(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function remember(code: string) {
  try {
    localStorage.setItem(KEY, code);
  } catch {
    // trình duyệt chặn lưu trữ: chỉ không nhớ được lựa chọn
  }
}

export default function ChonNgonNgu({ languages }: { languages: SiteLanguage[] }) {
  const t = useT();
  const pathname = usePathname() ?? '/';
  const { lang } = splitLang(pathname);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useId();

  // Người đã chọn một ngôn ngữ mở lại trang chủ tiếng Việt: về trang chủ của ngôn ngữ đó.
  useEffect(() => {
    const saved = pathname === '/' ? remembered() : null;
    if (saved && languages.some((item) => item.code === saved)) window.location.replace(`/${saved}`);
  }, [pathname, languages]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const choices = [{ code: 'vi', name: 'Tiếng Việt', html: 'vi', href: samePageIn(null, pathname) }, ...languages.map(({ code }) => ({ code, name: LANG_INFO[code].name, html: LANG_INFO[code].code, href: samePageIn(code, pathname) }))];

  return (
    <div
      ref={box}
      className="relative shrink-0"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        setOpen(false);
        button.current?.focus();
      }}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={list}
        aria-label={t('Chọn ngôn ngữ')}
        title={t('Chọn ngôn ngữ')}
        onClick={() => setOpen(!open)}
        className="inline-flex items-center justify-center w-11 h-11 lg:w-9 lg:h-9 rounded-lg text-[#F2C14E] hover:text-[#FFDE59] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F2C14E]"
      >
        <Languages className="w-5 h-5" aria-hidden="true" />
      </button>
      <ul
        id={list}
        hidden={!open}
        className="absolute right-0 top-full mt-2 min-w-48 list-none m-0 p-1.5 rounded-xl border border-[#F2C14E]/45 bg-[#1A0F08] shadow-[0_16px_40px_rgba(0,0,0,0.85)]"
      >
        {choices.map((choice) => {
          const current = (lang ?? 'vi') === choice.code;
          return (
            <li key={choice.code}>
              {/* Thẻ <a> thường: đổi ngôn ngữ là mở trang mới, để thuộc tính lang, phông và tiêu đề đều đổi theo. */}
              <a
                href={choice.href}
                lang={choice.html}
                hrefLang={choice.html}
                aria-current={current ? 'true' : undefined}
                onClick={() => remember(choice.code)}
                className={`flex min-h-11 items-center justify-between gap-4 rounded-lg px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#F2C14E] ${current ? 'text-[#FFDE59]' : 'text-[#e3d2c1] hover:bg-[#F2C14E]/15 hover:text-[#FFDE59]'}`}
              >
                {choice.name}
                {current ? <Check className="w-4 h-4 shrink-0" aria-hidden="true" /> : null}
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
