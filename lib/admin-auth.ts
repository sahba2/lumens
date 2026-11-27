/**
 * LUMENS - staff (admin) authorisation
 * ------------------------------------
 * The live login flow is NextAuth credentials + the JSON user store
 * (`lib/auth-options.ts`), whose roles are only `student` / `instructor`.
 * There is no admin role in that store, so admin access is granted by a
 * server-only allowlist of signed-in e-mail addresses:
 *
 *   LUMENS_ADMIN_EMAILS="admin@example.com,editor@example.com"
 *
 * This is real authorisation (valid NextAuth session + server-side allowlist),
 * never a hard-coded password and never a client-side check. When the variable
 * is missing nobody is an admin and the UI explains the required configuration.
 *
 * When Supabase auth is configured (its `profiles.role` supports
 * `editor` / `admin`), an authenticated Supabase staff session is accepted as
 * well through the existing `isCurrentUserStaff()` helper.
 */

import "server-only";

import { getServerSession } from "next-auth";

import { authOptions } from "./auth-options";
import { isCurrentUserStaff } from "./auth-server";

export const ADMIN_EMAILS_ENV = "LUMENS_ADMIN_EMAILS";

export const ADMIN_ACCESS_HINT =
  "برای فعال‌سازی آپلود، متغیر محیطی LUMENS_ADMIN_EMAILS را با ایمیل حساب مدیر تنظیم کنید (همان ایمیلی که با آن در سایت وارد می‌شوید) و سرور را دوباره راه‌اندازی کنید. مثال: LUMENS_ADMIN_EMAILS=\"admin@example.com\"";

export type AdminAccess =
  | { status: "guest" }
  | { status: "forbidden"; email: string | null }
  | {
      status: "ready";
      email: string;
      name: string;
      via: "allowlist" | "supabase-role";
    };

/** E-mails allowed to manage content (trimmed, lower-cased, de-duplicated). */
export function getAdminEmails(): string[] {
  const raw = process.env[ADMIN_EMAILS_ENV] ?? "";
  const emails = raw
    .split(/[,;\s]+/)
    .map((value) => value.trim().toLowerCase())
    .filter((value) => value.includes("@"));

  return Array.from(new Set(emails));
}

/** True when the deployment configured at least one admin e-mail. */
export function isAdminAllowlistConfigured(): boolean {
  return getAdminEmails().length > 0;
}

/** Reads the current access level from the request's real session cookies. */
export async function getAdminAccess(): Promise<AdminAccess> {
  const session = await getServerSession(authOptions);

  if (!session?.user) {
    return { status: "guest" };
  }

  const email = session.user.email?.trim().toLowerCase() ?? null;

  if (email && getAdminEmails().includes(email)) {
    return {
      status: "ready",
      email,
      name: session.user.name ?? "",
      via: "allowlist",
    };
  }

  // Supabase sessions (when configured) already carry a staff role.
  try {
    if (await isCurrentUserStaff()) {
      return {
        status: "ready",
        email: email ?? "",
        name: session.user.name ?? "",
        via: "supabase-role",
      };
    }
  } catch {
    // Supabase not configured / unreachable: fall through to "forbidden".
  }

  return { status: "forbidden", email };
}