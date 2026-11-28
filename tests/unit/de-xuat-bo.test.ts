import { describe, expect, it } from "vitest";
import { findMarkers, foldTitle, kindOf, type PostInput, proposeSeries, slugify, toJson } from "../../scripts/de-xuat-bo";

const DUOC_SU = "Giảng Giải Kinh Dược Sư: Đức Tin Là Mẹ Sinh Ra Mọi Công Đức Lành – Đại Đức Thích Tâm Hòa";

const audio = (id: string, title: string, date = "2025-05-29"): PostInput => ({ id, title, date, subCategory: "phap-am" });
const article = (id: string, title: string, date = "2021-01-01"): PostInput => ({ id, title, date, subCategory: "bai-viet" });
const video = (id: string, title: string, date = "2021-01-01"): PostInput => ({ id, title, date, subCategory: "video" });

describe("foldTitle", () => {
	it("bỏ dấu, giữ nguyên độ dài và đưa chữ toán học in đậm về chữ thường", () => {
		expect(foldTitle("Đức Tin Là Mẹ")).toBe("duc tin la me");
		const fancy = "𝐃ạ 𝐊𝐡ú𝐜";
		expect(foldTitle(fancy)).toHaveLength(fancy.length);
		expect(foldTitle(fancy).replace(/_/g, "")).toBe("da khuc");
	});
});

describe("findMarkers", () => {
	const labels = (title: string) => findMarkers(foldTitle(title)).map((m) => m.num);
	it("nhận Phần số La Mã và số thường, Kỳ, Tập, Bài, Số, (1/4), (P2), Phần cuối", () => {
		expect(labels("Kinh Dược Sư – Phần IV")).toEqual([4]);
		expect(labels("Phần 2 – Pháp môn Tịnh Độ")).toEqual([2]);
		expect(labels("Phật pháp cứu đời tôi KỲ I")).toEqual([1]);
		expect(labels("Tập 7: Nhân quả")).toEqual([7]);
		expect(labels("Bài 3 - Niệm Phật")).toEqual([3]);
		expect(labels("Lá thư số 10")).toEqual([10]);
		expect(labels("Từ bỏ sự bám chấp (P2)")).toEqual([2]);
		expect(labels("Pháp thoại (1/4)")).toEqual([1]);
		expect(labels("Pháp thoại phần cuối")).toEqual([Number.POSITIVE_INFINITY]);
	});
	it("không nhầm ngày 08/02, 'Bài thơ', 'Tập sống', 'Kỷ hợi', 'lần thứ 36'", () => {
		expect(labels("Kỷ niệm ngày xuất gia 08/02 âm lịch")).toEqual([]);
		expect(labels("Bài thơ của Đại Đức")).toEqual([]);
		expect(labels("Tập sống với nhận thức đúng")).toEqual([]);
		expect(labels("Khóa sinh tháng 3 năm Kỷ hợi")).toEqual([]);
		expect(labels("Lễ tưởng niệm lần thứ 36")).toEqual([]);
	});
});

