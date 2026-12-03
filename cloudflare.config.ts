import { bindings, defineConfig, defineWorker } from "cf/config";
import { createWorkersCacheConfig } from "@vinext/cloudflare/cache/config";

// v3.tunglamhoaphuc.com: the V3 design as a read-only front of the www site's data.
// It reads the same D1 database (DB) and the same picture store (MEDIA) as the Worker tlhp-web,
// so whatever is edited in www's admin (/quan-tri) shows here too. Nothing here writes to them.
const cache = await createWorkersCacheConfig();

// Two Workers run this one app (from 28/11/2026): `tlhp-v3` serves www and the bare domain; `tlhp-v3-thu` serves v3. alone, to try a change
// before it goes to www. `scripts/deploy.mjs` makes TLHP_WORKER explicit ("thu" or "www") so a deploy never reaches www by accident.
// The test Worker reads and shows the same D1 and R2 (read only); it is noindex by its host (next.config.ts).
const thu = process.env.TLHP_WORKER === "thu";

export default defineConfig({
  accountId: "b91a395bd9b7ab86ef4cba41d1d828ae",
  worker: defineWorker({
    name: thu ? "tlhp-v3-thu" : "tlhp-v3",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-11-02",
    compatibilityFlags: ["nodejs_compat"],
    domains: thu ? ["v3.tunglamhoaphuc.com"] : ["www.tunglamhoaphuc.com", "tunglamhoaphuc.com"],
    workersDev: false,
    observability: { enabled: true },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      // Ảnh, phông và bộ nhận diện của site đi thẳng từ kho tệp tĩnh, với luật Cache-Control ở public/_headers, không tốn CPU Worker
      // (tiêu đề của next.config.ts không áp cho chúng). Đường dẫn không có tệp vẫn rơi về Worker (vd /images/[...path] chuyển sang B2).
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*", "!/images/*", "!/brand/*", "!/tibetan-study/*", "!/fonts/*", "!/*.TTF"],
    },
    ...cache,
    env: {
      ASSETS: bindings.assets(),
      // Same bucket and database as tlhp-web (www); read only.
      MEDIA: bindings.r2({ name: "tlhp-media" }),
      DB: bindings.d1({ id: "dfee6bc6-9acf-4fcf-b25c-3ca1535c689a", name: "tlhp-db" }),
      AI: bindings.ai(),
      // Key that checks the "Xem thử bản nháp" code of the Trí Tuệ Phật Pháp page (same value as the admin Worker tlhp-web signs with).
      // A secret set by the owner, never in the repo; without it every code is refused and the page shows what is published.
      PREVIEW_SECRET: bindings.secret(),
      // snapshot locally (data/snapshot, not in git), d1 when deployed (scripts/deploy.mjs).
      CONTENT_SOURCE: bindings.text(process.env.TLHP_CONTENT_SOURCE ?? "snapshot"),
      ...cache.env,
    },
    exports: { ...cache.exports },
  }),
});
