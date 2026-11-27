import type { Metadata } from "next";

import AdminObjectsScreen from "@/components/admin/AdminObjectsScreen";

export const metadata: Metadata = {
  title: "پنل مدیریت",
  description: "پنل مدیریت LUMENS؛ فهرست، افزودن، ویرایش و حذف آبجکت‌های سه‌بعدی.",
  robots: { index: false, follow: false },
};

// The screen reads the NextAuth session + persisted catalogue per request.
export const dynamic = "force-dynamic";

/** Canonical admin entry point: /admin */
export default function AdminHomePage() {
  return <AdminObjectsScreen />;
}