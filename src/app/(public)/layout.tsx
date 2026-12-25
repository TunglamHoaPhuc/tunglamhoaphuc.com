"use client";

import { usePathname } from "next/navigation";
import Header from "@/components/public/layout/Header";
import ContactSection from "@/features/home/components/ContactSection";

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  // Trang quét mã QR tra cứu bài vị dùng giao diện tối giản độc lập, không kẹp Header/Footer dài
  // Học Tiếng Tạng là ứng dụng phủ kín màn hình: Header/Footer nằm khuất phía sau mà bàn phím vẫn đi vào được
  const isStandaloneLookup = pathname?.startsWith("/tra-cuu-bai-vi") || pathname === "/tri-tue-phat-phap/hoc-tieng-tang";

  if (isStandaloneLookup) {
    return <main className="min-h-svh">{children}</main>;
  }

  return (
    <div className="min-h-svh flex flex-col">
      {/* scrolled={true}: header luôn có nền, dễ đọc trên trang con */}
      <Header scrolled={true} />

      <main className="flex-1">{children}</main>

      <ContactSection />
    </div>
  );
}
