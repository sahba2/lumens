/**
 * LUMENS - POST /api/admin/objects/upload
 * ---------------------------------------
 * Admin-only multipart upload used when files live on a persistent disk
 * (`LUMENS_OBJECTS_DIR`) or in development (`.data/objects`). In Supabase mode
 * the browser PUTs straight to the signed URL and never calls this endpoint.
 *
 * The target path is fixed by the HMAC-signed ticket issued by
 * `/api/admin/objects/upload-ticket`, so the browser cannot choose arbitrary
 * names or overwrite other objects.
 */

import { NextResponse } from "next/server";

import { ADMIN_ACCESS_HINT, getAdminAccess } from "@/lib/admin-auth";
import {
  extensionOf,
  validateModelFile,
  validatePreviewFile,
} from "@/lib/object-files";
import {
  getLocalPublicUrl,
  getMaxModelBytes,
  getObjectStorageMode,
  saveLocalUpload,
  verifyLocalUploadTicket,
} from "@/lib/object-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const access = await getAdminAccess();

  if (access.status === "guest") {
    return NextResponse.json(
      { error: "برای آپلود باید با حساب مدیر وارد شوید." },
      { status: 401 },
    );
  }

  if (access.status === "forbidden") {
    return NextResponse.json({ error: ADMIN_ACCESS_HINT }, { status: 403 });
  }

  const mode = getObjectStorageMode();

  if (mode === "unconfigured") {
    return NextResponse.json(
      {
        error:
          "فضای ذخیره‌سازی تنظیم نشده است؛ آپلود روی این هاست امکان‌پذیر نیست.",
        code: "storage-not-configured",
      },
      { status: 503 },
    );
  }

  if (mode === "supabase") {
    return NextResponse.json(
      { error: "در حالت Supabase، فایل باید مستقیماً به فضای ابری آپلود شود." },
      { status: 400 },
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "بدنهٔ درخواست باید از نوع multipart/form-data باشد." },
      { status: 400 },
    );
  }

  const ticketValue = form.get("ticket");
  if (typeof ticketValue !== "string") {
    return NextResponse.json({ error: "مجوز آپلود ارسال نشده است." }, { status: 400 });
  }

  const ticket = verifyLocalUploadTicket(ticketValue);
  if (!ticket) {
    return NextResponse.json(
      { error: "مجوز آپلود معتبر نیست یا منقضی شده است؛ صفحه را دوباره بارگذاری کنید." },
      { status: 400 },
    );
  }

  const value = form.get("file");
  if (!value || typeof value !== "object" || typeof (value as Blob).arrayBuffer !== "function") {
    return NextResponse.json({ error: "فایلی برای آپلود ارسال نشده است." }, { status: 400 });
  }

  const file = value as File;
  const maxModelBytes = getMaxModelBytes();
  const validation =
    ticket.kind === "model"
      ? validateModelFile(file, maxModelBytes)
      : validatePreviewFile(file);

  if (!validation.ok) {
    return NextResponse.json({ error: validation.message }, { status: 400 });
  }

  // The ticket was minted for one exact extension; never accept another.
  if (extensionOf(ticket.key) !== validation.extension) {
    return NextResponse.json(
      { error: "پسوند فایل با مجوز آپلود هم‌خوانی ندارد." },
      { status: 400 },
    );
  }

  try {
    const bytes = await file.arrayBuffer();
    const limit = ticket.kind === "model" ? maxModelBytes : 5 * 1024 * 1024;

    if (bytes.byteLength > limit) {
      return NextResponse.json(
        { error: "حجم واقعی فایل از حد مجاز بیشتر است." },
        { status: 413 },
      );
    }

    const written = await saveLocalUpload(ticket.kind, ticket.key, bytes);

    return NextResponse.json({
      key: ticket.key,
      kind: ticket.kind,
      size: written,
      publicUrl: ticket.kind === "preview" ? getLocalPublicUrl(ticket.key) : null,
    });
  } catch (error) {
    console.error("[api/admin/objects/upload] failed", error);
    return NextResponse.json(
      { error: "ذخیرهٔ فایل روی دیسک سرور ناموفق بود." },
      { status: 500 },
    );
  }
}