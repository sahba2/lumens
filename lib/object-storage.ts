/**
 * LUMENS - persistent storage for 3D object files
 * -----------------------------------------------
 * The deployment target decides where bytes actually live:
 *
 * 1. `supabase`     - NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY
 *                     + SUPABASE_SERVICE_ROLE_KEY are set. Files are uploaded
 *                     straight from the browser to the `lumens-objects` bucket
 *                     with a short-lived signed upload URL (no Vercel 4.5 MB
 *                     body limit) and metadata goes to `public.objects`.
 * 2. `local`        - `LUMENS_OBJECTS_DIR` is set: a self-hosted persistent
 *                     volume. This is production-safe only when that folder
 *                     survives deployments.
 * 3. `local` (dev)  - no configuration at all, but NODE_ENV !== "production":
 *                     files are kept in `<LUMENS_DATA_DIR or .data>/objects`
 *                     so the whole flow can be tested on a laptop.
 * 4. `unconfigured` - production without Supabase and without a persistent
 *                     volume. Uploads are refused with a setup explanation;
 *                     the app never pretends a file was stored.
 *
 * Server-only: imports `node:fs` and the service-role Supabase client.
 */

import "server-only";

import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

import {
  DEFAULT_MAX_MODEL_BYTES,
  MAX_PREVIEW_BYTES,
  MODEL_EXTENSIONS,
  OBJECT_KEY_PATTERN,
  PREVIEW_EXTENSIONS,
  PREVIEW_KEY_PATTERN,
  formatBytesFa,
} from "./object-files";
import { isSupabaseConfigured } from "./supabase";
import { createSupabaseAdminClient } from "./supabase-admin";

export const OBJECT_BUCKET = "lumens-objects";

export type ObjectStorageMode = "supabase" | "local" | "unconfigured";

export type UploadKind = "model" | "preview";

export const OBJECT_STORAGE_SETUP_HINT =
  "هیچ فضای ذخیره‌سازی پایدار برای فایل‌های سه‌بعدی تنظیم نشده است. روی Vercel یا هر هاست بدون دیسک پایدار، مقادیر NEXT_PUBLIC_SUPABASE_URL، NEXT_PUBLIC_SUPABASE_ANON_KEY و SUPABASE_SERVICE_ROLE_KEY را تنظیم کنید و مایگریشن‌های supabase/migrations را اجرا کنید (باکت lumens-objects و جدول objects). اگر روی سرور خودتان دیسک پایدار دارید، مسیر آن را در LUMENS_OBJECTS_DIR قرار دهید.";

export class ObjectStorageUnavailableError extends Error {
  readonly hint = OBJECT_STORAGE_SETUP_HINT;

  constructor() {
    super("object-storage-unconfigured");
    this.name = "ObjectStorageUnavailableError";
  }
}

