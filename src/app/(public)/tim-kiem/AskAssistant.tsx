"use client";

// Khối "Hỏi trợ lý" trong trang tìm kiếm (RV-03.4). Chỉ gọi máy chủ khi khách bấm (hoặc bấm "Hỏi trợ lý" ở trang chủ). Nguồn hiện trước,
// chữ hiện dần. Hết lượt trong ngày, mất mạng hay mô hình hỏng thì khối nhường chỗ cho kết quả tìm kiếm bên dưới, không báo lỗi.
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useHref, useLang, useT, type T } from "@/components/public/ngon-ngu/NgonNgu";
import { fill } from "@/lib/ngon-ngu/chu";
import { type AssistantEvent, type AssistantSource, readEvents } from "@/lib/tro-ly/events";

const AVO = { fontFamily: "'UTM Avo', sans-serif" } as const;
const NIAGARA = { fontFamily: "'UTM Niagara', serif" } as const;

export type AssistantState = {
  phase: "idle" | "asking" | "answering" | "done" | "cut" | "none" | "rest" | "wait";
  text: string;
  sources: AssistantSource[];
};

export const IDLE: AssistantState = { phase: "idle", text: "", sources: [] };

/** Trạng thái mới của khối sau một sự kiện của cổng. */
export function nextState(state: AssistantState, event: AssistantEvent): AssistantState {
  switch (event.type) {
    case "sources":
      return { ...state, sources: event.sources };
    case "text":
      return { ...state, phase: "answering", text: state.text + event.text };
    case "done":
      return { ...state, phase: event.cut ? "cut" : "done", sources: state.sources.filter((source) => event.cited.includes(source.number)) };
    case "none":
      return { phase: "none", text: "", sources: event.sources };
    case "rest":
      return { phase: "rest", text: "", sources: event.sources };
  }
}

const statusTexts = (t: T): Record<AssistantState["phase"], string> => ({
  idle: "",
  asking: t("Đang tìm trong các bài của chùa…"),
  answering: t("Đang trả lời…"),
  done: t("Câu trả lời do máy tổng hợp từ các bài dưới đây, có thể thiếu hoặc sai. Kính mời quý vị đọc bài gốc."),
  cut: t("Trợ lý dừng ở đây. Kính mời quý vị đọc tiếp trong các bài dưới đây."),
  none: t("Trợ lý chưa tìm thấy câu trả lời trong các bài của chùa. Kính mời quý vị xem kết quả tìm kiếm bên dưới hoặc thử từ khóa ngắn hơn."),
  rest: t("Trợ lý đang tạm nghỉ. Kính mời quý vị dùng kết quả tìm kiếm bên dưới."),
  wait: t("Quý vị hỏi hơi nhanh, mời đợi một phút rồi hỏi lại."),
});

/** Câu trả lời với mỗi số nguồn [1] thành liên kết tới bài đó; số không có trong danh sách thì bỏ, số mở đầu (dấu cho máy chủ) thì không vẽ. */
export function answerParts(text: string, sources: AssistantSource[], t: T = fill, to: (href: string) => string = (href) => href): ReactNode[] {
  return text.replace(/^\s*(?:\[[\d,;\s]+\]\s*)+/, "").split(/(\[[\d,;\s]+\])/).flatMap((part, i): ReactNode[] => {
    if (!/^\[[\d,;\s]+\]$/.test(part)) return part ? [part] : [];
    return (part.match(/\d+/g) ?? []).flatMap((digits, k) => {
      const source = sources.find((item) => item.number === Number(digits));
      return source
        ? [
            <Link key={`${i}-${k}`} prefetch={false} href={to(source.href)} aria-label={t("Nguồn {n}: {title}", { n: source.number, title: source.title })} className="rounded px-0.5 text-sm font-bold text-[#F2C14E] underline underline-offset-2 hover:text-white">
              {source.number}
            </Link>,
          ]
        : [];
    });
  });
}

