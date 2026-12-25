"use client";

// CK-01.2: "Đăng ký khóa tu": the list and, for whoever may, the settings (how long the data is kept, the reminder mail).
import { useState } from "react";
import { useAdmin } from "../AdminProvider";
import { NoRight } from "../ops/common";
import { Button, PageHeader } from "../ui";
import { LeaveNotice, useLeaveGuard } from "../useLeaveGuard";
import { ConfigForm } from "./ConfigForm";
import { RegistrationList } from "./RegistrationList";

export function RegistrationsManager() {
	const { can } = useAdmin();
	const [view, setView] = useState<"danh-sach" | "cau-hinh">("danh-sach");
	const [dirty, setDirty] = useState(false);
	const guard = useLeaveGuard(dirty);
	if (!can("registrations", "view")) return <NoRight />;
	return (
		<>
			<PageHeader title="Đăng ký khóa tu">
				<Button variant={view === "danh-sach" ? "primary" : "secondary"} aria-pressed={view === "danh-sach"} onClick={() => guard.ask(() => setView("danh-sach"), true)}>
					Danh sách
				</Button>
				<Button variant={view === "cau-hinh" ? "primary" : "secondary"} aria-pressed={view === "cau-hinh"} onClick={() => setView("cau-hinh")}>
					Thời hạn lưu và thư nhắc
				</Button>
			</PageHeader>
			<LeaveNotice guard={guard} />
			{view === "danh-sach" ? <RegistrationList /> : <ConfigForm onDirty={setDirty} />}
		</>
	);
}
