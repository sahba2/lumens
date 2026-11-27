import Link from "next/link";
import { redirect } from "next/navigation";

import AdminObjectsManager from "@/components/admin/AdminObjectsManager";
import { IconClose, IconCube, IconUpload } from "@/components/Icons";
import {
  ADMIN_ACCESS_HINT,
  getAdminAccess,
  isAdminAllowlistConfigured,
} from "@/lib/admin-auth";
import { getObjectStorageStatus } from "@/lib/object-storage";
import { listStoredObjects } from "@/lib/objects-store";

/**
 * LUMENS - admin object management screen (server component)
 * ----------------------------------------------------------
 * Shared by `/admin` and `/admin/objects`. It performs the real
 * server-side authorisation (NextAuth session + `LUMENS_ADMIN_EMAILS`
 * allowlist), loads the persisted catalogue and hands both to the existing
 * client manager, which talks to the already implemented admin APIs.
 */
export default async function AdminObjectsScreen() {
  const access = await getAdminAccess();

  if (access.status === "guest") {
    redirect("/auth/login");
  }

  if (access.status === "forbidden") {
    return (
      <section className="container-x py-16">
        <div className="glass-card mx-auto max-w-2xl p-8 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-rose-400/30 bg-rose-400/10 text-rose-300">
            <IconClose className="h-6 w-6" />
          </span>
          <h1 className="mt-5 font-display text-xl font-black text-white">
            دسترسی به پنل مدیریت مجاز نیست
          </h1>
          <p className="mt-3 text-xs leading-6 text-zinc-400">
            {access.email
              ? `حساب ${access.email} در فهرست مدیران این سایت نیست.`
              : "این حساب ایمیل ثبت‌شده ندارد و نمی‌تواند مدیر باشد."}
          </p>

          {!isAdminAllowlistConfigured() ? (
            <div className="mt-5 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 text-right text-[11px] leading-6 text-amber-200">
              <p className="font-bold text-amber-100">تنظیم لازم برای فعال‌سازی مدیر:</p>
              <p className="mt-1">{ADMIN_ACCESS_HINT}</p>
            </div>
          ) : null}

          <Link href="/dashboard" className="btn-ghost mt-6 inline-flex">
            بازگشت به داشبورد
          </Link>
        </div>
      </section>
    );
  }

  const [storedObjects, storage] = await Promise.all([
    listStoredObjects(),
    Promise.resolve(getObjectStorageStatus()),
  ]);

  return (
    <section className="relative overflow-hidden border-b border-white/10">
      <div className="pointer-events-none absolute inset-0 grid-layer opacity-30" />
      <div className="orb -right-24 -top-24 h-80 w-80 bg-gold/15" />
      <div className="orb -left-24 top-40 h-72 w-72 bg-indigo-500/10" />

      <div className="container-x relative py-14 lg:py-16">
        <nav className="mb-6 flex items-center gap-2 text-[11px] text-zinc-500">
          <Link href="/" className="transition-colors hover:text-gold-light">
            خانه
          </Link>
          <span className="text-zinc-700">/</span>
          <Link href="/dashboard" className="transition-colors hover:text-gold-light">
            داشبورد
          </Link>
          <span className="text-zinc-700">/</span>
          <span className="text-zinc-400">مدیریت آبجکت‌ها</span>
        </nav>

        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <span className="eyebrow">
              <IconUpload className="h-3.5 w-3.5" />
              پنل مدیریت LUMENS
            </span>
            <h1 className="mt-4 font-display text-2xl font-black text-white sm:text-3xl">
              مدیریت آبجکت‌های سه‌بعدی
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-7 text-zinc-400">
              فایل اصلی مدل و تصویر پیش‌نمایش را از کامپیوتر خود انتخاب کنید. پس از آپلود،
              آبجکت بلافاصله در فهرست عمومی سایت نمایش داده می‌شود و دکمهٔ دانلود همان فایل
              اصلی را برمی‌گرداند. افزودن، ویرایش و حذف فقط برای مدیر مجاز است.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="chip border-gold/25 text-gold-light">
              <IconCube className="h-3.5 w-3.5" />
              {access.via === "allowlist" ? "مدیر تأییدشده" : "نقش کارکنان Supabase"}
            </span>
            <Link href="/objects" className="btn-ghost">
              فهرست آبجکت‌ها
            </Link>
          </div>
        </div>

        <div className="mt-8">
          <AdminObjectsManager initialObjects={storedObjects} storage={storage} />
        </div>
      </div>
    </section>
  );
}