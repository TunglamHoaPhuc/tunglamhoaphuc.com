// RV-11.3: nhóm liên kết Quỳnh Nhai Cam Lộ Tự ở chân trang, đọc từ `site.quynh-nhai`; chưa nhập thì không hiện gì.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Footer } from "@/components/public/layout/Footer";
import { SiteChromeProvider, type ChromeState } from "@/components/public/SiteChrome";
import { buildChrome } from "@/lib/v3-chrome";
import { quynhNhaiFromSetting } from "@/lib/v3-menu";

const frame = (settings: Record<string, unknown>, failed = false) => buildChrome({ areas: [], failed, nodes: null, settings });
const html = (value: ChromeState) => renderToStaticMarkup(createElement(SiteChromeProvider, { value } as ComponentProps<typeof SiteChromeProvider>, createElement(Footer)));
const FACEBOOK = "https://facebook.example.test/quynh-nhai";

test("RV-11.3: chỉ nhận địa chỉ https đầy đủ; thiếu hay sai thì bỏ, không lỗi", () => {
	assert.deepEqual(quynhNhaiFromSetting({ facebook: FACEBOOK, website: "https://qn.example.test" }).map((l) => [l.network, l.url]), [["facebook", FACEBOOK], ["website", "https://qn.example.test"]]);
	for (const bad of [undefined, null, "x", 5, [], {}, { facebook: "", website: "" }, { facebook: "http://x.test", website: "javascript:alert(1)" }, { facebook: 7, website: ["https://x.test"] }]) {
		assert.deepEqual(quynhNhaiFromSetting(bad), [], JSON.stringify(bad));
	}
});

test("RV-11.3: chưa nhập, nhập sai hay không đọc được D1 thì chân trang không nhắc tới Quỳnh Nhai", () => {
	for (const state of [frame({}), frame({ "site.quynh-nhai": { facebook: "", website: "" } }), frame({ "site.quynh-nhai": "rác" }), frame({}, true)]) assert.doesNotMatch(html(state), /Quỳnh Nhai/);
});

test("RV-11.3: nhập rồi thì có nhóm riêng, tách khỏi hàng mạng xã hội của chùa", () => {
	const out = html(frame({ "site.info": { name: "Tùng Lâm Hòa Phúc", social: [{ label: "Facebook", url: "https://facebook.com/a" }] }, "site.quynh-nhai": { facebook: FACEBOOK, website: "" } }));
	assert.ok(out.indexOf("Theo dõi Tùng Lâm Hòa Phúc") < out.indexOf('id="footer-quynh-nhai"'));
	const group = out.match(/<ul aria-labelledby="footer-quynh-nhai".*?<\/ul>/)?.[0] ?? "";
	assert.equal(group.match(/<li/g)?.length, 1);
	assert.match(group, /href="https:\/\/facebook\.example\.test\/quynh-nhai" target="_blank" rel="noopener noreferrer" aria-label="Facebook Quỳnh Nhai Cam Lộ Tự \(mở trong tab mới\)"/);
	assert.match(group, /w-11 h-11/);
});
