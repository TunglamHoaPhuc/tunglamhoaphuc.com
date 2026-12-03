import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ACTIONS, isKnownPermission, MODULES, SYSTEM_ROLES } from "../../../src/admin/rbac/catalog";
import { applyMigrations, openDatabase } from "../../../src/db/nodeSqlite";

const role = (id: string) => SYSTEM_ROLES.find((r) => r.id === id)!;

describe("module quyền postGallery", () => {
	it("được khai báo và nhận biết", () => {
		expect(MODULES.postGallery).toBe("Thư viện ảnh bài viết");
		expect(isKnownPermission("postGallery", "view")).toBe(true);
		expect(isKnownPermission("postGallery", "update")).toBe(true);
	});

	it("Super Admin có mọi hành động", () => {
		for (const action of ACTIONS) expect(role("role-super-admin").grants.get(`postGallery.${action}`)).toBe("all");
	});

	it("Admin và Editor có view, update như posts", () => {
		for (const id of ["role-admin", "role-editor"]) {
			expect(role(id).grants.get("postGallery.view")).toBe("all");
			expect(role(id).grants.get("postGallery.update")).toBe("all");
		}
	});

	it("Author có view, update (scope all; chủ bài do dịch vụ kiểm)", () => {
		const author = role("role-author");
		expect(author.grants.get("postGallery.view")).toBe("all");
		expect(author.grants.get("postGallery.update")).toBe("all");
	});
});

describe("migration cấp quyền postGallery", () => {
	const sql = readFileSync("migrations/0008_thu-vien-anh-bai-viet.sql", "utf8");

	it("sao chép view và update của posts sang vai trò đã có, chạy hai lần không lỗi", () => {
		const db = openDatabase();
		applyMigrations(db);
		db.exec("DELETE FROM role_permission WHERE module = 'postGallery'");
		const ins = db.prepare("INSERT INTO role (id, name) VALUES (?, ?)");
		const perm = db.prepare("INSERT INTO role_permission (role_id, module, action, scope) VALUES (?, ?, ?, ?)");
		ins.run("r-own", "own");
		ins.run("r-all", "all");
		ins.run("r-none", "none");
		perm.run("r-own", "posts", "view", "all");
		perm.run("r-own", "posts", "update", "own");
		perm.run("r-own", "posts", "delete", "own");
		perm.run("r-all", "posts", "view", "all");
		perm.run("r-all", "posts", "update", "all");
		db.exec(sql);
		db.exec(sql);
		const rows = db
			.prepare("SELECT role_id, action, scope FROM role_permission WHERE module = 'postGallery' AND role_id LIKE 'r-%' ORDER BY role_id, action")
			.all()
			.map((r) => ({ ...r }));
		expect(rows).toEqual([
			{ role_id: "r-all", action: "update", scope: "all" },
			{ role_id: "r-all", action: "view", scope: "all" },
			{ role_id: "r-own", action: "update", scope: "all" },
			{ role_id: "r-own", action: "view", scope: "all" },
		]);
	});
});
