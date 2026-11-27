/**
 * LUMENS - 3D object upload rules (shared by browser + server)
 * ------------------------------------------------------------
 * Pure module: no Node or browser APIs, so both the admin form
 * ("use client") and the Route Handlers can validate with the same rules.
 */

/** File formats accepted as the main 3D object archive. */
export const MODEL_EXTENSIONS = [
  "zip",
  "rar",
  "7z",
  "fbx",
  "obj",
  "blend",
  "max",
  "gltf",
  "glb",
  "3ds",
  "skp",
  "stl",
] as const;

export type ModelExtension = (typeof MODEL_EXTENSIONS)[number];

/** Raster preview image formats (SVG is deliberately rejected). */
export const PREVIEW_EXTENSIONS = ["png", "jpg", "jpeg", "webp"] as const;

export type PreviewExtension = (typeof PREVIEW_EXTENSIONS)[number];

/** 100 MB unless the deployment overrides it with `LUMENS_MAX_OBJECT_MB`. */
export const DEFAULT_MAX_MODEL_BYTES = 100 * 1024 * 1024;

export const MAX_PREVIEW_BYTES = 5 * 1024 * 1024;

export const MODEL_ACCEPT = MODEL_EXTENSIONS.map((extension) => `.${extension}`).join(",");
export const PREVIEW_ACCEPT = PREVIEW_EXTENSIONS.map((extension) => `.${extension}`).join(",");

/** Storage keys are always `objects/<year>/<uuid>.<ext>`. */
export const OBJECT_KEY_PATTERN = new RegExp(
  `^objects/\\d{4}/[a-z0-9-]+\\.(${MODEL_EXTENSIONS.join("|")})$`,
);

export const PREVIEW_KEY_PATTERN = new RegExp(
  `^objects/\\d{4}/[a-z0-9-]+\\.(${PREVIEW_EXTENSIONS.join("|")})$`,
);

const FA_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];

/** Persian digits for any latin-number string (also converts the decimal dot). */
export function toPersianNumber(input: string | number): string {
  return String(input)
    .replace(/\d/g, (digit) => FA_DIGITS[Number(digit)])
    .replace(/\./g, "٫");
}

/** Human readable Persian file size, e.g. `۱۸٫۴ مگابایت`. */
export function formatBytesFa(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "۰ کیلوبایت";
  }

  if (bytes >= 1024 ** 3) {
    return `${toPersianNumber((bytes / 1024 ** 3).toFixed(1))} گیگابایت`;
  }

  if (bytes >= 1024 ** 2) {
    return `${toPersianNumber((bytes / 1024 ** 2).toFixed(1))} مگابایت`;
  }

  if (bytes >= 1024) {
    return `${toPersianNumber(Math.round(bytes / 1024))} کیلوبایت`;
  }

  return `${toPersianNumber(bytes)} بایت`;
}

/** Lower-cased extension without the dot, or `""` when the name has none. */
export function extensionOf(fileName: string): string {
  const clean = fileName.split(/[?#]/)[0].trim();
  const dot = clean.lastIndexOf(".");
  if (dot <= 0 || dot === clean.length - 1) {
    return "";
  }

  return clean.slice(dot + 1).toLowerCase();
}

/** Minimal shape shared by `File` (browser) and the parsed multipart entry. */
export interface UploadFileLike {
  name?: string;
  size?: number;
  type?: string;
}

export type FileValidation =
  | { ok: true; extension: string }
  | { ok: false; message: string };

/**
 * Rejects executable/active content even when the extension looks harmless.
 * Model archives are served as `application/octet-stream` + attachment, so the
 * browser can never render them inside the LUMENS origin.
 */
function isDangerousMime(type: string): boolean {
  const value = type.toLowerCase();
  return (
    value.startsWith("text/") ||
    value.includes("html") ||
    value.includes("svg") ||
    value.includes("javascript") ||
    value === "application/x-msdownload" ||
    value === "application/x-sh"
  );
}

/** Validates the main model archive (extension + size + MIME sanity). */
export function validateModelFile(
  file: UploadFileLike,
  maxBytes: number = DEFAULT_MAX_MODEL_BYTES,
): FileValidation {
  const extension = extensionOf(file.name ?? "");

  if (!extension) {
    return { ok: false, message: "فایل انتخاب‌شده پسوند معتبری ندارد." };
  }

  if (!(MODEL_EXTENSIONS as readonly string[]).includes(extension)) {
    return {
      ok: false,
      message: `فرمت «.${extension}» مجاز نیست. فرمت‌های مجاز: ${MODEL_EXTENSIONS.map((item) =>
        item.toUpperCase(),
      ).join("، ")}.`,
    };
  }

  if (!file.size || file.size <= 0) {
    return { ok: false, message: "حجم فایل نامعتبر است؛ فایل خالی قابل آپلود نیست." };
  }

  if (file.size > maxBytes) {
    return {
      ok: false,
      message: `حجم فایل از حد مجاز (${formatBytesFa(maxBytes)}) بیشتر است.`,
    };
  }

  if (isDangerousMime(file.type ?? "")) {
    return { ok: false, message: "نوع فایل ارسالی از نظر امنیتی پذیرفته نمی‌شود." };
  }

  return { ok: true, extension };
}

/** Validates the optional preview image (PNG/JPG/WEBP, max 5 MB). */
export function validatePreviewFile(
  file: UploadFileLike,
  maxBytes: number = MAX_PREVIEW_BYTES,
): FileValidation {
  const extension = extensionOf(file.name ?? "");

  if (!extension || !(PREVIEW_EXTENSIONS as readonly string[]).includes(extension)) {
    return {
      ok: false,
      message: `تصویر پیش‌نمایش باید یکی از فرمت‌های ${PREVIEW_EXTENSIONS.map((item) =>
        item.toUpperCase(),
      ).join("، ")} باشد.`,
    };
  }

  if (!file.size || file.size <= 0) {
    return { ok: false, message: "فایل تصویر پیش‌نمایش خالی است." };
  }

  if (file.size > maxBytes) {
    return {
      ok: false,
      message: `حجم تصویر پیش‌نمایش از حد مجاز (${formatBytesFa(maxBytes)}) بیشتر است.`,
    };
  }

  if (isDangerousMime(file.type ?? "")) {
    return { ok: false, message: "نوع تصویر ارسالی از نظر امنیتی پذیرفته نمی‌شود." };
  }

  return { ok: true, extension };
}

/** `۸ فایل مجاز` style summary used by the form helper text. */
export const MODEL_FORMATS_LABEL = MODEL_EXTENSIONS.map((item) => item.toUpperCase()).join("، ");