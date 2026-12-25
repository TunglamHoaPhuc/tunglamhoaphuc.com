import { FC } from "react";
import { Search } from "lucide-react";
import { C } from "@/config/theme";
import { SEARCH_PATH } from "@/lib/v3-search";

// Khối tìm kiếm ngay dưới đầu trang (RV-03.2): biểu mẫu GET thường, mở /tim-kiem với từ khóa. Không có mã chạy trong trình duyệt, không
// gọi máy chủ trước khi bấm. Nút "Hỏi trợ lý" chỉ có khi admin bật trợ lý (RV-03.4); câu hỏi được trả lời ở /tim-kiem.
const AVO = { fontFamily: "'UTM Avo', sans-serif" } as const;

const BUTTON = "inline-flex min-h-12 flex-1 md:flex-none items-center justify-center gap-2 rounded-full px-6 text-sm font-bold whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F2C14E]";

export const HomeSearch: FC<{ assistant?: boolean }> = ({ assistant = false }) => (
  <section id="tim-kiem" aria-labelledby="tim-kiem-tieu-de" className="px-4 pt-2 pb-6 md:px-10 md:pt-4 md:pb-4" style={{ background: "#1A120B" }}>
    <form action={SEARCH_PATH} method="get" role="search" aria-labelledby="tim-kiem-tieu-de" className="mx-auto flex max-w-[860px] flex-col gap-4 md:gap-5">
      <h2 id="tim-kiem-tieu-de" className="text-center text-balance text-3xl font-normal leading-tight md:text-5xl" style={{ color: C.accent, fontFamily: "'UTM Niagara', 'UTM_Niagara', serif" }}>
        Quý vị muốn tìm điều gì?
      </h2>
      <div className="flex flex-col gap-3 md:flex-row">
        <input
          type="search"
          name="q"
          maxLength={100}
          aria-label={assistant ? "Từ khóa hoặc câu hỏi" : "Từ khóa"}
          aria-describedby="tim-kiem-goi-y"
          placeholder="Ví dụ: niệm Phật"
          autoComplete="off"
          enterKeyHint="search"
          className="min-h-12 min-w-0 flex-1 rounded-full border border-[#F2C14E]/50 bg-[#25170E] px-5 text-base text-[#e3d2c1] placeholder:text-[#e3d2c1]/60 focus:outline-2 focus:outline-[#F2C14E]"
          style={AVO}
        />
        <div className="flex gap-3">
          <button type="submit" className={`${BUTTON} bg-[#F2C14E] text-[#1A120B] hover:bg-[#FFD978]`} style={AVO}>
            <Search className="h-4 w-4" aria-hidden="true" />
            Tìm
          </button>
          {assistant ? (
            <button type="submit" name="hoi" value="1" className={`${BUTTON} border border-[#F2C14E] text-[#F2C14E] hover:bg-[#F2C14E]/15`} style={AVO}>
              Hỏi trợ lý
            </button>
          ) : null}
        </div>
      </div>
      <p id="tim-kiem-goi-y" className="text-center text-balance text-sm leading-relaxed" style={{ ...AVO, color: C.muted }}>
        {assistant ? "Gõ từ khóa để tìm, hoặc gõ cả câu để hỏi trợ lý. Có dấu hay không dấu đều được." : "Bài viết, Tông Chỉ, tôn tượng và lịch tu học. Gõ có dấu hay không dấu đều được."}
      </p>
    </form>
  </section>
);

export default HomeSearch;