function Sources({ sources, title }: { sources: AssistantSource[]; title: string }) {
  const t = useT();
  const to = useHref();
  // Tên bài tiếng Việt ở trang của một bản dịch.
  const vi = useLang() ? "vi" : undefined;
  if (!sources.length) return null;
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-sm font-bold text-[#E2C89B]" style={AVO}>{title}</h3>
      <ol className="list-none p-0 m-0 flex flex-col divide-y divide-[#F2C14E]/15">
        {sources.map((source) => (
          <li key={source.number}>
            <Link prefetch={false} href={to(source.href)} className="group flex min-h-11 items-baseline gap-3 py-2.5 text-[15px] leading-snug text-[#e3d2c1]" style={AVO}>
              <span className="w-5 shrink-0 text-right font-bold text-[#F2C14E] tabular-nums">{source.number}</span>
              <span className="min-w-0 break-words">
                <span className="font-bold text-[#F2C14E] underline-offset-4 group-hover:underline group-focus-visible:underline" lang={vi}>{source.title}</span>
                {source.section ? <span className="text-sm text-[#E2C89B]"> · {t(source.section)}</span> : null}
                {source.date ? <span className="text-sm text-[#E2C89B]"> · {source.date.split("-").reverse().join("/")}</span> : null}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Phần nhìn của khối, tách khỏi việc gọi máy chủ để kiểm thử dựng được từng trạng thái. */
export function AssistantPanel({ state, onAsk }: { state: AssistantState; onAsk: () => void }) {
  const { phase, text, sources } = state;
  const t = useT();
  const to = useHref();
  const vi = useLang() ? "vi" : undefined;
  const status = statusTexts(t);
  const busy = phase === "asking" || phase === "answering";
  return (
    <section id="tro-ly" aria-labelledby="tro-ly-tieu-de" aria-busy={busy} className="rounded-2xl border border-[#F2C14E]/30 bg-[#25170E] p-5 md:p-6 flex flex-col gap-4">
      <h2 id="tro-ly-tieu-de" tabIndex={-1} className="text-3xl font-normal text-[#F2C14E] outline-none" style={NIAGARA}>
        {t("Hỏi trợ lý")}
      </h2>
      {phase === "idle" || phase === "wait" ? (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[15px] leading-relaxed" style={AVO} role={phase === "wait" ? "status" : undefined}>
            {phase === "wait" ? status.wait : t("Trợ lý đọc các bài đã đăng trên trang rồi trả lời, kèm liên kết tới bài gốc.")}
          </p>
          <button
            type="button"
            onClick={onAsk}
            className="shrink-0 min-h-12 px-6 rounded-full border border-[#F2C14E] text-sm font-bold text-[#F2C14E] transition-colors hover:bg-[#F2C14E] hover:text-[#1A120B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F2C14E] cursor-pointer"
            style={AVO}
          >
            {t("Nhờ trợ lý trả lời")}
          </button>
        </div>
      ) : (
        <>
          {text ? <p className="max-w-[68ch] whitespace-pre-line break-words text-base md:text-lg leading-8 text-[#FFF6E8]" style={AVO} lang={vi}>{answerParts(text, sources, t, to)}</p> : null}
          <p role="status" className="text-sm leading-relaxed text-[#E2C89B]" style={AVO}>{status[phase]}</p>
          <Sources sources={sources} title={phase === "none" || phase === "rest" ? t("Các bài gần với câu hỏi") : busy ? t("Các bài đang đọc") : t("Nguồn")} />
        </>
      )}
    </section>
  );
}

export default function AskAssistant({ question, auto = false }: { question: string; auto?: boolean }) {
  const [state, setState] = useState<AssistantState>(IDLE);
  const running = useRef<AbortController | null>(null);

  const ask = useCallback(async () => {
    if (running.current) return;
    const control = new AbortController();
    running.current = control;
    setState({ ...IDLE, phase: "asking" });
    let current: AssistantState = { ...IDLE, phase: "asking" };
    try {
      const response = await fetch("/api/public/tro-ly", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }), signal: control.signal });
      if (response.status === 429) {
        setState({ ...IDLE, phase: "wait" });
        return;
      }
      if (!response.ok || !response.body) throw new Error(String(response.status));
      for await (const event of readEvents(response.body)) {
        current = nextState(current, event);
        setState(current);
      }
      // Luồng đứt giữa chừng mà không có sự kiện kết thúc.
      if (current.phase === "asking") setState({ ...current, phase: "rest" });
      else if (current.phase === "answering") setState({ ...current, phase: "cut" });
    } catch {
      if (!control.signal.aborted) setState(current.text ? { ...current, phase: "cut" } : { ...current, phase: "rest" });
    } finally {
      if (running.current === control) running.current = null;
    }
  }, [question]);

  useEffect(() => {
    // Đi từ nút "Hỏi trợ lý" ở trang chủ: hỏi một lần, rồi bỏ `hoi` khỏi địa chỉ để tải lại trang hay chia sẻ liên kết không hỏi lại.
    // Hẹn sang nhịp sau: React dựng hai lần khi phát triển thì lần đầu bị hủy trước khi kịp gọi.
    let timer = 0;
    if (auto) {
      timer = window.setTimeout(() => {
        const url = new URL(window.location.href);
        url.searchParams.delete("hoi");
        window.history.replaceState(window.history.state, "", url);
        void ask();
      });
    }
    return () => {
      window.clearTimeout(timer);
      running.current?.abort();
      running.current = null;
    };
  }, [auto, ask]);

  return (
    <AssistantPanel
      state={state}
      onAsk={() => {
        // Nút sắp biến mất: đưa tiêu điểm về đầu khối để người dùng bàn phím không bị lạc.
        document.getElementById("tro-ly-tieu-de")?.focus({ preventScroll: true });
        void ask();
      }}
    />
  );
}
