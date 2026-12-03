// Hai Worker chạy một mã nguồn: tlhp-v3 (www, tên miền gốc) và tlhp-v3-thu (chỉ v3.). Deploy phải nói rõ đích; không đích mặc định.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import test from "node:test";

const config = readFileSync("cloudflare.config.ts", "utf8");

test("cloudflare.config.ts: TLHP_WORKER=thu chỉ gắn v3.; mặc định chỉ www và tên miền gốc, không còn v3.", () => {
	assert.match(config, /name: thu \? "tlhp-v3-thu" : "tlhp-v3"/);
	assert.match(config, /domains: thu \? \["v3\.tunglamhoaphuc\.com"\] : \["www\.tunglamhoaphuc\.com", "tunglamhoaphuc\.com"\]/);
});

test("deploy.mjs từ chối chạy khi chưa đặt TLHP_WORKER là thu hoặc www", () => {
	for (const value of [undefined, "", "tlhp-v3", "live"]) {
		const env = { ...process.env };
		delete env.TLHP_WORKER;
		if (value !== undefined) env.TLHP_WORKER = value;
		const run = spawnSync(process.execPath, ["scripts/deploy.mjs", "--help"], { env, encoding: "utf8" });
		assert.equal(run.status, 1, `TLHP_WORKER=${String(value)} phải bị từ chối`);
		assert.match(run.stderr, /TLHP_WORKER=thu/);
	}
});
