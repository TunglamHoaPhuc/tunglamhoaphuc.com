// npm run deploy: build and deploy the Worker tlhp-v3 reading www's D1 (see cloudflare.config.ts).
import { spawnSync } from "node:child_process";

// Which Worker: "thu" = tlhp-v3-thu on v3. (to try a change), "www" = tlhp-v3 on www and the bare domain (the live site). No default:
// a deploy must say where it goes (CLAUDE.md of the admin repo: "Thử trên v3. trước, duyệt rồi mới lên www").
const target = process.env.TLHP_WORKER;
if (target !== "thu" && target !== "www") {
	console.error('Đặt TLHP_WORKER=thu (bản thử trên v3.) hoặc TLHP_WORKER=www (trang thật) trước khi deploy.');
	process.exit(1);
}
console.log(`Đích của bản deploy: ${target === "thu" ? "tlhp-v3-thu (v3.)" : "tlhp-v3 (www)"}`);
const source = process.env.TLHP_CONTENT_SOURCE ?? "d1";
console.log(`Nguồn nội dung của bản deploy: ${source}`);
const result = spawnSync("npx", ["vinext-cloudflare", "deploy", ...process.argv.slice(2)], {
	stdio: "inherit",
	shell: true,
	env: { ...process.env, TLHP_CONTENT_SOURCE: source },
});
process.exit(result.status ?? 1);