describe("proposeSeries", () => {
	it("gom Giảng Giải Kinh Dược Sư phần I–IV (cùng ngày 29/05/2025) thành một bộ đúng thứ tự dù đầu vào xáo trộn", () => {
		const posts = [
			audio("post-26385", `${DUOC_SU} – Phần III`),
			audio("post-26394", `${DUOC_SU} – Phần IV`),
			audio("post-26369", `${DUOC_SU} – Phần I`),
			audio("post-26377", `${DUOC_SU} – Phần II`),
		];
		const { series, loners } = proposeSeries(posts);
		expect(loners).toEqual([]);
		expect(series).toHaveLength(1);
		const [bo] = series;
		expect(bo.parts).toEqual([
			{ postId: "post-26369", position: 1 },
			{ postId: "post-26377", position: 2 },
			{ postId: "post-26385", position: 3 },
			{ postId: "post-26394", position: 4 },
		]);
		expect(bo.kind).toBe("audio");
		expect(bo.confidence).toBe("high");
		expect(bo.section).toBe("tri-tue-phat-phap");
		expect(bo.title).toContain("Giảng Giải Kinh Dược Sư");
		expect(bo.title).not.toMatch(/Phần/);
		expect(bo.slug).toMatch(/^giang-giai-kinh-duoc-su/);
	});

	it("xếp theo số phần chứ không theo thứ tự đăng khi ngày ngược", () => {
		const { series } = proposeSeries([audio("b", "Pháp môn A – Phần 2", "2024-01-01"), audio("a", "Pháp môn A – Phần 1", "2024-01-05")]);
		expect(series[0].parts.map((p) => p.postId)).toEqual(["a", "b"]);
	});

	it("hai bài giống tên nhưng khác loại không gom", () => {
		const { series, loners } = proposeSeries([audio("p1", "Pháp môn B – Phần 1"), video("p2", "Pháp môn B – Phần 2", "2025-05-29")]);
		expect(series).toEqual([]);
		expect(loners.map((l) => l.id).sort()).toEqual(["p1", "p2"]);

		const same = proposeSeries([audio("x1", "Lời Thầy", "2020-04-01"), article("x2", "Lời Thầy", "2020-04-02")]);
		expect(same.series).toEqual([]);
	});

	it("bài lẻ không bị gom nhầm, kể cả bài có dấu hiệu phần nhưng thiếu phần còn lại", () => {
		const posts = [
			article("l1", "Cảm tác đêm Di Đà"),
			article("l2", "Khuyến tu"),
			article("l3", "Tập sống với nhận thức đúng"),
			article("l4", "Bài thơ của Đại Đức Thích Tâm Hòa"),
			article("l5", "Ý nghĩa cây nêu ngày Tết", "2024-02-07"),
			article("l6", "Ý nghĩa của xin chữ đầu năm", "2024-02-13"),
			video("l7", "Phật pháp cứu đời tôi KỲ I"),
			audio("l8", "Phần 1: Không phải mê tín như nhiều người nghĩ"),
		];
		const { series, loners } = proposeSeries(posts);
		expect(series).toEqual([]);
		expect(loners).toHaveLength(posts.length);
		expect(loners.find((l) => l.id === "l7")?.note).toContain("dấu hiệu nhiều phần");
	});

	it("số phần trùng nhau với tiêu đề khác nhau xuống mức thấp; trùng cùng tiêu đề (đăng lặp) ở mức trung bình", () => {
		const diff = proposeSeries([article("a", "Phần 2: Ý nghĩa lễ phóng liên đăng và chẩn tế bạt độ chư hương linh"), article("b", "Phần 2: Ý nghĩa chẩn tế bạt độ chư hương linh")]);
		expect(diff.series[0].confidence).toBe("low");
		const dup = proposeSeries([
			audio("a", "Phần 1 – Những điều quan trọng về pháp môn Tịnh Độ", "2023-12-26"),
			audio("b", "Phần 2 – Những điều quan trọng về pháp môn Tịnh Độ", "2023-12-27"),
			audio("c", "Phần 3 – Những điều quan trọng về pháp môn Tịnh Độ", "2023-12-29"),
			audio("d", "Phần 3 – Những điều quan trọng về pháp môn Tịnh Độ", "2024-01-07"),
		]);
		expect(dup.series).toHaveLength(1);
		expect(dup.series[0].confidence).toBe("medium");
		expect(dup.series[0].parts.map((p) => p.postId)).toEqual(["a", "b", "c", "d"]);
	});

	it("thân tiêu đề chứa nhau thì vẫn gom (Phần 1 có thêm tên người giảng, Phần 4 có câu dẫn)", () => {
		const { series } = proposeSeries([
			audio("a", "PHẦN 1 – NHỮNG ĐIỀU QUAN TRỌNG VỀ PHÁP MÔN TỊNH ĐỘ – ĐẠI ĐỨC THÍCH TÂM HÒA CHỦ GIẢNG", "2023-12-26"),
			audio("b", "Phần 2 – Những Điều Quan Trọng Về Pháp Môn Tịnh Độ", "2023-12-27"),
			audio("d", "Phần 4: Dành cho hành giả tu tập (Những Điều Quan Trọng Về Pháp Môn Tịnh Độ)", "2024-01-17"),
		]);
		expect(series).toHaveLength(1);
		expect(series[0].parts.map((p) => p.postId)).toEqual(["a", "b", "d"]);
		expect(series[0].confidence).not.toBe("high");
	});

	it("tiêu đề lặp liên tiếp ngày gần nhau là mức trung bình; cách nhau cả năm là mức thấp", () => {
		const near = proposeSeries([article("a", "Lời Thầy….", "2020-04-03"), article("b", "“Lời Thầy….”", "2020-04-06"), article("c", "Lời Thầy ….Tình người Việt !", "2020-04-15")]);
		expect(near.series).toHaveLength(1);
		expect(near.series[0].confidence).toBe("medium");
		expect(near.series[0].parts.map((p) => p.postId)).toEqual(["a", "b", "c"]);
		const far = proposeSeries([article("a", "Gửi về quê nhà", "2021-05-31"), article("b", "GỬI VỀ QUÊ NHÀ…", "2022-06-01")]);
		expect(far.series[0].confidence).toBe("low");
	});

	it("cùng đoạn đầu trước dấu ngắt (Kinh Pháp Cú – Phẩm …) gom ở mức trung bình", () => {
		const { series } = proposeSeries([article("a", "Kinh Pháp Cú – Phẩm Không Phóng Dật", "2021-06-20"), article("b", "Kinh Pháp Cú – Phẩm Song Yếu", "2021-06-20")]);
		expect(series).toHaveLength(1);
		expect(series[0].title).toBe("Kinh Pháp Cú");
		expect(series[0].confidence).toBe("medium");
	});

	it("ngày trùng nhau một mình không đủ để gom", () => {
		const { series, loners } = proposeSeries(Array.from({ length: 6 }, (_v, i) => article(`d${i}`, `Bài thơ khác nhau số ${["một", "hai", "ba", "bốn", "năm", "sáu"][i]}`, "2021-08-28")));
		expect(series).toEqual([]);
		expect(loners[0].note).toContain("cùng ngày");
	});

	it("slug duy nhất và JSON đúng dạng hợp đồng", () => {
		const { series } = proposeSeries([article("a", "Kinh A – Phần 1"), article("b", "Kinh A – Phần 2"), video("c", "Kinh A – Phần 1"), video("d", "Kinh A – Phần 2")]);
		expect(series).toHaveLength(2);
		expect(new Set(series.map((s) => s.slug)).size).toBe(2);
		const json = toJson(series);
		expect(Object.keys(json[0]).sort()).toEqual(["confidence", "kind", "parts", "section", "slug", "title"]);
		expect(json[0].parts[0]).toEqual({ postId: expect.any(String), position: 1 });
	});
});

describe("kindOf và slugify", () => {
	it("loại theo chuyên mục như mediaTypeOf", () => {
		expect(kindOf({ subCategory: "phap-am" })).toBe("audio");
		expect(kindOf({ subCategory: "video" })).toBe("video");
		expect(kindOf({ subCategory: "an-pham-sach" })).toBe("book");
		expect(kindOf({ subCategory: "bai-viet", hasSourceBook: true })).toBe("book");
		expect(kindOf({ subCategory: "bai-viet" })).toBe("article");
	});
	it("slug bỏ dấu, cắt ở ranh giới từ", () => {
		expect(slugify("Kinh Pháp Cú")).toBe("kinh-phap-cu");
		expect(slugify(DUOC_SU).length).toBeLessThanOrEqual(70);
		expect(slugify(DUOC_SU)).not.toMatch(/-$/);
	});
});
