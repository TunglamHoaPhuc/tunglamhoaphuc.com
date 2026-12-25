import type { Metadata } from "next";
import { RegistrationsManager } from "@/components/admin/registrations/RegistrationsManager";

export const metadata: Metadata = { title: "Đăng ký khóa tu" };

export default function RegistrationsPage() {
	return <RegistrationsManager />;
}
