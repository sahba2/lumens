/**
 * LUMENS - POST /api/admin/objects/upload-ticket
 * ----------------------------------------------
 * Admin-only. Validates the file *before* any byte is transferred and returns
 * the upload target:
 *
 * - Supabase configured -> short-lived signed upload URL for the
 *   `lumens-objects` bucket (the browser uploads directly, so large model
 *   archives never hit the 4.5 MB serverless body limit).
 * - Local persistent disk / development -> a signed ticket for
 *   `/api/admin/objects/upload`.
 * - Nothing configured in production -> 503 with the exact setup requirement.
 */

import { NextResponse } from "next/server";

import { ADMIN_ACCESS_HINT, getAdminAccess } from "@/lib/admin-auth";
import {
  formatBytesFa,
  validateModelFile,
  validatePreviewFile,
  type UploadFileLike,
} from "@/lib/object-files";
import {
  ObjectStorageUnavailableError,
  createUploadTicket,
  getMaxModelBytes,
  getObjectStorageMode,
  type UploadKind,
} from "@/lib/object-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface TicketBody {
  kind?: unknown;
  fileName?: unknown;
  size?: unknown;
  contentType?: unknown;
}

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

  if (getObjectStorageMode() === "unconfigured") {
    return NextResponse.json(
      { error: new ObjectStorageUnavailableError().hint, code: "storage-not-configured" },
      { status: 503 },
    );
  }

  let body: TicketBody;
  try {
    body = (await request.json()) as TicketBody;
  } catch {
    return NextResponse.json({ error: "بدنهٔ درخواست معتبر نیست." }, { status: 400 });
  }

  const kind: UploadKind | null = body.kind === "model" || body.kind === "preview"
    ? body.kind
    : null;

  if (!kind) {
    return NextResponse.json(
      { error: "نوع فایل باید model یا preview باشد." },
      { status: 400 },
    );
  }

  const file: UploadFileLike = {
    name: typeof body.fileName === "string" ? body.fileName : "",
    size: typeof body.size === "number" ? body.size : Number(body.size),
    type: typeof body.contentType === "string" ? body.contentType : "",
  };

  const maxModelBytes = getMaxModelBytes();
  const validation =
    kind === "model" ? validateModelFile(file, maxModelBytes) : validatePreviewFile(file);

  if (!validation.ok) {
    return NextResponse.json({ error: validation.message }, { status: 400 });
  }

  try {
    const ticket = await createUploadTicket(kind, validation.extension);

    return NextResponse.json({
      ticket,
      limits: {
        maxModelBytes,
        maxModelLabel: formatBytesFa(maxModelBytes),
      },
    });
  } catch (error) {
    if (error instanceof ObjectStorageUnavailableError) {
      return NextResponse.json(
        { error: error.hint, code: "storage-not-configured" },
        { status: 503 },
      );
    }

    console.error("[api/admin/objects/upload-ticket] failed", error);
    return NextResponse.json(
      {
        error:
          "ساخت مجوز آپلود ناموفق بود. اگر از Supabase استفاده می‌کنید، وجود باکت lumens-objects و صحت SUPABASE_SERVICE_ROLE_KEY را بررسی کنید.",
      },
      { status: 502 },
    );
  }
}