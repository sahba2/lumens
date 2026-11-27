/**
 * LUMENS - DELETE /api/admin/objects/[id]
 * ---------------------------------------
 * Admin-only. Removes the catalogue row and the stored original/preview files.
 * Guests and non-admin signed-in users always receive 401/403.
 */

import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { ADMIN_ACCESS_HINT, getAdminAccess } from "@/lib/admin-auth";
import {
  OBJECT_KEY_PATTERN,
  PREVIEW_KEY_PATTERN,
  toPersianNumber,
} from "@/lib/object-files";
import {
  parseObjectMetadataPatch,
  readString,
  safeDisplayFileName,
} from "@/lib/object-metadata";
import {
  deleteObjectRecord,
  updateObjectRecord,
  type UpdateObjectInput,
} from "@/lib/objects-store";
import {
  getLocalPublicUrl,
  getMaxModelBytes,
  getObjectStorageMode,
  getSupabasePublicUrl,
  localUploadExists,
  supabaseObjectExists,
} from "@/lib/object-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ID_PATTERN = /^[A-Za-z0-9-]{1,80}$/;

/**
 * PATCH /api/admin/objects/[id]
 * -----------------------------
 * Admin-only edit. Text fields are optional; a new `modelKey` / `thumbnailKey`
 * (already uploaded through the ticket flow) replaces the current file and the
 * previous bytes are removed afterwards. `removeThumbnail: true` clears the
 * preview. The row is only updated after every referenced file exists.
 */
export async function PATCH(
  request: Request,
  { params }: { params: { id: string } },
) {
  const access = await getAdminAccess();

  if (access.status === "guest") {
    return NextResponse.json(
      { error: "برای ویرایش آبجکت باید با حساب مدیر وارد شوید." },
      { status: 401 },
    );
  }

  if (access.status === "forbidden") {
    return NextResponse.json({ error: ADMIN_ACCESS_HINT }, { status: 403 });
  }

  const mode = getObjectStorageMode();
  if (mode === "unconfigured") {
    return NextResponse.json(
      { error: "فضای ذخیره‌سازی پایدار تنظیم نشده است؛ ویرایش امکان‌پذیر نیست." },
      { status: 503 },
    );
  }

  const id = params.id ?? "";
  if (!ID_PATTERN.test(id)) {
    return NextResponse.json({ error: "شناسهٔ آبجکت معتبر نیست." }, { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "بدنهٔ درخواست معتبر نیست." }, { status: 400 });
  }

  const metadata = parseObjectMetadataPatch(body);
  if (!metadata.ok) {
    return NextResponse.json({ error: metadata.message }, { status: 400 });
  }

  const modelKey = readString(body.modelKey, 200);
  const thumbnailKey = readString(body.thumbnailKey, 200);
  const removeThumbnail = body.removeThumbnail === true;

  if (modelKey && !OBJECT_KEY_PATTERN.test(modelKey)) {
    return NextResponse.json({ error: "مسیر فایل مدل معتبر نیست." }, { status: 400 });
  }

  if (thumbnailKey && !PREVIEW_KEY_PATTERN.test(thumbnailKey)) {
    return NextResponse.json({ error: "مسیر تصویر پیش‌نمایش معتبر نیست." }, { status: 400 });
  }

  if (thumbnailKey && removeThumbnail) {
    return NextResponse.json(
      { error: "نمی‌توان هم تصویر جدید فرستاد و هم درخواست حذف تصویر داشت." },
      { status: 400 },
    );
  }

  const patch: UpdateObjectInput = { ...metadata.value };

  // An empty format keeps the current value instead of wiping the label.
  if (patch.format === "") {
    delete patch.format;
  }

  if (modelKey) {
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

    patch.storagePath = modelKey;
    patch.fileSizeBytes = Math.round(modelSize);
    patch.fileName = safeDisplayFileName(readString(body.modelName, 200), modelKey);
  }

  if (thumbnailKey) {
    patch.thumbnailPath = thumbnailKey;
    patch.thumbnailUrl =
      mode === "supabase"
        ? getSupabasePublicUrl(thumbnailKey)
        : getLocalPublicUrl(thumbnailKey);
  } else if (removeThumbnail) {
    patch.thumbnailPath = null;
    patch.thumbnailUrl = null;
  }

  const hasFileChange = Boolean(modelKey || thumbnailKey || removeThumbnail);
  if (Object.keys(patch).length === 0 && !hasFileChange) {
    return NextResponse.json(
      { error: "هیچ تغییری ارسال نشده است." },
      { status: 400 },
    );
  }

  // Every newly referenced file must already exist in storage.
  try {
    if (modelKey) {
      const exists =
        mode === "supabase"
          ? await supabaseObjectExists(modelKey)
          : await localUploadExists(modelKey);
      if (!exists) {
        return NextResponse.json(
          { error: "فایل مدل جدید در فضای ذخیره‌سازی پیدا نشد؛ آپلود را کامل کنید." },
          { status: 400 },
        );
      }
    }

    if (thumbnailKey) {
      const exists =
        mode === "supabase"
          ? await supabaseObjectExists(thumbnailKey)
          : await localUploadExists(thumbnailKey);
      if (!exists) {
        return NextResponse.json(
          { error: "تصویر پیش‌نمایش جدید در فضای ذخیره‌سازی پیدا نشد." },
          { status: 400 },
        );
      }
    }
  } catch (error) {
    console.error("[api/admin/objects/[id]] storage check failed", error);
    return NextResponse.json(
      { error: "بررسی وجود فایل در فضای ذخیره‌سازی ناموفق بود." },
      { status: 502 },
    );
  }

  try {
    const updated = await updateObjectRecord(id, patch);
    if (!updated) {
      return NextResponse.json({ error: "آبجکت پیدا نشد." }, { status: 404 });
    }

    revalidatePath("/objects");
    return NextResponse.json({ object: updated.object });
  } catch (error) {
    console.error("[api/admin/objects/[id]] update failed", error);
    return NextResponse.json(
      { error: "ویرایش آبجکت ناموفق بود؛ تغییرات ذخیره نشد." },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: { id: string } },
) {
  const access = await getAdminAccess();

  if (access.status === "guest") {
    return NextResponse.json(
      { error: "برای حذف آبجکت باید با حساب مدیر وارد شوید." },
      { status: 401 },
    );
  }

  if (access.status === "forbidden") {
    return NextResponse.json({ error: ADMIN_ACCESS_HINT }, { status: 403 });
  }

  if (getObjectStorageMode() === "unconfigured") {
    return NextResponse.json(
      { error: "فضای ذخیره‌سازی تنظیم نشده است." },
      { status: 503 },
    );
  }

  const id = params.id ?? "";
  if (!ID_PATTERN.test(id)) {
    return NextResponse.json({ error: "شناسهٔ آبجکت معتبر نیست." }, { status: 400 });
  }

  try {
    const deleted = await deleteObjectRecord(id);
    if (!deleted) {
      return NextResponse.json({ error: "آبجکت پیدا نشد." }, { status: 404 });
    }

    revalidatePath("/objects");
    return NextResponse.json({ ok: true, id: deleted.id });
  } catch (error) {
    console.error("[api/admin/objects/[id]] delete failed", error);
    return NextResponse.json(
      { error: "حذف آبجکت ناموفق بود." },
      { status: 500 },
    );
  }
}