function hasSupabaseStorageCredentials(): boolean {
  return isSupabaseConfigured() && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

function hasConfiguredLocalDisk(): boolean {
  return Boolean(process.env.LUMENS_OBJECTS_DIR?.trim());
}

export function getObjectStorageMode(): ObjectStorageMode {
  if (hasSupabaseStorageCredentials()) {
    return "supabase";
  }

  if (hasConfiguredLocalDisk() || process.env.NODE_ENV !== "production") {
    return "local";
  }

  return "unconfigured";
}

/** True when the local folder is only the laptop fallback, not a real volume. */
export function isLocalDevelopmentStorage(): boolean {
  return getObjectStorageMode() === "local" && !hasConfiguredLocalDisk();
}

/** Folder that receives local uploads (never `public/`, which is read-only). */
export function getLocalObjectsDir(): string {
  const configured = process.env.LUMENS_OBJECTS_DIR?.trim();
  if (configured) {
    return path.resolve(configured);
  }

  const dataDir =
    process.env.LUMENS_DATA_DIR?.trim() || path.join(process.cwd(), ".data");

  return path.resolve(dataDir, "objects");
}

/** Maximum model archive size; `LUMENS_MAX_OBJECT_MB` can raise/lower it. */
export function getMaxModelBytes(): number {
  const raw = Number(process.env.LUMENS_MAX_OBJECT_MB);
  if (Number.isFinite(raw) && raw >= 1 && raw <= 2048) {
    return Math.round(raw * 1024 * 1024);
  }

  return DEFAULT_MAX_MODEL_BYTES;
}

export interface ObjectStorageStatus {
  mode: ObjectStorageMode;
  label: string;
  detail: string;
  /** True when the bytes survive a new deployment. */
  persistent: boolean;
  canUpload: boolean;
  maxModelBytes: number;
  maxPreviewBytes: number;
  modelExtensions: string[];
  previewExtensions: string[];
  setupHint: string | null;
}

/** Plain object for the admin UI (no secrets, safe to serialise). */
export function getObjectStorageStatus(): ObjectStorageStatus {
  const mode = getObjectStorageMode();
  const maxModelBytes = getMaxModelBytes();

  const base = {
    mode,
    maxModelBytes,
    maxPreviewBytes: MAX_PREVIEW_BYTES,
    modelExtensions: [...MODEL_EXTENSIONS],
    previewExtensions: [...PREVIEW_EXTENSIONS],
  };

  if (mode === "supabase") {
    return {
      ...base,
      label: "ذخیره‌سازی ابری Supabase",
      detail:
        "فایل اصلی در باکت lumens-objects و مشخصات آبجکت در جدول objects ذخیره می‌شود؛ بین استقرارها پایدار است.",
      persistent: true,
      canUpload: true,
      setupHint: null,
    };
  }

  if (mode === "local" && !isLocalDevelopmentStorage()) {
    return {
      ...base,
      label: "دیسک پایدار سرور",
      detail: `فایل‌ها در مسیر تنظیم‌شده LUMENS_OBJECTS_DIR ذخیره می‌شوند و مشخصات در همان دیسک نگهداری می‌شود. حد مجاز هر فایل ${formatBytesFa(maxModelBytes)} است.`,
      persistent: true,
      canUpload: true,
      setupHint: null,
    };
  }

  if (mode === "local") {
    return {
      ...base,
      label: "ذخیره‌سازی محلی (حالت توسعه)",
      detail:
        "فایل‌ها در پوشه .data/objects همین کامپیوتر ذخیره می‌شوند. برای تست کامل آپلود روی سیستم شما مناسب است، اما روی Vercel یا هاست بدون دیسک پایدار باقی نمی‌ماند.",
      persistent: false,
      canUpload: true,
      setupHint: OBJECT_STORAGE_SETUP_HINT,
    };
  }

  return {
    ...base,
    label: "ذخیره‌سازی پایدار تنظیم نشده است",
    detail:
      "امکان آپلود واقعی وجود ندارد، چون فایل‌سیستم این هاست پایدار نیست و Supabase هم تنظیم نشده است.",
    persistent: false,
    canUpload: false,
    setupHint: OBJECT_STORAGE_SETUP_HINT,
  };
}

/* ------------------------------------------------------------------ */
/*  Keys & tickets                                                     */
/* ------------------------------------------------------------------ */

export function buildObjectKey(kind: UploadKind, extension: string): string {
  const year = new Date().getFullYear();
  const suffix = kind === "preview" ? "preview-" : "";
  return `objects/${year}/${suffix}${randomUUID()}.${extension}`;
}

export function isValidObjectKey(key: string, kind?: UploadKind): boolean {
  if (kind === "model") {
    return OBJECT_KEY_PATTERN.test(key);
  }

  if (kind === "preview") {
    return PREVIEW_KEY_PATTERN.test(key);
  }

  return OBJECT_KEY_PATTERN.test(key) || PREVIEW_KEY_PATTERN.test(key);
}

export interface UploadTicket {
  kind: UploadKind;
  key: string;
  mode: "supabase" | "local";
  /** PUT target (Supabase signed URL) or our own multipart endpoint. */
  uploadUrl: string;
  /** Supabase signed-upload token (absent in local mode). */
  token?: string;
  /** Signed proof for the local upload endpoint (absent in Supabase mode). */
  localTicket?: string;
  /** Public preview URL, or a same-origin endpoint for local files. */
  publicUrl: string | null;
  maxBytes: number;
}

let fallbackTicketSecret: Buffer | null = null;

function ticketSecret(): Buffer {
  const secret = process.env.NEXTAUTH_SECRET?.trim();
  if (secret) {
    return Buffer.from(secret, "utf8");
  }

  // Development only: an in-memory secret keeps HMAC signing real without
  // ever committing a constant secret to the repository.
  if (!fallbackTicketSecret) {
    fallbackTicketSecret = randomBytes(32);
  }

  return fallbackTicketSecret;
}

function signPayload(payload: string): string {
  return createHmac("sha256", ticketSecret()).update(payload).digest("base64url");
}

export function createLocalUploadTicket(kind: UploadKind, key: string): string {
  const expiresAt = Date.now() + 10 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ kind, key, expiresAt }), "utf8").toString(
    "base64url",
  );

  return `${payload}.${signPayload(payload)}`;
}

export interface DecodedLocalTicket {
  kind: UploadKind;
  key: string;
}

/** Verifies the HMAC + expiry and that the key still matches the rules. */
export function verifyLocalUploadTicket(ticket: string): DecodedLocalTicket | null {
  const [payload, signature] = ticket.split(".");
  if (!payload || !signature) {
    return null;
  }

  const expected = Buffer.from(signPayload(payload), "utf8");
  const provided = Buffer.from(signature, "utf8");

  if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      kind?: unknown;
      key?: unknown;
      expiresAt?: unknown;
    };

    if (decoded.kind !== "model" && decoded.kind !== "preview") {
      return null;
    }

    if (typeof decoded.key !== "string" || !isValidObjectKey(decoded.key, decoded.kind)) {
      return null;
    }

    if (typeof decoded.expiresAt !== "number" || decoded.expiresAt < Date.now()) {
      return null;
    }

    return { kind: decoded.kind, key: decoded.key };
  } catch {
    return null;
  }
}

