/**
 * LUMENS - GET /api/objects/files/<key>
 * -------------------------------------
 * Serves preview images that live on a persistent disk (development or a
 * self-hosted volume). Model archives are **not** served here; they only go
 * through `/api/objects/download/[id]` with an attachment header.
 */

import { NextResponse } from "next/server";

import { extensionOf } from "@/lib/object-files";
import { isValidObjectKey, readLocalUpload } from "@/lib/object-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const IMAGE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

export async function GET(
  _request: Request,
  { params }: { params: { key: string[] } },
) {
  const key = (params.key ?? []).join("/");

  if (!isValidObjectKey(key, "preview")) {
    return NextResponse.json({ error: "مسیر فایل معتبر نیست." }, { status: 404 });
  }

  const extension = extensionOf(key);
  const contentType = IMAGE_TYPES[extension];
  if (!contentType) {
    return NextResponse.json({ error: "فایل پیدا نشد." }, { status: 404 });
  }

  const file = await readLocalUpload(key);
  if (!file) {
    return NextResponse.json({ error: "فایل پیدا نشد." }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(file), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(file.byteLength),
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}