/**
 * LUMENS - POST /api/admin/objects
 * --------------------------------
 * Admin-only. Registers a published catalogue row **after** the original file
 * (and optional preview) really exist in the configured storage. The row is
 * written to `public.objects` when Supabase is configured, otherwise to the
 * local `objects.json` store — never to a temporary in-memory list.
 */

import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { ADMIN_ACCESS_HINT, getAdminAccess } from "@/lib/admin-auth";
import {
  OBJECT_KEY_PATTERN,
  PREVIEW_KEY_PATTERN,
  extensionOf,
  toPersianNumber,
} from "@/lib/object-files";
import {
  parseObjectMetadata,
  readString,
  safeDisplayFileName,
} from "@/lib/object-metadata";
import {
  getLocalPublicUrl,
  getMaxModelBytes,
  getObjectStorageMode,
  getSupabasePublicUrl,
  isValidObjectKey,
  localUploadExists,
  supabaseObjectExists,
} from "@/lib/object-storage";
import { createObjectRecord } from "@/lib/objects-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface CreateBody {
  title?: unknown;
  description?: unknown;
  category?: unknown;
  software?: unknown;
  tags?: unknown;
  format?: unknown;
  price?: unknown;
  isFree?: unknown;
  modelKey?: unknown;
  modelSize?: unknown;
  modelName?: unknown;
  thumbnailKey?: unknown;
}

export async function POST(request: Request) {
  const access = await getAdminAccess();

  if (access.status === "guest") {
    return NextResponse.json(
      { error: "برای افزودن آبجکت باید با حساب مدیر وارد شوید." },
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
          "ذخیره‌سازی پایدار تنظیم نشده است، بنابراین ثبت آبجکت انجام نمی‌شود. LUMENS_OBJECTS_DIR یا متغیرهای Supabase را تنظیم کنید.",
        code: "storage-not-configured",
      },
      { status: 503 },
    );
  }

  let body: CreateBody;
  try {
    body = (await request.json()) as CreateBody;
  } catch {
    return NextResponse.json({ error: "بدنهٔ درخواست معتبر نیست." }, { status: 400 });
  }

  const metadata = parseObjectMetadata(body as Record<string, unknown>);
  if (!metadata.ok) {
    return NextResponse.json({ error: metadata.message }, { status: 400 });
  }

  const { title, description, category, software, tags, price } = metadata.value;

  const modelKey = readString(body.modelKey, 200);
  if (!OBJECT_KEY_PATTERN.test(modelKey) || !isValidObjectKey(modelKey, "model")) {
    return NextResponse.json({ error: "مسیر فایل مدل معتبر نیست." }, { status: 400 });
  }

  const maxModelBytes = getMaxModelBytes();
  const modelSize = Number(body.modelSize);
  if (!Number.isFinite(modelSize) || modelSize <= 0 || modelSize > maxModelBytes) {
    return NextResponse.json(
      {
        error: `حجم فایل مدل باید بین ۱ بایت و ${toPersianNumber(
          Math.round(maxModelBytes / (1024 * 1024)),
        )} مگابایت باشد.`,
      },
      { status: 400 },
    );
  }

  const thumbnailKey = readString(body.thumbnailKey, 200) || null;
  if (thumbnailKey && !PREVIEW_KEY_PATTERN.test(thumbnailKey)) {
    return NextResponse.json({ error: "مسیر تصویر پیش‌نمایش معتبر نیست." }, { status: 400 });
  }

  // The files must already exist; a catalogue row never precedes the bytes.
  try {
    const modelExists =
      mode === "supabase"
        ? await supabaseObjectExists(modelKey)
        : await localUploadExists(modelKey);

    if (!modelExists) {
      return NextResponse.json(
        { error: "فایل مدل در فضای ذخیره‌سازی پیدا نشد؛ ابتدا آپلود را کامل کنید." },
        { status: 400 },
      );
    }

    if (thumbnailKey) {
      const previewExists =
        mode === "supabase"
          ? await supabaseObjectExists(thumbnailKey)
          : await localUploadExists(thumbnailKey);

      if (!previewExists) {
        return NextResponse.json(
          { error: "تصویر پیش‌نمایش در فضای ذخیره‌سازی پیدا نشد." },
          { status: 400 },
        );
      }
    }
  } catch (error) {
    console.error("[api/admin/objects] storage check failed", error);
    return NextResponse.json(
      { error: "بررسی وجود فایل در فضای ذخیره‌سازی ناموفق بود." },
      { status: 502 },
    );
  }

  const fallbackFormat = extensionOf(modelKey).toUpperCase();
  const requestedFormat = metadata.value.format;
  const format = requestedFormat || fallbackFormat;

  const modelName = safeDisplayFileName(readString(body.modelName, 200), modelKey);
  const thumbnailUrl = thumbnailKey
    ? mode === "supabase"
      ? getSupabasePublicUrl(thumbnailKey)
      : getLocalPublicUrl(thumbnailKey)
    : null;

  try {
    const created = await createObjectRecord({
      title,
      description,
      category,
      software,
      tags,
      format,
      price,
      fileName: modelName,
      fileSizeBytes: Math.round(modelSize),
      storagePath: modelKey,
      thumbnailPath: thumbnailKey,
      thumbnailUrl,
    });

    revalidatePath("/objects");

    return NextResponse.json({ object: created }, { status: 201 });
  } catch (error) {
    console.error("[api/admin/objects] failed to persist object", error);
    return NextResponse.json(
      {
        error:
          "ثبت اطلاعات آبجکت ناموفق بود. اگر Supabase فعال است، وجود جدول objects و اجرای مایگریشن‌ها را بررسی کنید.",
      },
      { status: 500 },
    );
  }
}