function encodeKeyForUrl(key: string): string {
  return key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export function getLocalPublicUrl(key: string): string {
  return `/api/objects/files/${encodeKeyForUrl(key)}`;
}

/** Creates an upload target for one file. Throws when storage is missing. */
export async function createUploadTicket(
  kind: UploadKind,
  extension: string,
): Promise<UploadTicket> {
  const mode = getObjectStorageMode();

  if (mode === "unconfigured") {
    throw new ObjectStorageUnavailableError();
  }

  const key = buildObjectKey(kind, extension);
  const maxBytes = kind === "model" ? getMaxModelBytes() : MAX_PREVIEW_BYTES;

  if (mode === "supabase") {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase.storage
      .from(OBJECT_BUCKET)
      .createSignedUploadUrl(key, { upsert: false });

    if (error || !data?.signedUrl) {
      throw new Error(
        `supabase-upload-ticket-failed: ${error?.message ?? "signed upload URL unavailable"}`,
      );
    }

    const { data: publicData } = supabase.storage.from(OBJECT_BUCKET).getPublicUrl(key);

    return {
      kind,
      key,
      mode: "supabase",
      uploadUrl: data.signedUrl,
      token: data.token,
      publicUrl: publicData?.publicUrl ?? null,
      maxBytes,
    };
  }

  return {
    kind,
    key,
    mode: "local",
    uploadUrl: "/api/admin/objects/upload",
    localTicket: createLocalUploadTicket(kind, key),
    publicUrl: kind === "preview" ? getLocalPublicUrl(key) : null,
    maxBytes,
  };
}

/* ------------------------------------------------------------------ */
/*  Local disk                                                         */
/* ------------------------------------------------------------------ */

/** Resolves a key inside the upload root and refuses path traversal. */
export function resolveLocalObjectPath(key: string): string {
  if (!isValidObjectKey(key)) {
    throw new Error("invalid-object-key");
  }

  const root = getLocalObjectsDir();
  const target = path.resolve(root, ...key.split("/"));

  if (target !== root && !target.startsWith(`${root}${path.sep}`)) {
    throw new Error("invalid-object-key");
  }

  return target;
}

export async function saveLocalUpload(
  kind: UploadKind,
  key: string,
  data: ArrayBuffer,
): Promise<number> {
  if (!isValidObjectKey(key, kind)) {
    throw new Error("invalid-object-key");
  }

  const target = resolveLocalObjectPath(key);
  await fs.mkdir(path.dirname(target), { recursive: true });

  const buffer = Buffer.from(new Uint8Array(data));
  await fs.writeFile(target, buffer);

  return buffer.byteLength;
}

export async function readLocalUpload(key: string): Promise<Buffer | null> {
  try {
    const target = resolveLocalObjectPath(key);
    const stat = await fs.stat(target);
    if (!stat.isFile() || stat.size <= 0) {
      return null;
    }

    return await fs.readFile(target);
  } catch {
    return null;
  }
}

export async function localUploadExists(key: string): Promise<boolean> {
  try {
    const stat = await fs.stat(resolveLocalObjectPath(key));
    return stat.isFile() && stat.size > 0;
  } catch {
    return false;
  }
}

export async function deleteLocalUpload(key: string): Promise<void> {
  try {
    await fs.unlink(resolveLocalObjectPath(key));
  } catch {
    // Already gone: deleting an object must stay idempotent.
  }
}

/* ------------------------------------------------------------------ */
/*  Supabase Storage                                                   */
/* ------------------------------------------------------------------ */

/** Confirms the signed upload landed in the bucket before publishing a row. */
export async function supabaseObjectExists(key: string): Promise<boolean> {
  const supabase = createSupabaseAdminClient();
  const index = key.lastIndexOf("/");
  const folder = key.slice(0, index);
  const name = key.slice(index + 1);

  const { data, error } = await supabase.storage
    .from(OBJECT_BUCKET)
    .list(folder, { search: name, limit: 1 });

  if (error) {
    throw new Error(`supabase-object-check-failed: ${error.message}`);
  }

  return Boolean(data?.some((item) => item.name === name));
}

export function getSupabasePublicUrl(key: string): string {
  const supabase = createSupabaseAdminClient();
  const { data } = supabase.storage.from(OBJECT_BUCKET).getPublicUrl(key);
  return data.publicUrl;
}

/** Short-lived signed URL used by the download endpoint (original file). */
export async function createSupabaseDownloadUrl(
  key: string,
  fileName: string,
): Promise<string | null> {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.storage
    .from(OBJECT_BUCKET)
    .createSignedUrl(key, 120, { download: fileName });

  if (error || !data?.signedUrl) {
    return null;
  }

  return data.signedUrl;
}

export async function removeSupabaseObjects(keys: string[]): Promise<void> {
  const valid = Array.from(new Set(keys.filter((key) => isValidObjectKey(key))));
  if (valid.length === 0) {
    return;
  }

  const supabase = createSupabaseAdminClient();
  const { error } = await supabase.storage.from(OBJECT_BUCKET).remove(valid);

  if (error) {
    console.error("[object-storage] failed to remove storage files", error.message);
  }
}