'use client';

// RV-13.2: ngôn ngữ của phần trang đang dựng. Trang tiếng Việt không có Provider này: `useT()` trả lại đúng chữ viết trong mã, nên trang
// tiếng Việt không tải từ điển nào. Bản dịch bọc trong LangProvider với bộ chữ ĐÃ DUYỆT của ngôn ngữ đó (app/[lang]/layout.tsx).
import { createContext, useContext, useMemo, type ComponentProps, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import type { Lang, Strings } from '@/lib/ngon-ngu/giao-dien';
import { hrefIn, LANG_INFO, splitLang } from '@/lib/ngon-ngu/dia-chi';

const LangContext = createContext<{ lang: Lang; strings: Strings } | null>(null);

export function LangProvider({ lang, strings, children }: { lang: Lang; strings: Strings; children: ReactNode }) {
  const value = useMemo(() => ({ lang, strings }), [lang, strings]);
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export type T = (source: string, params?: Record<string, string | number>) => string;

const fill = (text: string, params?: Record<string, string | number>) => (params ? text.replace(/\{(\w+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all)) : text);

const plain: T = fill;

/** Chữ của giao diện: `t("Xem khu vực: {name}", { name })`. Chữ nào dùng ở đây phải có trong FIXED_STRINGS (lib/ngon-ngu/giao-dien.ts; có test). */
export function useT(): T {
  const own = useContext(LangContext);
  return useMemo(() => (own ? (source, params) => fill(Object.hasOwn(own.strings, source) ? own.strings[source] : source, params) : plain), [own]);
}

/** Mã ngôn ngữ của bản dịch đang mở, `null` ở trang tiếng Việt. */
export const useLang = (): Lang | null => useContext(LangContext)?.lang ?? null;

/** Địa chỉ của một trang trong ngôn ngữ đang mở (giữ nguyên ở trang tiếng Việt). */
export function useHref(): (href: string) => string {
  const lang = useLang();
  return useMemo(() => (href) => hrefIn(lang, href), [lang]);
}

/** Thẻ <html> khi có ít nhất một ngôn ngữ đang mở: `lang` theo địa chỉ. Chưa có ngôn ngữ nào thì bố cục gốc dùng thẻ html thường. */
export function HtmlLang({ children, ...props }: ComponentProps<'html'>) {
  const { lang } = splitLang(usePathname() ?? '/');
  return (
    <html {...props} lang={lang ? LANG_INFO[lang].code : 'vi'}>
      {children}
    </html>
  );
}
