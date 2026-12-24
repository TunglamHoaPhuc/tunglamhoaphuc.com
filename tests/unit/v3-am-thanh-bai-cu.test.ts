// Bài cũ có dòng địa chỉ tệp âm thanh của WordPress (24/12/2026): trang hiện trình phát lấy tệp từ B2, không in địa chỉ đã hỏng.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { InfographicArticleRenderer } from "@/components/tong-chi-tu-hoc/chi-tiet/InfographicArticleRenderer";
import { legacyAudioSrc } from "@/lib/tlhp-content/legacyAudio";

const FILE = "2024/01/BUOI-CHIEU-NGAY-2-KH.m4a";
const OLD = `https://tunglamhoaphuc.com/wp-content/uploads/${FILE}`;
const ADMIN = `https://admin.tunglamhoaphuc.com/wp-content/uploads/${FILE}`;
const B2 = `https://s2-cnv03.s3.us-east-005.backblazeb2.com/tunglamhoaphuc-com/wp-content/uploads/${FILE}`;
const page = (rawContent: string) => renderToStaticMarkup(createElement(InfographicArticleRenderer, { rawContent, title: "Bài mẫu" }));

test("chỉ dòng gồm đúng địa chỉ tệp cũ mới thành trình phát", () => {
	assert.equal(legacyAudioSrc(OLD), B2);
	assert.equal(legacyAudioSrc(` [${OLD}](${ADMIN}) `), B2);
	for (const other of [`Nghe ${OLD}`, `[Nghe tại đây](${ADMIN})`, OLD.replace(".m4a", ".jpg"), `https://vi-du.vn/wp-content/uploads/${FILE}`, `${OLD}?x="><script>`, ""]) {
		assert.equal(legacyAudioSrc(other), null, other);
	}
});

test("trang bài: có trình phát, hết dòng địa chỉ, chữ và thứ tự giữ nguyên", () => {
	const html = page(`<h3>TIÊU ĐỀ MẪU</h3>\n<p><a href="${ADMIN}">${OLD}</a></p>\n<p>Đoạn văn đầu tiên của bài.</p>`);
	assert.equal(html.match(/<audio /g)?.length, 1);
	assert.ok(html.includes(`src="${B2}"`) && html.includes('preload="none"'));
	assert.ok(!html.includes("admin.tunglamhoaphuc.com") && !html.includes(`>${OLD}`));
	assert.ok(html.indexOf("<audio") < html.indexOf("Đoạn văn đầu tiên của bài."));
});

test("bài không có âm thanh và liên kết có chữ riêng không đổi", () => {
	assert.ok(!page("<p>Đoạn văn thường.</p>").includes("<audio"));
	const named = page(`<p><a href="${ADMIN}">Nghe tại đây</a></p>`);
	assert.ok(!named.includes("<audio") && named.includes("Nghe tại đây"));
});
