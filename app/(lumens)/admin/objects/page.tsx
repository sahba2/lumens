import type { Metadata } from "next";

import AdminObjectsScreen from "@/components/admin/AdminObjectsScreen";

export const metadata: Metadata = {
  title: "مدیریت آبجکت‌های سه‌بعدی",
  description: "پنل مدیر LUMENS برای بارگذاری فایل اصلی و تصویر پیش‌نمایش آبجکت‌های سه‌بعدی.",
  robots: { index: false, follow: false },
};

// Reads the session cookie and the catalogue on every request.
export const dynamic = "force-dynamic";

/** Kept for existing links: /admin/objects shows the same admin screen. */
export default function AdminObjectsPage() {
  return <AdminObjectsScreen />;
}