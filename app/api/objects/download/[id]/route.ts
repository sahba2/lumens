/**
 * LUMENS - GET /api/objects/download/[id]
 * ---------------------------------------
 * Public download endpoint for uploaded objects. It always serves the
 * **original model file**, never the preview image:
 *
 * - Supabase: mints a 2-minute signed URL for the private object and redirects.
 * - Local disk: streams the archive with `Content-Disposition: attachment`.
 *
 * Draft rows are only visible to admins.
 */

import { NextResponse } from "next/server";

import { getAdminAccess } from "@/lib/admin-auth";
import {
  createSupabaseDownloadUrl,
  getObjectStorageMode,
  readLocalUpload,
} from "@/lib/object-storage";
import { getDownloadableObject } from "@/lib/objects-store";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function contentDisposition(fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

export async function GET(
  _request: Request,
  { params }: { params: { id: string } },
) {
  const id = params.id ?? "";
  if (!/^[A-Za-z0-9-]{1,80}$/.test(id)) {
    return NextResponse.json({ error: "شناسهٔ آبجکت معتبر نیست." }, { status: 400 });
  }

  const record = await getDownloadableObject(id);
  if (!record) {
    return NextResponse.json({ error: "آبجکت پیدا نشد." }, { status: 404 });
  }

  if (!record.published) {
    const access = await getAdminAccess();
    if (access.status !== "ready") {
      return NextResponse.json({ error: "آبجکت پیدا نشد." }, { status: 404 });
    }
  }

  const mode = getObjectStorageMode();

  if (mode === "supabase") {
    const signedUrl = await createSupabaseDownloadUrl(record.storagePath, record.fileName);
    if (!signedUrl) {
      return NextResponse.json(
        { error: "ساخت لینک دانلود ناموفق بود؛ فایل در فضای ذخیره‌سازی موجود نیست." },
        { status: 502 },
      );
    }

    // Best-effort download counter (feeds objects.downloads through a trigger).
    try {
      const supabase = createSupabaseAdminClient();
      await supabase
        .from("object_downloads")
        .insert({ object_id: record.id, user_id: null });
    } catch (error) {
      console.error("[api/objects/download] counter failed", error);
    }

    return new NextResponse(null, {
      status: 302,
      headers: {
        Location: signedUrl,
        "Cache-Control": "private, no-store",
      },
    });
  }

  const file = await readLocalUpload(record.storagePath);
  if (!file) {
    return NextResponse.json(
      { error: "فایل این آبجکت در فضای ذخیره‌سازی پیدا نشد." },
      { status: 404 },
    );
  }

  return new NextResponse(new Uint8Array(file), {
    status: 200,
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(file.byteLength),
      "Content-Disposition": contentDisposition(record.fileName),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}